import { Hono, type Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type {
  AuthUser,
  CreateRuleInput,
  TriggerType,
  UserPlan,
  UserRole,
} from "../shared/types";
import {
  clearLogs,
  createRule,
  createSession,
  createUserAccount,
  deleteRule,
  deleteSession,
  findAnyUserByVerifyToken,
  findUserByIgAccountId,
  getOverviewStats,
  getPlatformOAuthConfig,
  getRuleById,
  getUserBySessionToken,
  getUserByWebhookKey,
  getUserRowByEmail,
  getUserSettingsMap,
  listContacts,
  listCustomersForAdmin,
  listLogs,
  listRules,
  resolveUserRuntimeConfig,
  setPlatformOAuthConfig,
  setUserSettings,
  toPublicSettings,
  updateCustomerAccount,
  updateRule,
  type WorkerEnv,
} from "./lib/db";
import {
  exchangeInstagramOAuthCode,
  exchangeUnifiedOAuthCode,
  fetchInstagramMedia,
  resolveTargetMediaReference,
  subscribeInstagramWebhooks,
  verifyInstagramConnection,
} from "./lib/instagram";
import { parseMetaWebhookEvents, processIncomingEvent } from "./lib/processor";
import {
  timingSafeEqualStrings,
  verifyMetaSignature,
  verifyPassword,
} from "./lib/security";

const SESSION_COOKIE = "instaflow_session";

type AppVariables = {
  user: AuthUser;
};

const app = new Hono<{ Bindings: WorkerEnv; Variables: AppVariables }>();

function extractSessionToken(c: Context<{ Bindings: WorkerEnv; Variables: AppVariables }>): string {
  const cookieToken = getCookie(c, SESSION_COOKIE);
  if (cookieToken) return cookieToken;
  const auth = c.req.header("authorization") || "";
  if (auth.toLowerCase().startsWith("bearer ")) {
    return auth.slice(7).trim();
  }
  return "";
}

function setSessionCookie(
  c: Context<{ Bindings: WorkerEnv; Variables: AppVariables }>,
  rawToken: string
) {
  const isHttps = new URL(c.req.url).protocol === "https:";
  setCookie(c, SESSION_COOKIE, rawToken, {
    httpOnly: true,
    secure: isHttps,
    sameSite: "Lax",
    path: "/",
    maxAge: 14 * 24 * 60 * 60,
  });
}

// ==========================================
// Public Health & Auth Endpoints
// ==========================================

app.get("/api/health", async (c) => {
  try {
    await c.env.DB.prepare("SELECT 1 as ok").first();
    return c.json({ ok: true, service: "insta-flow-automation", db: "connected" });
  } catch (err) {
    console.error(
      JSON.stringify({
        message: "healthcheck failed",
        error: err instanceof Error ? err.message : String(err),
      })
    );
    return c.json({ ok: false, db: "error" }, 500);
  }
});

app.get("/api/auth/me", async (c) => {
  const token = extractSessionToken(c);
  const user = await getUserBySessionToken(c.env.DB, token);
  return c.json({ user });
});

app.post("/api/auth/register", async (c) => {
  const body = (await c.req.json().catch(() => null)) as {
    email?: string;
    name?: string;
    businessName?: string;
    password?: string;
  } | null;

  const email = body?.email?.trim().toLowerCase() ?? "";
  const name = body?.name?.trim() ?? "";
  const password = body?.password ?? "";

  if (!email || !email.includes("@")) {
    return c.json({ error: "Please enter a valid email address." }, 400);
  }
  if (!name) {
    return c.json({ error: "Please enter your name." }, 400);
  }
  if (password.length < 6) {
    return c.json({ error: "Password must be at least 6 characters." }, 400);
  }

  const existing = await getUserRowByEmail(c.env.DB, email);
  if (existing) {
    return c.json({ error: "An account with this email already exists." }, 409);
  }

  const user = await createUserAccount(c.env.DB, {
    email,
    name,
    businessName: body?.businessName,
    password,
  });

  const session = await createSession(c.env.DB, user.id);
  setSessionCookie(c, session.rawToken);

  return c.json({ user, token: session.rawToken }, 201);
});

app.post("/api/auth/login", async (c) => {
  const body = (await c.req.json().catch(() => null)) as {
    email?: string;
    password?: string;
  } | null;

  const email = body?.email?.trim().toLowerCase() ?? "";
  const password = body?.password ?? "";

  if (!email || !password) {
    return c.json({ error: "Email and password are required." }, 400);
  }

  const userRow = await getUserRowByEmail(c.env.DB, email);
  if (!userRow) {
    return c.json({ error: "Invalid email or password." }, 401);
  }

  const valid = await verifyPassword(password, userRow.password_hash);
  if (!valid) {
    return c.json({ error: "Invalid email or password." }, 401);
  }

  const user: AuthUser = {
    id: userRow.id,
    email: userRow.email,
    name: userRow.name,
    businessName: userRow.business_name,
    role: userRow.role,
    plan: userRow.plan,
    webhookKey: userRow.webhook_key,
    createdAt: userRow.created_at,
  };

  const session = await createSession(c.env.DB, user.id);
  setSessionCookie(c, session.rawToken);

  return c.json({ user, token: session.rawToken });
});

app.post("/api/auth/logout", async (c) => {
  const token = extractSessionToken(c);
  if (token) {
    await deleteSession(c.env.DB, token);
  }
  deleteCookie(c, SESSION_COOKIE, { path: "/" });
  return c.json({ ok: true });
});

// ==========================================
// Meta Webhooks (Per-Customer & Shared SaaS)
// ==========================================

app.get("/api/webhooks/instagram/:webhookKey", async (c) => {
  const webhookKey = c.req.param("webhookKey");
  const mode = c.req.query("hub.mode");
  const token = c.req.query("hub.verify_token") ?? "";
  const challenge = c.req.query("hub.challenge") ?? "";

  const user = await getUserByWebhookKey(c.env.DB, webhookKey);
  if (!user) {
    return c.json({ error: "Unknown webhook key" }, 404);
  }

  const settings = await getUserSettingsMap(c.env.DB, user.id);
  const cfg = resolveUserRuntimeConfig(c.env, settings);

  if (mode === "subscribe" && timingSafeEqualStrings(token, cfg.metaVerifyToken)) {
    return c.text(challenge, 200);
  }

  return c.json({ error: "Verification failed" }, 403);
});

app.post("/api/webhooks/instagram/:webhookKey", async (c) => {
  const webhookKey = c.req.param("webhookKey");
  const user = await getUserByWebhookKey(c.env.DB, webhookKey);
  if (!user) {
    return c.json({ error: "Unknown webhook key" }, 404);
  }

  const rawBody = await c.req.text();
  const signature = c.req.header("x-hub-signature-256") ?? null;
  const settings = await getUserSettingsMap(c.env.DB, user.id);
  const cfg = resolveUserRuntimeConfig(c.env, settings);

  if (cfg.metaAppSecret) {
    const validSig = await verifyMetaSignature(rawBody, signature, cfg.metaAppSecret);
    if (!validSig) {
      return c.json({ error: "Invalid signature" }, 401);
    }
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(rawBody);
  } catch {
    return c.json({ error: "Invalid JSON payload" }, 400);
  }

  const events = parseMetaWebhookEvents(
    parsedBody as Parameters<typeof parseMetaWebhookEvents>[0],
    cfg.igAccountId
  );

  const runWork = async () => {
    for (const event of events) {
      await processIncomingEvent({
        db: c.env.DB,
        userId: user.id,
        config: cfg,
        event,
      });
    }
  };

  try {
    c.executionCtx.waitUntil(runWork());
  } catch {
    await runWork();
  }

  return c.json({ received: true, eventsQueued: events.length }, 200);
});

// Shared platform webhook URL: auto-routes incoming events by entry.id -> ig_account_id
app.get("/api/webhooks/instagram", async (c) => {
  const mode = c.req.query("hub.mode");
  const token = c.req.query("hub.verify_token") ?? "";
  const challenge = c.req.query("hub.challenge") ?? "";

  const platformOAuth = await getPlatformOAuthConfig(c.env.DB, c.env);
  const matchesGlobal = timingSafeEqualStrings(token, platformOAuth.verifyToken);
  const matchesCustomer = matchesGlobal
    ? true
    : await findAnyUserByVerifyToken(c.env.DB, token);

  if (mode === "subscribe" && matchesCustomer) {
    return c.text(challenge, 200);
  }

  return c.json({ error: "Verification failed" }, 403);
});

app.post("/api/webhooks/instagram", async (c) => {
  const rawBody = await c.req.text();
  const signature = c.req.header("x-hub-signature-256") ?? null;
  const platformOAuth = await getPlatformOAuthConfig(c.env.DB, c.env);

  if (platformOAuth.appSecret) {
    const validSig = await verifyMetaSignature(
      rawBody,
      signature,
      platformOAuth.appSecret
    );
    if (!validSig) {
      return c.json({ error: "Invalid signature" }, 401);
    }
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(rawBody);
  } catch {
    return c.json({ error: "Invalid JSON payload" }, 400);
  }

  const events = parseMetaWebhookEvents(
    parsedBody as Parameters<typeof parseMetaWebhookEvents>[0],
    ""
  );

  const runWork = async () => {
    for (const event of events) {
      if (!event.entryId) continue;
      const tenant = await findUserByIgAccountId(c.env.DB, event.entryId);
      if (!tenant) {
        console.log(
          JSON.stringify({
            message: "webhook event ignored: no matching customer for ig_account_id",
            entryId: event.entryId,
            eventType: event.eventType,
          })
        );
        continue;
      }
      if (event.igUserId === event.entryId) continue;

      const settings = await getUserSettingsMap(c.env.DB, tenant.id);
      const cfg = resolveUserRuntimeConfig(c.env, settings);

      await processIncomingEvent({
        db: c.env.DB,
        userId: tenant.id,
        config: cfg,
        event,
      });
    }
  };

  console.log(
    JSON.stringify({
      message: "shared meta webhook received",
      eventCount: events.length,
    })
  );

  try {
    c.executionCtx.waitUntil(runWork());
  } catch {
    await runWork();
  }

  return c.json({ received: true, eventsQueued: events.length }, 200);
});

// ==========================================
// 1-Click Instagram OAuth Callback (Browser Redirect)
// ==========================================

app.get("/api/oauth/instagram/callback", async (c) => {
  const code = c.req.query("code");
  const state = c.req.query("state");
  const oauthError = c.req.query("error_description") || c.req.query("error");

  if (oauthError) {
    return c.redirect(`/?oauth_error=${encodeURIComponent(oauthError)}`);
  }
  if (!code || !state) {
    return c.redirect("/?oauth_error=Missing+OAuth+code");
  }

  const token = extractSessionToken(c);
  const user = await getUserBySessionToken(c.env.DB, token);
  if (!user || !timingSafeEqualStrings(state, user.id)) {
    return c.redirect("/?oauth_error=Session+expired.+Please+log+in+again.");
  }

  const platformOAuth = await getPlatformOAuthConfig(c.env.DB, c.env);
  if (!platformOAuth.appId || !platformOAuth.appSecret) {
    return c.redirect("/?oauth_error=Platform+OAuth+is+not+configured");
  }

  try {
    const origin = new URL(c.req.url).origin;
    const redirectUri = `${origin}/api/oauth/instagram/callback`;
    const apiVersion = c.env.META_GRAPH_API_VERSION || "v22.0";

    if (platformOAuth.loginConfigId) {
      const unified = await exchangeUnifiedOAuthCode({
        clientId: platformOAuth.appId,
        clientSecret: platformOAuth.appSecret,
        redirectUri,
        code,
        apiVersion,
      });

      await setUserSettings(c.env.DB, user.id, {
        ig_access_token: unified.accessToken,
        ig_account_id: unified.igAccountId,
        ...(unified.igUsername ? { ig_username: unified.igUsername } : {}),
      });

      await subscribeInstagramWebhooks({
        accessToken: unified.accessToken,
        apiVersion,
        igAccountId: unified.igAccountId,
      }).catch(() => false);

      if (unified.pageId) {
        await fetch(
          `https://graph.facebook.com/${apiVersion}/${encodeURIComponent(
            unified.pageId
          )}/subscribed_apps?subscribed_fields=feed,messages`,
          {
            method: "POST",
            headers: { Authorization: `Bearer ${unified.accessToken}` },
          }
        ).catch(() => null);
      }

      return c.redirect("/?connected=1");
    }

    const exchanged = await exchangeInstagramOAuthCode({
      clientId: platformOAuth.appId,
      clientSecret: platformOAuth.appSecret,
      redirectUri,
      code,
    });

    const profile = await verifyInstagramConnection({
      accessToken: exchanged.accessToken,
      apiVersion,
      igAccountId: exchanged.userId,
    });

    const igAccountId = profile.id || exchanged.userId;

    await setUserSettings(c.env.DB, user.id, {
      ig_access_token: exchanged.accessToken,
      ig_account_id: igAccountId,
      ...(profile.username ? { ig_username: profile.username } : {}),
    });

    await subscribeInstagramWebhooks({
      accessToken: exchanged.accessToken,
      apiVersion,
      igAccountId,
    }).catch(() => false);

    return c.redirect("/?connected=1");
  } catch (err) {
    const msg = err instanceof Error ? err.message : "OAuth failed";
    return c.redirect(`/?oauth_error=${encodeURIComponent(msg)}`);
  }
});

// ==========================================
// Authenticated Customer SaaS Routes
// ==========================================

app.use("/api/*", async (c, next) => {
  const path = c.req.path;
  if (
    path === "/api/health" ||
    path.startsWith("/api/auth/") ||
    path.startsWith("/api/webhooks/instagram") ||
    path === "/api/oauth/instagram/callback"
  ) {
    return next();
  }

  const token = extractSessionToken(c);
  const user = await getUserBySessionToken(c.env.DB, token);
  if (!user) {
    return c.json({ error: "Authentication required" }, 401);
  }

  c.set("user", user);
  await next();
});

app.get("/api/oauth/instagram/start", async (c) => {
  const user = c.get("user");
  const platformOAuth = await getPlatformOAuthConfig(c.env.DB, c.env);
  if (!platformOAuth.appId || !platformOAuth.appSecret) {
    return c.json(
      {
        error:
          user.role === "admin"
            ? "Finish the 1-time Meta App ID & Secret setup in the Customers (Owner) tab to activate Login with Instagram for all users."
            : "Login with Instagram is being activated by the platform owner. You can test automations in Safe Test Mode right now.",
      },
      400
    );
  }

  const origin = new URL(c.req.url).origin;
  const redirectUri = `${origin}/api/oauth/instagram/callback`;
  const apiVersion = c.env.META_GRAPH_API_VERSION || "v22.0";

  if (platformOAuth.loginConfigId) {
    const authUrl = new URL(`https://www.facebook.com/${apiVersion}/dialog/oauth`);
    authUrl.searchParams.set("client_id", platformOAuth.appId);
    authUrl.searchParams.set("redirect_uri", redirectUri);
    authUrl.searchParams.set("state", user.id);
    authUrl.searchParams.set("config_id", platformOAuth.loginConfigId);
    authUrl.searchParams.set("response_type", "code");
    authUrl.searchParams.set("override_default_response_type", "true");
    return c.json({ url: authUrl.toString() });
  }

  const authUrl = new URL("https://www.instagram.com/oauth/authorize");
  authUrl.searchParams.set("enable_fb_login", "0");
  authUrl.searchParams.set("force_authentication", "1");
  authUrl.searchParams.set("client_id", platformOAuth.appId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set(
    "scope",
    "instagram_business_basic,instagram_business_manage_messages,instagram_business_manage_comments"
  );
  authUrl.searchParams.set("state", user.id);

  return c.json({ url: authUrl.toString() });
});

app.post("/api/instagram/disconnect", async (c) => {
  const user = c.get("user");
  await setUserSettings(c.env.DB, user.id, {
    ig_access_token: "",
    ig_account_id: "",
    ig_username: "",
    automation_mode: "dry_run",
  });
  return c.json({ ok: true });
});

/**
 * Easy 1-Paste Instagram Connection: customer pastes ONLY their token,
 * and InstaFlow auto-discovers their Account ID and @username automatically.
 */
app.post("/api/instagram/quick-connect", async (c) => {
  const user = c.get("user");
  const body = (await c.req.json().catch(() => null)) as {
    accessToken?: string;
    igAccountId?: string;
  } | null;

  const accessToken = body?.accessToken?.trim() ?? "";
  if (!accessToken) {
    return c.json({ error: "Please paste your Instagram Access Token." }, 400);
  }

  try {
    const profile = await verifyInstagramConnection({
      accessToken,
      apiVersion: c.env.META_GRAPH_API_VERSION || "v22.0",
      igAccountId: body?.igAccountId?.trim() || "",
    });

    await setUserSettings(c.env.DB, user.id, {
      ig_access_token: accessToken,
      ig_account_id: profile.id,
      ...(profile.username ? { ig_username: profile.username } : {}),
    });

    return c.json({ ok: true, account: profile });
  } catch (err) {
    return c.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Could not verify that token with Meta.",
      },
      400
    );
  }
});

app.post("/api/onboarding/complete", async (c) => {
  const user = c.get("user");
  const body = (await c.req.json().catch(() => ({}))) as {
    goLive?: boolean;
    ctaUrl?: string;
    targetMediaId?: string;
    targetMediaLabel?: string;
  };

  const updates: Record<string, string> = {
    onboarding_completed: "true",
  };
  if (body.goLive) {
    updates.automation_mode = "live";
  }

  await setUserSettings(c.env.DB, user.id, updates);

  const rules = await listRules(c.env.DB, user.id);
  const firstCommentRule = rules.find((r) => r.triggerType === "comment") || rules[0];
  if (firstCommentRule && (body.ctaUrl?.trim() || body.targetMediaId !== undefined)) {
    const dbSettings = await getUserSettingsMap(c.env.DB, user.id);
    const cfg = resolveUserRuntimeConfig(c.env, dbSettings);
    const resolved = await resolveTargetMediaReference(
      {
        accessToken: cfg.igAccessToken,
        apiVersion: cfg.metaGraphApiVersion,
        igAccountId: cfg.igAccountId,
      },
      body.targetMediaId,
      body.targetMediaLabel
    );

    await updateRule(c.env.DB, user.id, firstCommentRule.id, {
      ...(body.ctaUrl?.trim() ? { dmCtaUrl: body.ctaUrl.trim() } : {}),
      ...(body.targetMediaId !== undefined
        ? {
            targetMediaId: resolved.targetMediaId || "*",
            targetMediaLabel: resolved.targetMediaLabel || "Any Post / Reel",
          }
        : {}),
      isActive: true,
    });
  }

  const [settings, platformOAuth] = await Promise.all([
    getUserSettingsMap(c.env.DB, user.id),
    getPlatformOAuthConfig(c.env.DB, c.env),
  ]);
  const cfg = resolveUserRuntimeConfig(c.env, settings);
  return c.json(
    toPublicSettings(
      c.env,
      user,
      cfg,
      Boolean(platformOAuth.appId && platformOAuth.appSecret)
    )
  );
});

app.get("/api/stats", async (c) => {
  const user = c.get("user");
  const stats = await getOverviewStats(c.env.DB, user.id);
  return c.json(stats);
});

app.get("/api/rules", async (c) => {
  const user = c.get("user");
  const rules = await listRules(c.env.DB, user.id);
  return c.json({ rules });
});

app.post("/api/rules", async (c) => {
  const user = c.get("user");
  const body = (await c.req.json().catch(() => null)) as CreateRuleInput | null;
  if (!body || !body.name?.trim() || !body.dmMessage?.trim()) {
    return c.json({ error: "Rule name and DM message are required." }, 400);
  }
  const dbSettings = await getUserSettingsMap(c.env.DB, user.id);
  const cfg = resolveUserRuntimeConfig(c.env, dbSettings);
  const resolved = await resolveTargetMediaReference(
    {
      accessToken: cfg.igAccessToken,
      apiVersion: cfg.metaGraphApiVersion,
      igAccountId: cfg.igAccountId,
    },
    body.targetMediaId,
    body.targetMediaLabel
  );
  const rule = await createRule(c.env.DB, user.id, {
    ...body,
    targetMediaId: resolved.targetMediaId,
    targetMediaLabel: resolved.targetMediaLabel,
  });
  return c.json({ rule }, 201);
});

app.patch("/api/rules/:id", async (c) => {
  const user = c.get("user");
  const id = c.req.param("id");
  const patch = (await c.req.json().catch(() => null)) as Partial<CreateRuleInput> | null;
  if (!patch) {
    return c.json({ error: "Invalid update body." }, 400);
  }
  let nextPatch = patch;
  if (patch.targetMediaId !== undefined) {
    const dbSettings = await getUserSettingsMap(c.env.DB, user.id);
    const cfg = resolveUserRuntimeConfig(c.env, dbSettings);
    const resolved = await resolveTargetMediaReference(
      {
        accessToken: cfg.igAccessToken,
        apiVersion: cfg.metaGraphApiVersion,
        igAccountId: cfg.igAccountId,
      },
      patch.targetMediaId,
      patch.targetMediaLabel
    );
    nextPatch = {
      ...patch,
      targetMediaId: resolved.targetMediaId,
      targetMediaLabel: resolved.targetMediaLabel,
    };
  }
  const updated = await updateRule(c.env.DB, user.id, id, nextPatch);
  if (!updated) {
    return c.json({ error: "Rule not found." }, 404);
  }
  return c.json({ rule: updated });
});

app.post("/api/rules/:id/duplicate", async (c) => {
  const user = c.get("user");
  const existing = await getRuleById(c.env.DB, user.id, c.req.param("id"));
  if (!existing) {
    return c.json({ error: "Rule not found." }, 404);
  }
  const copy = await createRule(c.env.DB, user.id, {
    name: `${existing.name} (Copy)`,
    description: existing.description,
    triggerType: existing.triggerType,
    targetMediaId: existing.targetMediaId,
    targetMediaLabel: existing.targetMediaLabel,
    matchMode: existing.matchMode,
    keywords: existing.keywords,
    excludeKeywords: existing.excludeKeywords,
    publicReplyEnabled: existing.publicReplyEnabled,
    publicReplies: existing.publicReplies,
    dmMessage: existing.dmMessage,
    dmCtaTitle: existing.dmCtaTitle,
    dmCtaUrl: existing.dmCtaUrl,
    cooldownMinutes: existing.cooldownMinutes,
    isActive: false,
  });
  return c.json({ rule: copy }, 201);
});

app.delete("/api/rules/:id", async (c) => {
  const user = c.get("user");
  const deleted = await deleteRule(c.env.DB, user.id, c.req.param("id"));
  if (!deleted) {
    return c.json({ error: "Rule not found." }, 404);
  }
  return c.json({ ok: true });
});

app.get("/api/logs", async (c) => {
  const user = c.get("user");
  const logs = await listLogs(c.env.DB, user.id, {
    limit: Number(c.req.query("limit") ?? 60),
    status: c.req.query("status"),
    eventType: c.req.query("eventType"),
    search: c.req.query("search"),
  });
  return c.json({ logs });
});

app.delete("/api/logs", async (c) => {
  const user = c.get("user");
  await clearLogs(c.env.DB, user.id);
  return c.json({ ok: true });
});

app.get("/api/contacts", async (c) => {
  const user = c.get("user");
  const contacts = await listContacts(c.env.DB, user.id, c.req.query("search"));
  return c.json({ contacts });
});

app.post("/api/simulate", async (c) => {
  const user = c.get("user");
  const body = (await c.req.json().catch(() => null)) as {
    eventType?: TriggerType;
    username?: string;
    igUserId?: string;
    text?: string;
    mediaId?: string;
    bypassCooldown?: boolean;
  } | null;

  if (!body || !body.text?.trim()) {
    return c.json({ error: "Simulated message/comment text is required." }, 400);
  }

  const eventType: TriggerType =
    body.eventType === "dm" || body.eventType === "story_reply" ? body.eventType : "comment";
  const username = (body.username || "alex_creator").replace(/^@/, "");
  const igUserId = body.igUserId?.trim() || `sim_${username.toLowerCase()}`;

  if (body.bypassCooldown) {
    await c.env.DB.prepare("DELETE FROM cooldowns WHERE user_id = ? AND ig_user_id = ?")
      .bind(user.id, igUserId)
      .run();
  }

  const dbSettings = await getUserSettingsMap(c.env.DB, user.id);
  const cfg = resolveUserRuntimeConfig(c.env, dbSettings);

  const log = await processIncomingEvent({
    db: c.env.DB,
    userId: user.id,
    config: cfg,
    forceSimulate: true,
    event: {
      eventType,
      igUserId,
      username,
      text: body.text.trim(),
      mediaId: body.mediaId?.trim() || "17999999999999999",
      commentId:
        eventType === "comment" ? `sim_comment_${crypto.randomUUID().slice(0, 6)}` : null,
      rawPayload: { simulated: true, ...body },
    },
  });

  return c.json({ log });
});

app.get("/api/settings", async (c) => {
  const user = c.get("user");
  const [dbSettings, platformOAuth] = await Promise.all([
    getUserSettingsMap(c.env.DB, user.id),
    getPlatformOAuthConfig(c.env.DB, c.env),
  ]);
  const cfg = resolveUserRuntimeConfig(c.env, dbSettings);
  return c.json(
    toPublicSettings(
      c.env,
      user,
      cfg,
      Boolean(platformOAuth.appId && platformOAuth.appSecret)
    )
  );
});

app.put("/api/settings", async (c) => {
  const user = c.get("user");
  const body = (await c.req.json().catch(() => null)) as {
    automationMode?: "live" | "dry_run";
    igAccountId?: string;
    igUsername?: string;
    metaVerifyToken?: string;
    metaAppSecret?: string;
    igAccessToken?: string;
    onboardingCompleted?: boolean;
  } | null;

  if (!body) {
    return c.json({ error: "Invalid settings payload." }, 400);
  }

  const updates: Record<string, string> = {};
  if (body.automationMode === "live" || body.automationMode === "dry_run") {
    updates.automation_mode = body.automationMode;
  }
  if (body.igAccountId !== undefined) updates.ig_account_id = body.igAccountId.trim();
  if (body.igUsername !== undefined) updates.ig_username = body.igUsername.trim();
  if (body.metaVerifyToken?.trim()) updates.meta_verify_token = body.metaVerifyToken.trim();
  if (body.metaAppSecret?.trim()) updates.meta_app_secret = body.metaAppSecret.trim();
  if (body.igAccessToken?.trim()) updates.ig_access_token = body.igAccessToken.trim();
  if (body.onboardingCompleted !== undefined) {
    updates.onboarding_completed = body.onboardingCompleted ? "true" : "false";
  }

  await setUserSettings(c.env.DB, user.id, updates);
  const [dbSettings, platformOAuth] = await Promise.all([
    getUserSettingsMap(c.env.DB, user.id),
    getPlatformOAuthConfig(c.env.DB, c.env),
  ]);
  const cfg = resolveUserRuntimeConfig(c.env, dbSettings);

  return c.json(
    toPublicSettings(
      c.env,
      user,
      cfg,
      Boolean(platformOAuth.appId && platformOAuth.appSecret)
    )
  );
});

app.post("/api/instagram/test", async (c) => {
  const user = c.get("user");
  const dbSettings = await getUserSettingsMap(c.env.DB, user.id);
  const cfg = resolveUserRuntimeConfig(c.env, dbSettings);

  if (!cfg.igAccessToken) {
    return c.json({ ok: false, error: "No Instagram Access Token configured yet." }, 400);
  }

  try {
    const account = await verifyInstagramConnection({
      accessToken: cfg.igAccessToken,
      apiVersion: cfg.metaGraphApiVersion,
      igAccountId: cfg.igAccountId,
    });

    await setUserSettings(c.env.DB, user.id, {
      ig_account_id: account.id,
      ...(account.username ? { ig_username: account.username } : {}),
    });

    return c.json({ ok: true, account });
  } catch (err) {
    return c.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      400
    );
  }
});

app.get("/api/instagram/media", async (c) => {
  const user = c.get("user");
  const dbSettings = await getUserSettingsMap(c.env.DB, user.id);
  const cfg = resolveUserRuntimeConfig(c.env, dbSettings);

  if (!cfg.igAccessToken) {
    return c.json({ media: [], connected: false });
  }

  try {
    const media = await fetchInstagramMedia({
      accessToken: cfg.igAccessToken,
      apiVersion: cfg.metaGraphApiVersion,
      igAccountId: cfg.igAccountId,
    });
    return c.json({ media, connected: true });
  } catch (err) {
    return c.json(
      {
        media: [],
        connected: false,
        error: err instanceof Error ? err.message : String(err),
      },
      400
    );
  }
});

// ==========================================
// SaaS Owner Admin Endpoints
// ==========================================

app.get("/api/admin/customers", async (c) => {
  const user = c.get("user");
  if (user.role !== "admin") {
    return c.json({ error: "Admin access required" }, 403);
  }
  const customers = await listCustomersForAdmin(c.env.DB);
  return c.json({ customers });
});

app.patch("/api/admin/customers/:id", async (c) => {
  const user = c.get("user");
  if (user.role !== "admin") {
    return c.json({ error: "Admin access required" }, 403);
  }
  const targetId = c.req.param("id");
  const body = (await c.req.json().catch(() => null)) as {
    plan?: UserPlan;
    role?: UserRole;
  } | null;

  if (!body) {
    return c.json({ error: "Invalid update payload" }, 400);
  }

  const updated = await updateCustomerAccount(c.env.DB, targetId, body);
  if (!updated) {
    return c.json({ error: "Customer not found" }, 404);
  }
  return c.json({ customer: updated });
});

app.get("/api/admin/platform-oauth", async (c) => {
  const user = c.get("user");
  if (user.role !== "admin") {
    return c.json({ error: "Admin access required" }, 403);
  }
  const cfg = await getPlatformOAuthConfig(c.env.DB, c.env);
  const origin = new URL(c.req.url).origin;
  return c.json({
    metaAppId: cfg.appId,
    metaAppSecretConfigured: Boolean(cfg.appSecret),
    metaLoginConfigId: cfg.loginConfigId,
    metaVerifyToken: cfg.verifyToken,
    oauthRedirectUri: `${origin}/api/oauth/instagram/callback`,
    sharedWebhookUrl: `${origin}/api/webhooks/instagram`,
  });
});

app.put("/api/admin/platform-oauth", async (c) => {
  const user = c.get("user");
  if (user.role !== "admin") {
    return c.json({ error: "Admin access required" }, 403);
  }
  const body = (await c.req.json().catch(() => null)) as {
    metaAppId?: string;
    metaAppSecret?: string;
    metaLoginConfigId?: string;
    metaVerifyToken?: string;
  } | null;
  if (!body) {
    return c.json({ error: "Invalid payload" }, 400);
  }
  if (body.metaAppId !== undefined) {
    const trimmedId = body.metaAppId.trim();
    if (trimmedId && !/^\d{6,30}$/.test(trimmedId)) {
      return c.json(
        {
          error:
            "Instagram / Meta App ID must be the numeric ID from developers.facebook.com (not an email address).",
        },
        400
      );
    }
  }
  await setPlatformOAuthConfig(c.env.DB, body);
  const cfg = await getPlatformOAuthConfig(c.env.DB, c.env);
  const origin = new URL(c.req.url).origin;
  return c.json({
    metaAppId: cfg.appId,
    metaAppSecretConfigured: Boolean(cfg.appSecret),
    metaLoginConfigId: cfg.loginConfigId,
    metaVerifyToken: cfg.verifyToken,
    oauthRedirectUri: `${origin}/api/oauth/instagram/callback`,
    sharedWebhookUrl: `${origin}/api/webhooks/instagram`,
  });
});

app.notFound((c) => {
  if (c.req.path.startsWith("/api/")) {
    return c.json({ error: "API route not found" }, 404);
  }
  if (c.env.ASSETS) {
    return c.env.ASSETS.fetch(c.req.raw);
  }
  return c.text("Not Found", 404);
});

export default {
  fetch: app.fetch,
} satisfies ExportedHandler<WorkerEnv>;

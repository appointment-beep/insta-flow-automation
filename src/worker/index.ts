import { Hono } from "hono";
import type { CreateRuleInput, TriggerType } from "../shared/types";
import {
  createRule,
  deleteRule,
  getOverviewStats,
  getRuleById,
  getSettingsMap,
  listContacts,
  listLogs,
  listRules,
  resolveRuntimeConfig,
  setSettings,
  toPublicSettings,
  updateRule,
  type WorkerEnv,
} from "./lib/db";
import { fetchInstagramMedia, verifyInstagramConnection } from "./lib/instagram";
import { parseMetaWebhookEvents, processIncomingEvent } from "./lib/processor";
import { timingSafeEqualStrings, verifyMetaSignature } from "./lib/security";

const app = new Hono<{ Bindings: WorkerEnv }>();

/**
 * Health check endpoint (unauthenticated).
 */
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

/**
 * Auth status & login endpoints for protecting dashboard API routes when DASHBOARD_ADMIN_KEY is set.
 */
app.get("/api/auth/status", async (c) => {
  const dbSettings = await getSettingsMap(c.env.DB);
  const cfg = resolveRuntimeConfig(c.env, dbSettings);
  const authHeader = c.req.header("x-admin-key") || "";
  const authenticated =
    !cfg.dashboardAdminKey || timingSafeEqualStrings(authHeader, cfg.dashboardAdminKey);

  return c.json({
    authRequired: Boolean(cfg.dashboardAdminKey),
    authenticated,
  });
});

app.post("/api/auth/login", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { adminKey?: string };
  const dbSettings = await getSettingsMap(c.env.DB);
  const cfg = resolveRuntimeConfig(c.env, dbSettings);

  if (!cfg.dashboardAdminKey) {
    return c.json({ ok: true, authRequired: false });
  }

  const provided = body.adminKey ?? "";
  if (!timingSafeEqualStrings(provided, cfg.dashboardAdminKey)) {
    return c.json({ ok: false, error: "Invalid admin access key." }, 401);
  }

  return c.json({ ok: true, authRequired: true });
});

/**
 * Meta Instagram Webhook Verification Handshake (GET /api/webhooks/instagram)
 */
app.get("/api/webhooks/instagram", async (c) => {
  const mode = c.req.query("hub.mode");
  const token = c.req.query("hub.verify_token") ?? "";
  const challenge = c.req.query("hub.challenge") ?? "";

  const dbSettings = await getSettingsMap(c.env.DB);
  const cfg = resolveRuntimeConfig(c.env, dbSettings);

  if (mode === "subscribe" && timingSafeEqualStrings(token, cfg.metaVerifyToken)) {
    console.log(JSON.stringify({ message: "meta webhook verified" }));
    return c.text(challenge, 200);
  }

  console.error(JSON.stringify({ message: "meta webhook verification rejected", mode }));
  return c.json({ error: "Verification failed" }, 403);
});

/**
 * Meta Instagram Webhook Event Receiver (POST /api/webhooks/instagram)
 */
app.post("/api/webhooks/instagram", async (c) => {
  const rawBody = await c.req.text();
  const signature = c.req.header("x-hub-signature-256") ?? null;

  const dbSettings = await getSettingsMap(c.env.DB);
  const cfg = resolveRuntimeConfig(c.env, dbSettings);

  if (cfg.metaAppSecret) {
    const validSig = await verifyMetaSignature(rawBody, signature, cfg.metaAppSecret);
    if (!validSig) {
      console.error(JSON.stringify({ message: "invalid meta webhook signature" }));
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
        config: cfg,
        event,
      });
    }
  };

  // Acknowledge fast to Meta while ensuring async completion via executionCtx.waitUntil when available
  try {
    c.executionCtx.waitUntil(runWork());
  } catch {
    await runWork();
  }

  console.log(
    JSON.stringify({
      message: "meta webhook accepted",
      eventCount: events.length,
    })
  );

  return c.json({ received: true, eventsQueued: events.length }, 200);
});

/**
 * Middleware protecting all dashboard API endpoints below.
 */
app.use("/api/*", async (c, next) => {
  const path = c.req.path;
  if (
    path === "/api/health" ||
    path === "/api/auth/status" ||
    path === "/api/auth/login" ||
    path === "/api/webhooks/instagram"
  ) {
    return next();
  }

  const dbSettings = await getSettingsMap(c.env.DB);
  const cfg = resolveRuntimeConfig(c.env, dbSettings);

  if (cfg.dashboardAdminKey) {
    const provided = c.req.header("x-admin-key") ?? "";
    if (!timingSafeEqualStrings(provided, cfg.dashboardAdminKey)) {
      return c.json({ error: "Unauthorized" }, 401);
    }
  }

  await next();
});

app.get("/api/stats", async (c) => {
  const stats = await getOverviewStats(c.env.DB);
  return c.json(stats);
});

app.get("/api/rules", async (c) => {
  const rules = await listRules(c.env.DB);
  return c.json({ rules });
});

app.post("/api/rules", async (c) => {
  const body = (await c.req.json().catch(() => null)) as CreateRuleInput | null;
  if (!body || !body.name?.trim() || !body.dmMessage?.trim()) {
    return c.json({ error: "Rule name and DM message are required." }, 400);
  }
  const rule = await createRule(c.env.DB, body);
  return c.json({ rule }, 201);
});

app.patch("/api/rules/:id", async (c) => {
  const id = c.req.param("id");
  const patch = (await c.req.json().catch(() => null)) as Partial<CreateRuleInput> | null;
  if (!patch) {
    return c.json({ error: "Invalid update body." }, 400);
  }
  const updated = await updateRule(c.env.DB, id, patch);
  if (!updated) {
    return c.json({ error: "Rule not found." }, 404);
  }
  return c.json({ rule: updated });
});

app.post("/api/rules/:id/duplicate", async (c) => {
  const existing = await getRuleById(c.env.DB, c.req.param("id"));
  if (!existing) {
    return c.json({ error: "Rule not found." }, 404);
  }
  const copy = await createRule(c.env.DB, {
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
  const deleted = await deleteRule(c.env.DB, c.req.param("id"));
  if (!deleted) {
    return c.json({ error: "Rule not found." }, 404);
  }
  return c.json({ ok: true });
});

app.get("/api/logs", async (c) => {
  const logs = await listLogs(c.env.DB, {
    limit: Number(c.req.query("limit") ?? 60),
    status: c.req.query("status"),
    eventType: c.req.query("eventType"),
    search: c.req.query("search"),
  });
  return c.json({ logs });
});

app.delete("/api/logs", async (c) => {
  await c.env.DB.prepare("DELETE FROM automation_logs").run();
  await c.env.DB.prepare("DELETE FROM cooldowns").run();
  return c.json({ ok: true });
});

app.get("/api/contacts", async (c) => {
  const contacts = await listContacts(c.env.DB, c.req.query("search"));
  return c.json({ contacts });
});

/**
 * Live Webhook Simulator endpoint for testing rules end-to-end without Meta webhooks.
 */
app.post("/api/simulate", async (c) => {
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
    await c.env.DB.prepare("DELETE FROM cooldowns WHERE ig_user_id = ?").bind(igUserId).run();
  }

  const dbSettings = await getSettingsMap(c.env.DB);
  const cfg = resolveRuntimeConfig(c.env, dbSettings);

  const log = await processIncomingEvent({
    db: c.env.DB,
    config: cfg,
    forceSimulate: true,
    event: {
      eventType,
      igUserId,
      username,
      text: body.text.trim(),
      mediaId: body.mediaId?.trim() || "17999999999999999",
      commentId: eventType === "comment" ? `sim_comment_${crypto.randomUUID().slice(0, 6)}` : null,
      rawPayload: { simulated: true, ...body },
    },
  });

  return c.json({ log });
});

app.get("/api/settings", async (c) => {
  const dbSettings = await getSettingsMap(c.env.DB);
  const cfg = resolveRuntimeConfig(c.env, dbSettings);
  return c.json(toPublicSettings(cfg));
});

app.put("/api/settings", async (c) => {
  const body = (await c.req.json().catch(() => null)) as {
    automationMode?: "live" | "dry_run";
    igAccountId?: string;
    igUsername?: string;
    metaVerifyToken?: string;
    metaAppSecret?: string;
    igAccessToken?: string;
    dashboardAdminKey?: string;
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
  if (body.dashboardAdminKey !== undefined && body.dashboardAdminKey.trim()) {
    updates.dashboard_admin_key = body.dashboardAdminKey.trim();
  }

  await setSettings(c.env.DB, updates);
  const dbSettings = await getSettingsMap(c.env.DB);
  const cfg = resolveRuntimeConfig(c.env, dbSettings);

  return c.json(toPublicSettings(cfg));
});

app.post("/api/instagram/test", async (c) => {
  const dbSettings = await getSettingsMap(c.env.DB);
  const cfg = resolveRuntimeConfig(c.env, dbSettings);

  if (!cfg.igAccessToken) {
    return c.json(
      { ok: false, error: "No Instagram Access Token configured yet." },
      400
    );
  }

  try {
    const account = await verifyInstagramConnection({
      accessToken: cfg.igAccessToken,
      apiVersion: cfg.metaGraphApiVersion,
      igAccountId: cfg.igAccountId,
    });

    await setSettings(c.env.DB, {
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
  const dbSettings = await getSettingsMap(c.env.DB);
  const cfg = resolveRuntimeConfig(c.env, dbSettings);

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

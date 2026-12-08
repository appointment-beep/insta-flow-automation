import type {
  AdminCustomerSummary,
  AuthUser,
  AutomationLog,
  AutomationRule,
  Contact,
  CreateRuleInput,
  LogStatus,
  OverviewStats,
  PublicSettings,
  TriggerType,
  UserPlan,
  UserRole,
} from "../../shared/types";
import { generateRandomToken, hashPassword, sha256Hex } from "./security";

export interface OptionalWorkerSecrets {
  META_APP_ID?: string;
  META_APP_SECRET?: string;
  META_VERIFY_TOKEN?: string;
  IG_ACCESS_TOKEN?: string;
  IG_ACCOUNT_ID?: string;
  ASSETS?: Fetcher;
}

export type WorkerEnv = Env & OptionalWorkerSecrets;

interface UserRow {
  id: string;
  email: string;
  name: string;
  business_name: string;
  password_hash: string;
  role: UserRole;
  plan: UserPlan;
  webhook_key: string;
  created_at: string;
}

interface RuleRow {
  id: string;
  user_id: string;
  name: string;
  description: string;
  trigger_type: TriggerType;
  target_media_id: string | null;
  target_media_label: string;
  match_mode: AutomationRule["matchMode"];
  keywords_json: string;
  exclude_keywords_json: string;
  public_reply_enabled: number;
  public_replies_json: string;
  dm_message: string;
  dm_cta_title: string | null;
  dm_cta_url: string | null;
  cooldown_minutes: number;
  is_active: number;
  trigger_count: number;
  last_triggered_at: string | null;
  created_at: string;
  updated_at: string;
}

interface LogRow {
  id: string;
  user_id: string;
  rule_id: string | null;
  rule_name: string | null;
  event_type: TriggerType;
  is_simulated: number;
  ig_user_id: string | null;
  username: string | null;
  media_id: string | null;
  comment_id: string | null;
  incoming_text: string;
  matched_keyword: string | null;
  public_reply_text: string | null;
  dm_sent_text: string | null;
  status: LogStatus;
  error_message: string | null;
  created_at: string;
}

interface ContactRow {
  user_id: string;
  ig_user_id: string;
  username: string | null;
  full_name: string | null;
  last_interaction_type: TriggerType | null;
  last_message_text: string | null;
  interaction_count: number;
  tags_json: string;
  first_seen_at: string;
  last_seen_at: string;
}

function safeParseJsonArray(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function mapUser(row: UserRow): AuthUser {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    businessName: row.business_name,
    role: row.role,
    plan: row.plan,
    webhookKey: row.webhook_key,
    createdAt: row.created_at,
  };
}

function mapRule(row: RuleRow): AutomationRule {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    description: row.description,
    triggerType: row.trigger_type,
    targetMediaId: row.target_media_id,
    targetMediaLabel: row.target_media_label,
    matchMode: row.match_mode,
    keywords: safeParseJsonArray(row.keywords_json),
    excludeKeywords: safeParseJsonArray(row.exclude_keywords_json),
    publicReplyEnabled: row.public_reply_enabled === 1,
    publicReplies: safeParseJsonArray(row.public_replies_json),
    dmMessage: row.dm_message,
    dmCtaTitle: row.dm_cta_title,
    dmCtaUrl: row.dm_cta_url,
    cooldownMinutes: row.cooldown_minutes,
    isActive: row.is_active === 1,
    triggerCount: row.trigger_count,
    lastTriggeredAt: row.last_triggered_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapLog(row: LogRow): AutomationLog {
  return {
    id: row.id,
    userId: row.user_id,
    ruleId: row.rule_id,
    ruleName: row.rule_name,
    eventType: row.event_type,
    isSimulated: row.is_simulated === 1,
    igUserId: row.ig_user_id,
    username: row.username,
    mediaId: row.media_id,
    commentId: row.comment_id,
    incomingText: row.incoming_text,
    matchedKeyword: row.matched_keyword,
    publicReplyText: row.public_reply_text,
    dmSentText: row.dm_sent_text,
    status: row.status,
    errorMessage: row.error_message,
    createdAt: row.created_at,
  };
}

function mapContact(row: ContactRow): Contact {
  return {
    igUserId: row.ig_user_id,
    username: row.username,
    fullName: row.full_name,
    lastInteractionType: row.last_interaction_type,
    lastMessageText: row.last_message_text,
    interactionCount: row.interaction_count,
    tags: safeParseJsonArray(row.tags_json),
    firstSeenAt: row.first_seen_at,
    lastSeenAt: row.last_seen_at,
  };
}

// ==========================================
// Users & Sessions (Multi-Tenant Auth)
// ==========================================

export async function createUserAccount(
  db: D1Database,
  input: { email: string; name: string; businessName?: string; password: string }
): Promise<AuthUser> {
  const email = input.email.trim().toLowerCase();
  const countRow = await db
    .prepare("SELECT COUNT(*) as total FROM users")
    .first<{ total: number }>();

  // First account created becomes platform owner (admin); subsequent signups are customers
  const role: UserRole = (countRow?.total ?? 0) === 0 ? "admin" : "customer";
  const plan: UserPlan = role === "admin" ? "agency" : "starter";
  const id = `usr_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
  const webhookKey = `wh_${generateRandomToken(8)}`;
  const verifyToken = `if_${generateRandomToken(10)}`;
  const passwordHash = await hashPassword(input.password);
  const now = new Date().toISOString();

  await db
    .prepare(
      `INSERT INTO users (id, email, name, business_name, password_hash, role, plan, webhook_key, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      id,
      email,
      input.name.trim(),
      (input.businessName || input.name).trim(),
      passwordHash,
      role,
      plan,
      webhookKey,
      now
    )
    .run();

  await setUserSettings(db, id, {
    automation_mode: "dry_run",
    meta_verify_token: verifyToken,
    onboarding_completed: "false",
  });

  await seedStarterRulesForUser(db, id);

  return {
    id,
    email,
    name: input.name.trim(),
    businessName: (input.businessName || input.name).trim(),
    role,
    plan,
    webhookKey,
    createdAt: now,
  };
}

export async function getUserRowByEmail(
  db: D1Database,
  email: string
): Promise<UserRow | null> {
  return db
    .prepare("SELECT * FROM users WHERE email = ?")
    .bind(email.trim().toLowerCase())
    .first<UserRow>();
}

export async function getUserById(
  db: D1Database,
  userId: string
): Promise<AuthUser | null> {
  const row = await db
    .prepare("SELECT * FROM users WHERE id = ?")
    .bind(userId)
    .first<UserRow>();
  return row ? mapUser(row) : null;
}

export async function getUserByWebhookKey(
  db: D1Database,
  webhookKey: string
): Promise<AuthUser | null> {
  const row = await db
    .prepare("SELECT * FROM users WHERE webhook_key = ?")
    .bind(webhookKey.trim())
    .first<UserRow>();
  return row ? mapUser(row) : null;
}

export async function findUserByIgAccountId(
  db: D1Database,
  igAccountId: string
): Promise<AuthUser | null> {
  if (!igAccountId) return null;
  const row = await db
    .prepare(
      `SELECT u.* FROM users u
       INNER JOIN user_settings s ON s.user_id = u.id
       WHERE s.key = 'ig_account_id' AND s.value = ?
       LIMIT 1`
    )
    .bind(igAccountId)
    .first<UserRow>();
  return row ? mapUser(row) : null;
}

export async function findAnyUserByVerifyToken(
  db: D1Database,
  verifyToken: string
): Promise<boolean> {
  if (!verifyToken) return false;
  const row = await db
    .prepare(
      "SELECT user_id FROM user_settings WHERE key = 'meta_verify_token' AND value = ? LIMIT 1"
    )
    .bind(verifyToken)
    .first<{ user_id: string }>();
  return Boolean(row);
}

export async function createSession(
  db: D1Database,
  userId: string
): Promise<{ rawToken: string; expiresAt: string }> {
  const rawToken = generateRandomToken(32);
  const tokenHash = await sha256Hex(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 14 * 24 * 60 * 60_000).toISOString();

  await db
    .prepare(
      "INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)"
    )
    .bind(tokenHash, userId, expiresAt, now.toISOString())
    .run();

  return { rawToken, expiresAt };
}

export async function getUserBySessionToken(
  db: D1Database,
  rawToken: string
): Promise<AuthUser | null> {
  if (!rawToken) return null;
  const tokenHash = await sha256Hex(rawToken);
  const row = await db
    .prepare(
      `SELECT u.*, s.expires_at FROM sessions s
       INNER JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .bind(tokenHash)
    .first<UserRow & { expires_at: string }>();

  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    await db.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(tokenHash).run();
    return null;
  }

  return mapUser(row);
}

export async function deleteSession(db: D1Database, rawToken: string): Promise<void> {
  if (!rawToken) return;
  const tokenHash = await sha256Hex(rawToken);
  await db.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(tokenHash).run();
}

export async function listCustomersForAdmin(
  db: D1Database
): Promise<AdminCustomerSummary[]> {
  const { results } = await db
    .prepare(
      `SELECT
        u.*,
        MAX(CASE WHEN s.key = 'ig_username' THEN s.value ELSE '' END) as ig_username,
        MAX(CASE WHEN s.key = 'ig_access_token' AND length(s.value) > 0 THEN 1 ELSE 0 END) as ig_connected,
        MAX(CASE WHEN s.key = 'automation_mode' THEN s.value ELSE 'dry_run' END) as automation_mode,
        (SELECT COUNT(*) FROM automation_rules r WHERE r.user_id = u.id) as rule_count,
        (SELECT COUNT(*) FROM automation_logs l WHERE l.user_id = u.id) as event_count
      FROM users u
      LEFT JOIN user_settings s ON s.user_id = u.id
      GROUP BY u.id
      ORDER BY u.created_at DESC`
    )
    .all<
      UserRow & {
        ig_username: string | null;
        ig_connected: number;
        automation_mode: string | null;
        rule_count: number;
        event_count: number;
      }
    >();

  return results.map((r) => ({
    ...mapUser(r),
    igUsername: r.ig_username || "",
    igConnected: r.ig_connected === 1,
    automationMode: r.automation_mode === "live" ? "live" : "dry_run",
    ruleCount: r.rule_count ?? 0,
    eventCount: r.event_count ?? 0,
  }));
}

export async function updateCustomerAccount(
  db: D1Database,
  userId: string,
  patch: { plan?: UserPlan; role?: UserRole }
): Promise<AuthUser | null> {
  const existing = await getUserById(db, userId);
  if (!existing) return null;

  await db
    .prepare("UPDATE users SET plan = ?, role = ? WHERE id = ?")
    .bind(patch.plan ?? existing.plan, patch.role ?? existing.role, userId)
    .run();

  return getUserById(db, userId);
}

// ==========================================
// Tenant-Scoped Rules, Contacts, Logs & Stats
// ==========================================

export async function seedStarterRulesForUser(
  db: D1Database,
  userId: string
): Promise<void> {
  const now = new Date().toISOString();
  const starters: CreateRuleInput[] = [
    {
      name: "Reel Comment -> Lead Magnet DM",
      description:
        'Replies to comments containing "guide", "link", or "pdf" and sends your link via DM.',
      triggerType: "comment",
      targetMediaId: "*",
      targetMediaLabel: "Any Post / Reel",
      matchMode: "contains",
      keywords: ["guide", "link", "pdf", "send"],
      excludeKeywords: ["spam"],
      publicReplyEnabled: true,
      publicReplies: [
        "Sent it to your DMs! Check your requests ✨",
        "Just slid into your DMs with the link! 🙌",
      ],
      dmMessage:
        'Hey {{username}}! Thanks for commenting "{{keyword}}". Tap below to grab it:',
      dmCtaTitle: "Open Link",
      dmCtaUrl: "https://example.com/guide",
      cooldownMinutes: 60,
      isActive: true,
    },
    {
      name: "DM Keyword -> Instant Pricing",
      description: "Automatically answers incoming DMs asking about pricing or packages.",
      triggerType: "dm",
      targetMediaId: null,
      targetMediaLabel: "Direct Messages",
      matchMode: "contains",
      keywords: ["price", "pricing", "cost", "rate", "package"],
      excludeKeywords: [],
      publicReplyEnabled: false,
      publicReplies: [],
      dmMessage:
        "Hi {{username}}! Thanks for reaching out. Tap below to view our plans and book a quick call:",
      dmCtaTitle: "View Pricing",
      dmCtaUrl: "https://example.com/pricing",
      cooldownMinutes: 30,
      isActive: true,
    },
    {
      name: 'Comment "COLLAB" -> Partnership Form',
      description: "Captures brand or creator partnership inquiries automatically.",
      triggerType: "comment",
      targetMediaId: "*",
      targetMediaLabel: "Any Post / Reel",
      matchMode: "exact",
      keywords: ["collab", "partner"],
      excludeKeywords: [],
      publicReplyEnabled: true,
      publicReplies: ["Awesome! Sent you our collab details in DM 🤝"],
      dmMessage:
        "Hey {{username}}, love that you want to collaborate! Fill out our quick form here:",
      dmCtaTitle: "Collab Form",
      dmCtaUrl: "https://example.com/collab",
      cooldownMinutes: 120,
      isActive: false,
    },
  ];

  const stmts = starters.map((input) =>
    db
      .prepare(
        `INSERT INTO automation_rules (
          id, user_id, name, description, trigger_type, target_media_id, target_media_label,
          match_mode, keywords_json, exclude_keywords_json,
          public_reply_enabled, public_replies_json,
          dm_message, dm_cta_title, dm_cta_url,
          cooldown_minutes, is_active, trigger_count, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
      )
      .bind(
        `rule-${crypto.randomUUID().slice(0, 8)}`,
        userId,
        input.name,
        input.description ?? "",
        input.triggerType,
        input.targetMediaId ?? null,
        input.targetMediaLabel ?? "Any Post / Reel",
        input.matchMode,
        JSON.stringify(input.keywords),
        JSON.stringify(input.excludeKeywords ?? []),
        input.publicReplyEnabled ? 1 : 0,
        JSON.stringify(input.publicReplies ?? []),
        input.dmMessage,
        input.dmCtaTitle ?? null,
        input.dmCtaUrl ?? null,
        input.cooldownMinutes ?? 60,
        input.isActive ? 1 : 0,
        now,
        now
      )
  );

  await db.batch(stmts);
}

export async function listRules(
  db: D1Database,
  userId: string
): Promise<AutomationRule[]> {
  const { results } = await db
    .prepare(
      "SELECT * FROM automation_rules WHERE user_id = ? ORDER BY is_active DESC, updated_at DESC"
    )
    .bind(userId)
    .all<RuleRow>();
  return results.map(mapRule);
}

export async function getRuleById(
  db: D1Database,
  userId: string,
  id: string
): Promise<AutomationRule | null> {
  const row = await db
    .prepare("SELECT * FROM automation_rules WHERE id = ? AND user_id = ?")
    .bind(id, userId)
    .first<RuleRow>();
  return row ? mapRule(row) : null;
}

export async function createRule(
  db: D1Database,
  userId: string,
  input: CreateRuleInput
): Promise<AutomationRule> {
  const now = new Date().toISOString();
  const id = `rule-${crypto.randomUUID().slice(0, 8)}`;

  await db
    .prepare(
      `INSERT INTO automation_rules (
        id, user_id, name, description, trigger_type, target_media_id, target_media_label,
        match_mode, keywords_json, exclude_keywords_json,
        public_reply_enabled, public_replies_json,
        dm_message, dm_cta_title, dm_cta_url,
        cooldown_minutes, is_active, trigger_count, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
    )
    .bind(
      id,
      userId,
      input.name.trim(),
      (input.description ?? "").trim(),
      input.triggerType,
      input.targetMediaId?.trim() || (input.triggerType === "comment" ? "*" : null),
      (
        input.targetMediaLabel ??
        (input.triggerType === "dm" ? "Direct Messages" : "Any Post / Reel")
      ).trim(),
      input.matchMode,
      JSON.stringify(input.keywords.map((k) => k.trim()).filter(Boolean)),
      JSON.stringify((input.excludeKeywords ?? []).map((k) => k.trim()).filter(Boolean)),
      input.publicReplyEnabled ? 1 : 0,
      JSON.stringify((input.publicReplies ?? []).map((r) => r.trim()).filter(Boolean)),
      input.dmMessage.trim(),
      input.dmCtaTitle?.trim() || null,
      input.dmCtaUrl?.trim() || null,
      Math.max(0, Number(input.cooldownMinutes ?? 60)),
      input.isActive === false ? 0 : 1,
      now,
      now
    )
    .run();

  const created = await getRuleById(db, userId, id);
  if (!created) throw new Error("Failed to read created rule");
  return created;
}

export async function updateRule(
  db: D1Database,
  userId: string,
  id: string,
  patch: Partial<CreateRuleInput>
): Promise<AutomationRule | null> {
  const existing = await getRuleById(db, userId, id);
  if (!existing) return null;

  const now = new Date().toISOString();
  const next: CreateRuleInput = {
    name: patch.name ?? existing.name,
    description: patch.description ?? existing.description,
    triggerType: patch.triggerType ?? existing.triggerType,
    targetMediaId:
      patch.targetMediaId !== undefined ? patch.targetMediaId : existing.targetMediaId,
    targetMediaLabel: patch.targetMediaLabel ?? existing.targetMediaLabel,
    matchMode: patch.matchMode ?? existing.matchMode,
    keywords: patch.keywords ?? existing.keywords,
    excludeKeywords: patch.excludeKeywords ?? existing.excludeKeywords,
    publicReplyEnabled:
      patch.publicReplyEnabled !== undefined
        ? patch.publicReplyEnabled
        : existing.publicReplyEnabled,
    publicReplies: patch.publicReplies ?? existing.publicReplies,
    dmMessage: patch.dmMessage ?? existing.dmMessage,
    dmCtaTitle: patch.dmCtaTitle !== undefined ? patch.dmCtaTitle : existing.dmCtaTitle,
    dmCtaUrl: patch.dmCtaUrl !== undefined ? patch.dmCtaUrl : existing.dmCtaUrl,
    cooldownMinutes: patch.cooldownMinutes ?? existing.cooldownMinutes,
    isActive: patch.isActive !== undefined ? patch.isActive : existing.isActive,
  };

  await db
    .prepare(
      `UPDATE automation_rules SET
        name = ?, description = ?, trigger_type = ?, target_media_id = ?, target_media_label = ?,
        match_mode = ?, keywords_json = ?, exclude_keywords_json = ?,
        public_reply_enabled = ?, public_replies_json = ?,
        dm_message = ?, dm_cta_title = ?, dm_cta_url = ?,
        cooldown_minutes = ?, is_active = ?, updated_at = ?
      WHERE id = ? AND user_id = ?`
    )
    .bind(
      next.name.trim(),
      (next.description ?? "").trim(),
      next.triggerType,
      next.targetMediaId?.trim() || (next.triggerType === "comment" ? "*" : null),
      (next.targetMediaLabel ?? "Any Post / Reel").trim(),
      next.matchMode,
      JSON.stringify(next.keywords.map((k) => k.trim()).filter(Boolean)),
      JSON.stringify((next.excludeKeywords ?? []).map((k) => k.trim()).filter(Boolean)),
      next.publicReplyEnabled ? 1 : 0,
      JSON.stringify((next.publicReplies ?? []).map((r) => r.trim()).filter(Boolean)),
      next.dmMessage.trim(),
      next.dmCtaTitle?.trim() || null,
      next.dmCtaUrl?.trim() || null,
      Math.max(0, Number(next.cooldownMinutes ?? 60)),
      next.isActive ? 1 : 0,
      now,
      id,
      userId
    )
    .run();

  return getRuleById(db, userId, id);
}

export async function deleteRule(
  db: D1Database,
  userId: string,
  id: string
): Promise<boolean> {
  const res = await db
    .prepare("DELETE FROM automation_rules WHERE id = ? AND user_id = ?")
    .bind(id, userId)
    .run();
  return (res.meta.changes ?? 0) > 0;
}

export async function recordRuleTriggered(
  db: D1Database,
  userId: string,
  ruleId: string
): Promise<void> {
  const now = new Date().toISOString();
  await db
    .prepare(
      "UPDATE automation_rules SET trigger_count = trigger_count + 1, last_triggered_at = ?, updated_at = ? WHERE id = ? AND user_id = ?"
    )
    .bind(now, now, ruleId, userId)
    .run();
}

export async function isWithinCooldown(
  db: D1Database,
  userId: string,
  ruleId: string,
  igUserId: string,
  cooldownMinutes: number
): Promise<boolean> {
  if (cooldownMinutes <= 0 || !igUserId) return false;
  const row = await db
    .prepare(
      "SELECT last_sent_at FROM cooldowns WHERE user_id = ? AND rule_id = ? AND ig_user_id = ?"
    )
    .bind(userId, ruleId, igUserId)
    .first<{ last_sent_at: string }>();

  if (!row) return false;
  const elapsedMs = Date.now() - new Date(row.last_sent_at).getTime();
  return elapsedMs < cooldownMinutes * 60_000;
}

export async function touchCooldown(
  db: D1Database,
  userId: string,
  ruleId: string,
  igUserId: string
): Promise<void> {
  if (!igUserId) return;
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO cooldowns (user_id, rule_id, ig_user_id, last_sent_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id, rule_id, ig_user_id) DO UPDATE SET last_sent_at = excluded.last_sent_at`
    )
    .bind(userId, ruleId, igUserId, now)
    .run();
}

export async function upsertContact(
  db: D1Database,
  userId: string,
  params: {
    igUserId: string;
    username: string | null;
    interactionType: TriggerType;
    messageText: string;
    tag?: string | null;
  }
): Promise<void> {
  if (!params.igUserId) return;
  const now = new Date().toISOString();
  const existing = await db
    .prepare("SELECT tags_json FROM contacts WHERE user_id = ? AND ig_user_id = ?")
    .bind(userId, params.igUserId)
    .first<{ tags_json: string }>();

  const tags = existing ? safeParseJsonArray(existing.tags_json) : [];
  if (params.tag && !tags.includes(params.tag)) {
    tags.push(params.tag);
  }

  await db
    .prepare(
      `INSERT INTO contacts (
        user_id, ig_user_id, username, last_interaction_type, last_message_text,
        interaction_count, tags_json, first_seen_at, last_seen_at
      ) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)
      ON CONFLICT(user_id, ig_user_id) DO UPDATE SET
        username = COALESCE(excluded.username, contacts.username),
        last_interaction_type = excluded.last_interaction_type,
        last_message_text = excluded.last_message_text,
        interaction_count = contacts.interaction_count + 1,
        tags_json = excluded.tags_json,
        last_seen_at = excluded.last_seen_at`
    )
    .bind(
      userId,
      params.igUserId,
      params.username,
      params.interactionType,
      params.messageText.slice(0, 500),
      JSON.stringify(tags),
      now,
      now
    )
    .run();
}

export async function insertLog(
  db: D1Database,
  userId: string,
  entry: {
    ruleId: string | null;
    ruleName: string | null;
    eventType: TriggerType;
    isSimulated: boolean;
    igUserId: string | null;
    username: string | null;
    mediaId: string | null;
    commentId: string | null;
    incomingText: string;
    matchedKeyword: string | null;
    publicReplyText: string | null;
    dmSentText: string | null;
    status: LogStatus;
    errorMessage: string | null;
    rawPayload?: unknown;
  }
): Promise<AutomationLog> {
  const id = `log-${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();

  await db
    .prepare(
      `INSERT INTO automation_logs (
        id, user_id, rule_id, rule_name, event_type, is_simulated,
        ig_user_id, username, media_id, comment_id,
        incoming_text, matched_keyword, public_reply_text, dm_sent_text,
        status, error_message, raw_payload_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      id,
      userId,
      entry.ruleId,
      entry.ruleName,
      entry.eventType,
      entry.isSimulated ? 1 : 0,
      entry.igUserId,
      entry.username,
      entry.mediaId,
      entry.commentId,
      entry.incomingText.slice(0, 1000),
      entry.matchedKeyword,
      entry.publicReplyText,
      entry.dmSentText,
      entry.status,
      entry.errorMessage,
      entry.rawPayload ? JSON.stringify(entry.rawPayload).slice(0, 4000) : null,
      now
    )
    .run();

  return {
    id,
    userId,
    ruleId: entry.ruleId,
    ruleName: entry.ruleName,
    eventType: entry.eventType,
    isSimulated: entry.isSimulated,
    igUserId: entry.igUserId,
    username: entry.username,
    mediaId: entry.mediaId,
    commentId: entry.commentId,
    incomingText: entry.incomingText,
    matchedKeyword: entry.matchedKeyword,
    publicReplyText: entry.publicReplyText,
    dmSentText: entry.dmSentText,
    status: entry.status,
    errorMessage: entry.errorMessage,
    createdAt: now,
  };
}

export async function listLogs(
  db: D1Database,
  userId: string,
  opts: { limit?: number; status?: string; eventType?: string; search?: string }
): Promise<AutomationLog[]> {
  const clauses: string[] = ["user_id = ?"];
  const binds: Array<string | number> = [userId];

  if (opts.status && opts.status !== "all") {
    clauses.push("status = ?");
    binds.push(opts.status);
  }
  if (opts.eventType && opts.eventType !== "all") {
    clauses.push("event_type = ?");
    binds.push(opts.eventType);
  }
  if (opts.search?.trim()) {
    const q = `%${opts.search.trim()}%`;
    clauses.push("(incoming_text LIKE ? OR username LIKE ? OR rule_name LIKE ?)");
    binds.push(q, q, q);
  }

  const where = `WHERE ${clauses.join(" AND ")}`;
  const limit = Math.min(200, Math.max(1, opts.limit ?? 50));

  const { results } = await db
    .prepare(`SELECT * FROM automation_logs ${where} ORDER BY created_at DESC LIMIT ?`)
    .bind(...binds, limit)
    .all<LogRow>();

  return results.map(mapLog);
}

export async function clearLogs(db: D1Database, userId: string): Promise<void> {
  await db.batch([
    db.prepare("DELETE FROM automation_logs WHERE user_id = ?").bind(userId),
    db.prepare("DELETE FROM cooldowns WHERE user_id = ?").bind(userId),
  ]);
}

export async function listContacts(
  db: D1Database,
  userId: string,
  search?: string
): Promise<Contact[]> {
  if (search?.trim()) {
    const q = `%${search.trim()}%`;
    const { results } = await db
      .prepare(
        "SELECT * FROM contacts WHERE user_id = ? AND (username LIKE ? OR ig_user_id LIKE ? OR last_message_text LIKE ?) ORDER BY last_seen_at DESC LIMIT 100"
      )
      .bind(userId, q, q, q)
      .all<ContactRow>();
    return results.map(mapContact);
  }

  const { results } = await db
    .prepare("SELECT * FROM contacts WHERE user_id = ? ORDER BY last_seen_at DESC LIMIT 100")
    .bind(userId)
    .all<ContactRow>();
  return results.map(mapContact);
}

export async function getOverviewStats(
  db: D1Database,
  userId: string
): Promise<OverviewStats> {
  const [countsRow, rulesRow, contactsRow, seriesRes] = await Promise.all([
    db
      .prepare(
        `SELECT
          COUNT(*) as total_events,
          SUM(CASE WHEN dm_sent_text IS NOT NULL AND status IN ('sent', 'simulated') THEN 1 ELSE 0 END) as dms_sent,
          SUM(CASE WHEN public_reply_text IS NOT NULL AND status IN ('sent', 'simulated') THEN 1 ELSE 0 END) as comments_replied,
          SUM(CASE WHEN status IN ('sent', 'simulated') THEN 1 ELSE 0 END) as matched_events
        FROM automation_logs WHERE user_id = ?`
      )
      .bind(userId)
      .first<{
        total_events: number;
        dms_sent: number | null;
        comments_replied: number | null;
        matched_events: number | null;
      }>(),
    db
      .prepare(
        "SELECT COUNT(*) as total_rules, SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) as active_rules FROM automation_rules WHERE user_id = ?"
      )
      .bind(userId)
      .first<{ total_rules: number; active_rules: number | null }>(),
    db
      .prepare("SELECT COUNT(*) as total_contacts FROM contacts WHERE user_id = ?")
      .bind(userId)
      .first<{ total_contacts: number }>(),
    db
      .prepare(
        `SELECT
          substr(created_at, 1, 10) as day,
          SUM(CASE WHEN dm_sent_text IS NOT NULL AND status IN ('sent', 'simulated') THEN 1 ELSE 0 END) as dms,
          SUM(CASE WHEN public_reply_text IS NOT NULL AND status IN ('sent', 'simulated') THEN 1 ELSE 0 END) as comments,
          SUM(CASE WHEN status IN ('skipped', 'cooldown') THEN 1 ELSE 0 END) as skipped
        FROM automation_logs
        WHERE user_id = ? AND created_at >= date('now', '-6 days')
        GROUP BY substr(created_at, 1, 10)
        ORDER BY day ASC`
      )
      .bind(userId)
      .all<{ day: string; dms: number; comments: number; skipped: number }>(),
  ]);

  const totalEvents = countsRow?.total_events ?? 0;
  const matchedEvents = countsRow?.matched_events ?? 0;

  return {
    totalDmsSent: countsRow?.dms_sent ?? 0,
    totalCommentsReplied: countsRow?.comments_replied ?? 0,
    activeRules: rulesRow?.active_rules ?? 0,
    totalRules: rulesRow?.total_rules ?? 0,
    totalContacts: contactsRow?.total_contacts ?? 0,
    totalEvents,
    matchRate: totalEvents > 0 ? Math.round((matchedEvents / totalEvents) * 100) : 0,
    dailySeries: seriesRes.results.map((r) => ({
      date: r.day,
      dms: r.dms ?? 0,
      comments: r.comments ?? 0,
      skipped: r.skipped ?? 0,
    })),
  };
}

export async function getUserSettingsMap(
  db: D1Database,
  userId: string
): Promise<Record<string, string>> {
  const { results } = await db
    .prepare("SELECT key, value FROM user_settings WHERE user_id = ?")
    .bind(userId)
    .all<{ key: string; value: string }>();
  const map: Record<string, string> = {};
  for (const row of results) {
    map[row.key] = row.value;
  }
  return map;
}

export async function setUserSettings(
  db: D1Database,
  userId: string,
  entries: Record<string, string>
): Promise<void> {
  const now = new Date().toISOString();
  const stmts = Object.entries(entries).map(([key, value]) =>
    db
      .prepare(
        `INSERT INTO user_settings (user_id, key, value, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
      )
      .bind(userId, key, value, now)
  );
  if (stmts.length > 0) {
    await db.batch(stmts);
  }
}

export interface RuntimeConfig {
  automationMode: "live" | "dry_run";
  igAccountId: string;
  igUsername: string;
  metaVerifyToken: string;
  metaAppSecret: string;
  igAccessToken: string;
  onboardingCompleted: boolean;
  metaGraphApiVersion: string;
}

export function resolveUserRuntimeConfig(
  env: WorkerEnv,
  dbSettings: Record<string, string>
): RuntimeConfig {
  const modeRaw = dbSettings.automation_mode || "dry_run";
  return {
    automationMode: modeRaw === "live" ? "live" : "dry_run",
    igAccountId: dbSettings.ig_account_id || "",
    igUsername: dbSettings.ig_username || "",
    metaVerifyToken:
      dbSettings.meta_verify_token || env.META_VERIFY_TOKEN || "instaflow_verify_token",
    metaAppSecret: dbSettings.meta_app_secret || env.META_APP_SECRET || "",
    igAccessToken: dbSettings.ig_access_token || "",
    onboardingCompleted: dbSettings.onboarding_completed === "true",
    metaGraphApiVersion: env.META_GRAPH_API_VERSION || "v22.0",
  };
}

export function toPublicSettings(
  _env: WorkerEnv,
  user: AuthUser,
  cfg: RuntimeConfig,
  oauthAvailable: boolean
): PublicSettings {
  const token = cfg.metaVerifyToken;
  const preview =
    token.length > 6 ? `${token.slice(0, 4)}••••${token.slice(-3)}` : "••••••";
  return {
    automationMode: cfg.automationMode,
    igAccountId: cfg.igAccountId,
    igUsername: cfg.igUsername,
    metaVerifyTokenConfigured: Boolean(cfg.metaVerifyToken),
    metaVerifyTokenPreview: preview,
    metaAppSecretConfigured: Boolean(cfg.metaAppSecret),
    igAccessTokenConfigured: Boolean(cfg.igAccessToken),
    oauthAvailable,
    onboardingCompleted: cfg.onboardingCompleted,
    webhookKey: user.webhookKey,
    webhookPath: `/api/webhooks/instagram/${user.webhookKey}`,
    sharedWebhookPath: "/api/webhooks/instagram",
  };
}

// ==========================================
// Platform-Level Meta OAuth Settings (Admin)
// ==========================================

export interface PlatformOAuthConfig {
  appId: string;
  appSecret: string;
  loginConfigId: string;
  verifyToken: string;
}

export async function getPlatformOAuthConfig(
  db: D1Database,
  env: WorkerEnv
): Promise<PlatformOAuthConfig> {
  const { results } = await db
    .prepare("SELECT key, value FROM app_settings")
    .all<{ key: string; value: string }>();
  const map: Record<string, string> = {};
  for (const row of results) {
    map[row.key] = row.value;
  }

  return {
    appId: env.META_APP_ID || map.platform_meta_app_id || "",
    appSecret: env.META_APP_SECRET || map.platform_meta_app_secret || "",
    loginConfigId: map.platform_meta_login_config_id || "",
    verifyToken:
      env.META_VERIFY_TOKEN || map.platform_meta_verify_token || "instaflow_verify_token",
  };
}

export async function setPlatformOAuthConfig(
  db: D1Database,
  entries: {
    metaAppId?: string;
    metaAppSecret?: string;
    metaLoginConfigId?: string;
    metaVerifyToken?: string;
  }
): Promise<void> {
  const now = new Date().toISOString();
  const pairs: Array<[string, string]> = [];
  if (entries.metaAppId !== undefined) {
    pairs.push(["platform_meta_app_id", entries.metaAppId.trim()]);
  }
  if (entries.metaAppSecret?.trim()) {
    pairs.push(["platform_meta_app_secret", entries.metaAppSecret.trim()]);
  }
  if (entries.metaLoginConfigId !== undefined) {
    pairs.push(["platform_meta_login_config_id", entries.metaLoginConfigId.trim()]);
  }
  if (entries.metaVerifyToken?.trim()) {
    pairs.push(["platform_meta_verify_token", entries.metaVerifyToken.trim()]);
  }

  if (pairs.length === 0) return;
  await db.batch(
    pairs.map(([k, v]) =>
      db
        .prepare(
          `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)
           ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
        )
        .bind(k, v, now)
    )
  );
}

import type {
  AutomationLog,
  AutomationRule,
  Contact,
  CreateRuleInput,
  LogStatus,
  OverviewStats,
  PublicSettings,
  TriggerType,
} from "../../shared/types";

interface RuleRow {
  id: string;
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

function mapRule(row: RuleRow): AutomationRule {
  return {
    id: row.id,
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

export async function listRules(db: D1Database): Promise<AutomationRule[]> {
  const { results } = await db
    .prepare("SELECT * FROM automation_rules ORDER BY is_active DESC, updated_at DESC")
    .all<RuleRow>();
  return results.map(mapRule);
}

export async function getRuleById(
  db: D1Database,
  id: string
): Promise<AutomationRule | null> {
  const row = await db
    .prepare("SELECT * FROM automation_rules WHERE id = ?")
    .bind(id)
    .first<RuleRow>();
  return row ? mapRule(row) : null;
}

export async function createRule(
  db: D1Database,
  input: CreateRuleInput
): Promise<AutomationRule> {
  const now = new Date().toISOString();
  const id = `rule-${crypto.randomUUID().slice(0, 8)}`;

  await db
    .prepare(
      `INSERT INTO automation_rules (
        id, name, description, trigger_type, target_media_id, target_media_label,
        match_mode, keywords_json, exclude_keywords_json,
        public_reply_enabled, public_replies_json,
        dm_message, dm_cta_title, dm_cta_url,
        cooldown_minutes, is_active, trigger_count, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
    )
    .bind(
      id,
      input.name.trim(),
      (input.description ?? "").trim(),
      input.triggerType,
      input.targetMediaId?.trim() || (input.triggerType === "comment" ? "*" : null),
      (input.targetMediaLabel ?? (input.triggerType === "dm" ? "Direct Messages" : "Any Post / Reel")).trim(),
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

  const created = await getRuleById(db, id);
  if (!created) throw new Error("Failed to read created rule");
  return created;
}

export async function updateRule(
  db: D1Database,
  id: string,
  patch: Partial<CreateRuleInput>
): Promise<AutomationRule | null> {
  const existing = await getRuleById(db, id);
  if (!existing) return null;

  const now = new Date().toISOString();
  const next: CreateRuleInput = {
    name: patch.name ?? existing.name,
    description: patch.description ?? existing.description,
    triggerType: patch.triggerType ?? existing.triggerType,
    targetMediaId: patch.targetMediaId !== undefined ? patch.targetMediaId : existing.targetMediaId,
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
      WHERE id = ?`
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
      id
    )
    .run();

  return getRuleById(db, id);
}

export async function deleteRule(db: D1Database, id: string): Promise<boolean> {
  const res = await db.prepare("DELETE FROM automation_rules WHERE id = ?").bind(id).run();
  return (res.meta.changes ?? 0) > 0;
}

export async function recordRuleTriggered(db: D1Database, ruleId: string): Promise<void> {
  const now = new Date().toISOString();
  await db
    .prepare(
      "UPDATE automation_rules SET trigger_count = trigger_count + 1, last_triggered_at = ?, updated_at = ? WHERE id = ?"
    )
    .bind(now, now, ruleId)
    .run();
}

export async function isWithinCooldown(
  db: D1Database,
  ruleId: string,
  igUserId: string,
  cooldownMinutes: number
): Promise<boolean> {
  if (cooldownMinutes <= 0 || !igUserId) return false;
  const row = await db
    .prepare("SELECT last_sent_at FROM cooldowns WHERE rule_id = ? AND ig_user_id = ?")
    .bind(ruleId, igUserId)
    .first<{ last_sent_at: string }>();

  if (!row) return false;
  const elapsedMs = Date.now() - new Date(row.last_sent_at).getTime();
  return elapsedMs < cooldownMinutes * 60_000;
}

export async function touchCooldown(
  db: D1Database,
  ruleId: string,
  igUserId: string
): Promise<void> {
  if (!igUserId) return;
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO cooldowns (rule_id, ig_user_id, last_sent_at) VALUES (?, ?, ?)
       ON CONFLICT(rule_id, ig_user_id) DO UPDATE SET last_sent_at = excluded.last_sent_at`
    )
    .bind(ruleId, igUserId, now)
    .run();
}

export async function upsertContact(
  db: D1Database,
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
    .prepare("SELECT tags_json FROM contacts WHERE ig_user_id = ?")
    .bind(params.igUserId)
    .first<{ tags_json: string }>();

  const tags = existing ? safeParseJsonArray(existing.tags_json) : [];
  if (params.tag && !tags.includes(params.tag)) {
    tags.push(params.tag);
  }

  await db
    .prepare(
      `INSERT INTO contacts (
        ig_user_id, username, last_interaction_type, last_message_text,
        interaction_count, tags_json, first_seen_at, last_seen_at
      ) VALUES (?, ?, ?, ?, 1, ?, ?, ?)
      ON CONFLICT(ig_user_id) DO UPDATE SET
        username = COALESCE(excluded.username, contacts.username),
        last_interaction_type = excluded.last_interaction_type,
        last_message_text = excluded.last_message_text,
        interaction_count = contacts.interaction_count + 1,
        tags_json = excluded.tags_json,
        last_seen_at = excluded.last_seen_at`
    )
    .bind(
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
        id, rule_id, rule_name, event_type, is_simulated,
        ig_user_id, username, media_id, comment_id,
        incoming_text, matched_keyword, public_reply_text, dm_sent_text,
        status, error_message, raw_payload_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      id,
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
  opts: { limit?: number; status?: string; eventType?: string; search?: string }
): Promise<AutomationLog[]> {
  const clauses: string[] = [];
  const binds: Array<string | number> = [];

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

  const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  const limit = Math.min(200, Math.max(1, opts.limit ?? 50));

  const { results } = await db
    .prepare(`SELECT * FROM automation_logs ${where} ORDER BY created_at DESC LIMIT ?`)
    .bind(...binds, limit)
    .all<LogRow>();

  return results.map(mapLog);
}

export async function listContacts(
  db: D1Database,
  search?: string
): Promise<Contact[]> {
  if (search?.trim()) {
    const q = `%${search.trim()}%`;
    const { results } = await db
      .prepare(
        "SELECT * FROM contacts WHERE username LIKE ? OR ig_user_id LIKE ? OR last_message_text LIKE ? ORDER BY last_seen_at DESC LIMIT 100"
      )
      .bind(q, q, q)
      .all<ContactRow>();
    return results.map(mapContact);
  }

  const { results } = await db
    .prepare("SELECT * FROM contacts ORDER BY last_seen_at DESC LIMIT 100")
    .all<ContactRow>();
  return results.map(mapContact);
}

export async function getOverviewStats(db: D1Database): Promise<OverviewStats> {
  const [countsRow, rulesRow, contactsRow, seriesRes] = await Promise.all([
    db
      .prepare(
        `SELECT
          COUNT(*) as total_events,
          SUM(CASE WHEN dm_sent_text IS NOT NULL AND status IN ('sent', 'simulated') THEN 1 ELSE 0 END) as dms_sent,
          SUM(CASE WHEN public_reply_text IS NOT NULL AND status IN ('sent', 'simulated') THEN 1 ELSE 0 END) as comments_replied,
          SUM(CASE WHEN status IN ('sent', 'simulated') THEN 1 ELSE 0 END) as matched_events
        FROM automation_logs`
      )
      .first<{
        total_events: number;
        dms_sent: number | null;
        comments_replied: number | null;
        matched_events: number | null;
      }>(),
    db
      .prepare(
        "SELECT COUNT(*) as total_rules, SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) as active_rules FROM automation_rules"
      )
      .first<{ total_rules: number; active_rules: number | null }>(),
    db.prepare("SELECT COUNT(*) as total_contacts FROM contacts").first<{ total_contacts: number }>(),
    db
      .prepare(
        `SELECT
          substr(created_at, 1, 10) as day,
          SUM(CASE WHEN dm_sent_text IS NOT NULL AND status IN ('sent', 'simulated') THEN 1 ELSE 0 END) as dms,
          SUM(CASE WHEN public_reply_text IS NOT NULL AND status IN ('sent', 'simulated') THEN 1 ELSE 0 END) as comments,
          SUM(CASE WHEN status IN ('skipped', 'cooldown') THEN 1 ELSE 0 END) as skipped
        FROM automation_logs
        WHERE created_at >= date('now', '-6 days')
        GROUP BY substr(created_at, 1, 10)
        ORDER BY day ASC`
      )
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

export async function getSettingsMap(db: D1Database): Promise<Record<string, string>> {
  const { results } = await db
    .prepare("SELECT key, value FROM app_settings")
    .all<{ key: string; value: string }>();
  const map: Record<string, string> = {};
  for (const row of results) {
    map[row.key] = row.value;
  }
  return map;
}

export async function setSettings(
  db: D1Database,
  entries: Record<string, string>
): Promise<void> {
  const now = new Date().toISOString();
  const stmts = Object.entries(entries).map(([key, value]) =>
    db
      .prepare(
        `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
      )
      .bind(key, value, now)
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
  dashboardAdminKey: string;
  metaGraphApiVersion: string;
}

export interface OptionalWorkerSecrets {
  META_APP_SECRET?: string;
  META_VERIFY_TOKEN?: string;
  IG_ACCESS_TOKEN?: string;
  IG_ACCOUNT_ID?: string;
  DASHBOARD_ADMIN_KEY?: string;
  ASSETS?: Fetcher;
}

export type WorkerEnv = Env & OptionalWorkerSecrets;

export function resolveRuntimeConfig(
  env: WorkerEnv,
  dbSettings: Record<string, string>
): RuntimeConfig {
  const modeRaw = dbSettings.automation_mode || "dry_run";
  return {
    automationMode: modeRaw === "live" ? "live" : "dry_run",
    igAccountId: env.IG_ACCOUNT_ID || dbSettings.ig_account_id || "",
    igUsername: dbSettings.ig_username || "",
    metaVerifyToken:
      env.META_VERIFY_TOKEN || dbSettings.meta_verify_token || "instaflow_verify_token",
    metaAppSecret: env.META_APP_SECRET || dbSettings.meta_app_secret || "",
    igAccessToken: env.IG_ACCESS_TOKEN || dbSettings.ig_access_token || "",
    dashboardAdminKey: env.DASHBOARD_ADMIN_KEY || dbSettings.dashboard_admin_key || "",
    metaGraphApiVersion: env.META_GRAPH_API_VERSION || "v22.0",
  };
}

export function toPublicSettings(cfg: RuntimeConfig): PublicSettings {
  const token = cfg.metaVerifyToken;
  const preview =
    token.length > 6 ? `${token.slice(0, 3)}••••${token.slice(-3)}` : "••••••";
  return {
    automationMode: cfg.automationMode,
    igAccountId: cfg.igAccountId,
    igUsername: cfg.igUsername,
    metaVerifyTokenConfigured: Boolean(cfg.metaVerifyToken),
    metaVerifyTokenPreview: preview,
    metaAppSecretConfigured: Boolean(cfg.metaAppSecret),
    igAccessTokenConfigured: Boolean(cfg.igAccessToken),
    dashboardAuthRequired: Boolean(cfg.dashboardAdminKey),
    webhookPath: "/api/webhooks/instagram",
  };
}

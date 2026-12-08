-- Migration: 0002_multi_tenant.sql
-- Multi-tenant customer accounts, sessions, and strict per-user data isolation

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  business_name TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('admin', 'customer')),
  plan TEXT NOT NULL DEFAULT 'starter' CHECK (plan IN ('starter', 'pro', 'agency')),
  webhook_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions (user_id);

CREATE TABLE IF NOT EXISTS user_settings (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, key)
);

-- Rebuild automation_rules with user_id tenant scope
CREATE TABLE IF NOT EXISTS automation_rules_v2 (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  trigger_type TEXT NOT NULL CHECK (trigger_type IN ('comment', 'dm', 'story_reply')),
  target_media_id TEXT,
  target_media_label TEXT NOT NULL DEFAULT 'Any Post / Reel',
  match_mode TEXT NOT NULL CHECK (match_mode IN ('contains', 'exact', 'regex', 'any')),
  keywords_json TEXT NOT NULL DEFAULT '[]',
  exclude_keywords_json TEXT NOT NULL DEFAULT '[]',
  public_reply_enabled INTEGER NOT NULL DEFAULT 0,
  public_replies_json TEXT NOT NULL DEFAULT '[]',
  dm_message TEXT NOT NULL,
  dm_cta_title TEXT,
  dm_cta_url TEXT,
  cooldown_minutes INTEGER NOT NULL DEFAULT 60,
  is_active INTEGER NOT NULL DEFAULT 1,
  trigger_count INTEGER NOT NULL DEFAULT 0,
  last_triggered_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO automation_rules_v2 (
  id, user_id, name, description, trigger_type, target_media_id, target_media_label,
  match_mode, keywords_json, exclude_keywords_json,
  public_reply_enabled, public_replies_json,
  dm_message, dm_cta_title, dm_cta_url,
  cooldown_minutes, is_active, trigger_count, last_triggered_at, created_at, updated_at
)
SELECT
  id, 'legacy-system', name, description, trigger_type, target_media_id, target_media_label,
  match_mode, keywords_json, exclude_keywords_json,
  public_reply_enabled, public_replies_json,
  dm_message, dm_cta_title, dm_cta_url,
  cooldown_minutes, is_active, trigger_count, last_triggered_at, created_at, updated_at
FROM automation_rules;

DROP TABLE IF EXISTS automation_rules;
ALTER TABLE automation_rules_v2 RENAME TO automation_rules;

CREATE INDEX IF NOT EXISTS idx_rules_user_trigger_active
  ON automation_rules (user_id, trigger_type, is_active);

-- Rebuild contacts with composite (user_id, ig_user_id) primary key
CREATE TABLE IF NOT EXISTS contacts_v2 (
  user_id TEXT NOT NULL,
  ig_user_id TEXT NOT NULL,
  username TEXT,
  full_name TEXT,
  last_interaction_type TEXT CHECK (last_interaction_type IN ('comment', 'dm', 'story_reply')),
  last_message_text TEXT,
  interaction_count INTEGER NOT NULL DEFAULT 1,
  tags_json TEXT NOT NULL DEFAULT '[]',
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  PRIMARY KEY (user_id, ig_user_id)
);

INSERT OR IGNORE INTO contacts_v2 (
  user_id, ig_user_id, username, full_name, last_interaction_type,
  last_message_text, interaction_count, tags_json, first_seen_at, last_seen_at
)
SELECT
  'legacy-system', ig_user_id, username, full_name, last_interaction_type,
  last_message_text, interaction_count, tags_json, first_seen_at, last_seen_at
FROM contacts;

DROP TABLE IF EXISTS contacts;
ALTER TABLE contacts_v2 RENAME TO contacts;

CREATE INDEX IF NOT EXISTS idx_contacts_user_last_seen
  ON contacts (user_id, last_seen_at DESC);

-- Rebuild automation_logs with user_id tenant scope
CREATE TABLE IF NOT EXISTS automation_logs_v2 (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  rule_id TEXT,
  rule_name TEXT,
  event_type TEXT NOT NULL CHECK (event_type IN ('comment', 'dm', 'story_reply')),
  is_simulated INTEGER NOT NULL DEFAULT 0,
  ig_user_id TEXT,
  username TEXT,
  media_id TEXT,
  comment_id TEXT,
  incoming_text TEXT NOT NULL,
  matched_keyword TEXT,
  public_reply_text TEXT,
  dm_sent_text TEXT,
  status TEXT NOT NULL CHECK (status IN ('sent', 'simulated', 'skipped', 'cooldown', 'failed')),
  error_message TEXT,
  raw_payload_json TEXT,
  created_at TEXT NOT NULL
);

INSERT OR IGNORE INTO automation_logs_v2 (
  id, user_id, rule_id, rule_name, event_type, is_simulated,
  ig_user_id, username, media_id, comment_id,
  incoming_text, matched_keyword, public_reply_text, dm_sent_text,
  status, error_message, raw_payload_json, created_at
)
SELECT
  id, 'legacy-system', rule_id, rule_name, event_type, is_simulated,
  ig_user_id, username, media_id, comment_id,
  incoming_text, matched_keyword, public_reply_text, dm_sent_text,
  status, error_message, raw_payload_json, created_at
FROM automation_logs;

DROP TABLE IF EXISTS automation_logs;
ALTER TABLE automation_logs_v2 RENAME TO automation_logs;

CREATE INDEX IF NOT EXISTS idx_logs_user_created_at
  ON automation_logs (user_id, created_at DESC);

-- Rebuild cooldowns with user_id tenant scope
CREATE TABLE IF NOT EXISTS cooldowns_v2 (
  user_id TEXT NOT NULL,
  rule_id TEXT NOT NULL,
  ig_user_id TEXT NOT NULL,
  last_sent_at TEXT NOT NULL,
  PRIMARY KEY (user_id, rule_id, ig_user_id)
);

INSERT OR IGNORE INTO cooldowns_v2 (user_id, rule_id, ig_user_id, last_sent_at)
SELECT 'legacy-system', rule_id, ig_user_id, last_sent_at FROM cooldowns;

DROP TABLE IF EXISTS cooldowns;
ALTER TABLE cooldowns_v2 RENAME TO cooldowns;

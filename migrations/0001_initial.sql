-- Migration: 0001_initial.sql
-- InstaFlow Instagram DM & Comment Automation schema for Cloudflare D1

CREATE TABLE IF NOT EXISTS automation_rules (
  id TEXT PRIMARY KEY,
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

CREATE INDEX IF NOT EXISTS idx_rules_trigger_active
  ON automation_rules (trigger_type, is_active);

CREATE TABLE IF NOT EXISTS contacts (
  ig_user_id TEXT PRIMARY KEY,
  username TEXT,
  full_name TEXT,
  last_interaction_type TEXT CHECK (last_interaction_type IN ('comment', 'dm', 'story_reply')),
  last_message_text TEXT,
  interaction_count INTEGER NOT NULL DEFAULT 1,
  tags_json TEXT NOT NULL DEFAULT '[]',
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_contacts_last_seen
  ON contacts (last_seen_at DESC);

CREATE TABLE IF NOT EXISTS automation_logs (
  id TEXT PRIMARY KEY,
  rule_id TEXT REFERENCES automation_rules(id) ON DELETE SET NULL,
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

CREATE INDEX IF NOT EXISTS idx_logs_created_at
  ON automation_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_logs_status_event
  ON automation_logs (status, event_type);

CREATE TABLE IF NOT EXISTS cooldowns (
  rule_id TEXT NOT NULL,
  ig_user_id TEXT NOT NULL,
  last_sent_at TEXT NOT NULL,
  PRIMARY KEY (rule_id, ig_user_id)
);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Seed starter templates so the dashboard is immediately demonstrable
INSERT OR IGNORE INTO automation_rules (
  id, name, description, trigger_type, target_media_id, target_media_label,
  match_mode, keywords_json, exclude_keywords_json,
  public_reply_enabled, public_replies_json,
  dm_message, dm_cta_title, dm_cta_url,
  cooldown_minutes, is_active, trigger_count, created_at, updated_at
) VALUES
(
  'rule-comment-guide',
  'Reel Comment -> Lead Magnet DM',
  'Replies publicly to comments containing "guide", "link", or "pdf" and sends the resource link directly via DM.',
  'comment',
  '*',
  'Any Post / Reel',
  'contains',
  '["guide","link","pdf","resource"]',
  '["spam","scam"]',
  1,
  '["Sent it to your DMs! Check your requests tab ✨","Just slid into your DMs with the link! 🙌","Sent! Let me know what you think 💬"]',
  'Hey {{username}}! Thanks for commenting "{{keyword}}" on our post. Here is the direct link you requested:',
  'Open Resource Guide',
  'https://example.com/guide',
  60,
  1,
  0,
  '2026-12-08T09:00:00.000Z',
  '2026-12-08T09:00:00.000Z'
),
(
  'rule-dm-pricing',
  'DM Keyword -> Instant Pricing',
  'Automatically replies to incoming DMs asking about pricing, packages, or rates.',
  'dm',
  NULL,
  'Direct Messages',
  'contains',
  '["price","pricing","cost","rate","package"]',
  '[]',
  0,
  '[]',
  'Hi {{username}}! Thanks for reaching out. Our Starter plan begins at $49/mo and Growth is $149/mo. Tap below to view the full breakdown or book a quick call:',
  'View Plans & Book',
  'https://example.com/pricing',
  30,
  1,
  0,
  '2026-12-08T09:00:00.000Z',
  '2026-12-08T09:00:00.000Z'
),
(
  'rule-comment-collab',
  'Comment "COLLAB" -> Partnership Form',
  'Captures creator or brand partnership inquiries from post comments.',
  'comment',
  '*',
  'Any Post / Reel',
  'exact',
  '["collab","partner","sponsor"]',
  '[]',
  1,
  '["Awesome! Sent you our collab details in DM 🤝"]',
  'Hey {{username}}, love that you want to collaborate! Fill out this 1-minute partnership form and our team will follow up:',
  'Partnership Form',
  'https://example.com/collab',
  120,
  0,
  0,
  '2026-12-08T09:00:00.000Z',
  '2026-12-08T09:00:00.000Z'
);

-- 念 (Nian) — Cloudflare D1 SQLite Schema

CREATE TABLE IF NOT EXISTS app_config (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT,
  color TEXT NOT NULL DEFAULT 'orange', -- 12 restrained hues (see functions/_lib/colors.js)
  role TEXT NOT NULL DEFAULT 'author',  -- 'admin' | 'author'
  wechat_openid TEXT UNIQUE,            -- Reserved for future WeChat Mini Program / QR integration
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  author_id TEXT NOT NULL,
  batch_id TEXT,
  batch_order INTEGER NOT NULL DEFAULT 0,
  reply_to_note_id INTEGER,
  is_starred INTEGER NOT NULL DEFAULT 0,
  starred_at INTEGER,
  content TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS tags (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  creator_id TEXT,
  is_public INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS note_tags (
  note_id INTEGER NOT NULL,
  tag_id INTEGER NOT NULL,
  PRIMARY KEY (note_id, tag_id),
  FOREIGN KEY (note_id) REFERENCES notes(id) ON DELETE CASCADE,
  FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS drafts (
  author_id TEXT PRIMARY KEY,
  step TEXT NOT NULL DEFAULT 'compose',
  raw_text TEXT NOT NULL DEFAULT '',
  lines_json TEXT NOT NULL DEFAULT '[]',
  active_batch_id TEXT,
  reply_to_note_id INTEGER,
  published_json TEXT,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS user_bookmarks (
  user_id TEXT NOT NULL,
  note_id INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, note_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (note_id) REFERENCES notes(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_notes_created_at ON notes(created_at);
CREATE INDEX IF NOT EXISTS idx_notes_author_id ON notes(author_id);
CREATE INDEX IF NOT EXISTS idx_notes_author_created ON notes(author_id, created_at);
CREATE INDEX IF NOT EXISTS idx_notes_batch_id ON notes(batch_id);
CREATE INDEX IF NOT EXISTS idx_notes_reply_to ON notes(reply_to_note_id);
CREATE INDEX IF NOT EXISTS idx_notes_starred ON notes(is_starred, created_at);
CREATE INDEX IF NOT EXISTS idx_note_tags_tag_id ON note_tags(tag_id);
CREATE INDEX IF NOT EXISTS idx_tags_lower_name ON tags(LOWER(name));
CREATE INDEX IF NOT EXISTS idx_users_lower_username ON users(LOWER(username));
CREATE INDEX IF NOT EXISTS idx_users_lower_display_name ON users(LOWER(display_name));
CREATE INDEX IF NOT EXISTS idx_user_bookmarks_user ON user_bookmarks(user_id, created_at);

CREATE TABLE IF NOT EXISTS weekly_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  mode TEXT NOT NULL,                 -- 'auto' | 'manual'
  start_date TEXT NOT NULL,           -- 'YYYY-MM-DD' (Beijing UTC+8)
  end_date TEXT NOT NULL,             -- 'YYYY-MM-DD' (Beijing UTC+8)
  scope TEXT NOT NULL DEFAULT 'all',  -- 'all' | 'public'
  subject TEXT NOT NULL,
  note_count INTEGER NOT NULL DEFAULT 0,
  char_count INTEGER NOT NULL DEFAULT 0,
  recipients_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'sent', -- 'sent' | 'partial' | 'skipped' | 'failed'
  error_message TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_weekly_reports_period ON weekly_reports(mode, start_date, end_date, status);
CREATE INDEX IF NOT EXISTS idx_weekly_reports_created ON weekly_reports(created_at DESC);

CREATE TABLE IF NOT EXISTS site_assets (
  key TEXT PRIMARY KEY,
  mime_type TEXT NOT NULL,
  data_base64 TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS invite_codes (
  code TEXT PRIMARY KEY,
  created_by TEXT NOT NULL,
  max_uses INTEGER NOT NULL DEFAULT 1,
  used_count INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER,
  revoked_at INTEGER,
  note TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_invite_codes_created ON invite_codes(created_at DESC);

-- The Worker reads this key from the primary before serving cached public content.
-- Mutate it in the same transaction as the data, including writes from older clients.
INSERT OR IGNORE INTO app_config (key, value) VALUES ('public_read_revision', lower(hex(randomblob(16))));

CREATE TRIGGER IF NOT EXISTS public_read_note_tags_insert
AFTER INSERT ON note_tags
BEGIN
  UPDATE app_config SET value = lower(hex(randomblob(16))) WHERE key = 'public_read_revision';
END;

CREATE TRIGGER IF NOT EXISTS public_read_note_tags_update
AFTER UPDATE ON note_tags
BEGIN
  UPDATE app_config SET value = lower(hex(randomblob(16))) WHERE key = 'public_read_revision';
END;

CREATE TRIGGER IF NOT EXISTS public_read_note_tags_delete
AFTER DELETE ON note_tags
BEGIN
  UPDATE app_config SET value = lower(hex(randomblob(16))) WHERE key = 'public_read_revision';
END;

CREATE TRIGGER IF NOT EXISTS public_read_notes_update
AFTER UPDATE ON notes
BEGIN
  UPDATE app_config SET value = lower(hex(randomblob(16))) WHERE key = 'public_read_revision';
END;

CREATE TRIGGER IF NOT EXISTS public_read_notes_delete
AFTER DELETE ON notes
BEGIN
  UPDATE app_config SET value = lower(hex(randomblob(16))) WHERE key = 'public_read_revision';
END;

CREATE TRIGGER IF NOT EXISTS public_read_tags_update
AFTER UPDATE ON tags
BEGIN
  UPDATE app_config SET value = lower(hex(randomblob(16))) WHERE key = 'public_read_revision';
END;

CREATE TRIGGER IF NOT EXISTS public_read_tags_delete
AFTER DELETE ON tags
BEGIN
  UPDATE app_config SET value = lower(hex(randomblob(16))) WHERE key = 'public_read_revision';
END;

CREATE TRIGGER IF NOT EXISTS public_read_users_update
AFTER UPDATE OF display_name, color ON users
WHEN NEW.display_name IS NOT OLD.display_name OR NEW.color IS NOT OLD.color
BEGIN
  UPDATE app_config SET value = lower(hex(randomblob(16))) WHERE key = 'public_read_revision';
END;

CREATE TRIGGER IF NOT EXISTS public_read_app_config_insert
AFTER INSERT ON app_config
WHEN NEW.key IN ('site_settings', 'site_settings_rev')
BEGIN
  UPDATE app_config SET value = lower(hex(randomblob(16))) WHERE key = 'public_read_revision';
END;

CREATE TRIGGER IF NOT EXISTS public_read_app_config_update
AFTER UPDATE ON app_config
WHEN NEW.key IN ('site_settings', 'site_settings_rev')
BEGIN
  UPDATE app_config SET value = lower(hex(randomblob(16))) WHERE key = 'public_read_revision';
END;

CREATE TRIGGER IF NOT EXISTS public_read_app_config_delete
AFTER DELETE ON app_config
WHEN OLD.key IN ('site_settings', 'site_settings_rev')
BEGIN
  UPDATE app_config SET value = lower(hex(randomblob(16))) WHERE key = 'public_read_revision';
END;

CREATE TABLE IF NOT EXISTS note_restore_ids (
  scope TEXT NOT NULL,
  source_note TEXT NOT NULL,
  note_id INTEGER NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  pending_parent TEXT,
  PRIMARY KEY (scope, source_note),
  UNIQUE (scope, note_id)
);
CREATE INDEX IF NOT EXISTS idx_restore_pending ON note_restore_ids(scope, pending_parent)
  WHERE pending_parent IS NOT NULL;

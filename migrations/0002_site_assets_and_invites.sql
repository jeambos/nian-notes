-- Incremental migration 0002: dynamic site assets, invite codes, and lookup indexes
-- (Note: user disable state is stored in app_config key `user_disabled:<id>` for zero-downtime compatibility.)
-- Safe & idempotent additive migration; never drops or modifies existing note data.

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
CREATE INDEX IF NOT EXISTS idx_users_lower_username ON users(LOWER(username));
CREATE INDEX IF NOT EXISTS idx_users_lower_display_name ON users(LOWER(display_name));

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

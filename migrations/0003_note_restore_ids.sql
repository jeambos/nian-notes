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

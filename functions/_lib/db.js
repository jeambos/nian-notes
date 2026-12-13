import { SITE_CONFIG } from './site-config.js';

let extendedSchemaReady = false;
let extendedSchemaPromise = null;

/**
 * Safely and idempotently applies incremental schema additions
 * (`tags.creator_id`, `tags.is_public`, `notes.reply_to_note_id`, `drafts.reply_to_note_id`)
 * once per Worker isolate without touching existing rows.
 */
export async function ensureExtendedSchema(db) {
  if (extendedSchemaReady || !db) return;
  if (extendedSchemaPromise) {
    await extendedSchemaPromise;
    return;
  }

  extendedSchemaPromise = (async () => {
    try {
      const [tagsInfo, notesInfo, draftsInfo] = await db.batch([
        db.prepare('PRAGMA table_info(tags)'),
        db.prepare('PRAGMA table_info(notes)'),
        db.prepare('PRAGMA table_info(drafts)'),
      ]);

      const tagCols = new Set((tagsInfo?.results || []).map((r) => r.name));
      const noteCols = new Set((notesInfo?.results || []).map((r) => r.name));
      const draftCols = new Set((draftsInfo?.results || []).map((r) => r.name));

      const migrations = [];
      let addedCreatorId = false;

      if (!tagCols.has('creator_id')) {
        migrations.push(db.prepare('ALTER TABLE tags ADD COLUMN creator_id TEXT'));
        addedCreatorId = true;
      }
      if (!tagCols.has('is_public')) {
        migrations.push(db.prepare('ALTER TABLE tags ADD COLUMN is_public INTEGER NOT NULL DEFAULT 1'));
      }
      if (!noteCols.has('reply_to_note_id')) {
        migrations.push(db.prepare('ALTER TABLE notes ADD COLUMN reply_to_note_id INTEGER'));
      }
      if (!draftCols.has('reply_to_note_id')) {
        migrations.push(db.prepare('ALTER TABLE drafts ADD COLUMN reply_to_note_id INTEGER'));
      }

      if (migrations.length) {
        await db.batch(migrations);
      }

      await db.batch([
        db.prepare('CREATE INDEX IF NOT EXISTS idx_notes_reply_to ON notes(reply_to_note_id)'),
        db.prepare(
          `CREATE TABLE IF NOT EXISTS weekly_reports (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            mode TEXT NOT NULL,
            start_date TEXT NOT NULL,
            end_date TEXT NOT NULL,
            scope TEXT NOT NULL DEFAULT 'all',
            subject TEXT NOT NULL,
            note_count INTEGER NOT NULL DEFAULT 0,
            char_count INTEGER NOT NULL DEFAULT 0,
            recipients_json TEXT NOT NULL DEFAULT '[]',
            status TEXT NOT NULL DEFAULT 'sent',
            error_message TEXT,
            created_at INTEGER NOT NULL
          )`
        ),
        db.prepare(
          'CREATE INDEX IF NOT EXISTS idx_weekly_reports_period ON weekly_reports(mode, start_date, end_date, status)'
        ),
        db.prepare(
          'CREATE INDEX IF NOT EXISTS idx_weekly_reports_created ON weekly_reports(created_at DESC)'
        ),
      ]);

      // Backfill existing tags when creator_id is NULL
      if (addedCreatorId || tagCols.has('creator_id')) {
        const legacyOwner = String(SITE_CONFIG.setup.legacyBackfillOwner || '').trim().toLowerCase();
        const ownerRow = legacyOwner
          ? await db
              .prepare(
                `SELECT id FROM users
                 ORDER BY
                   CASE
                     WHEN LOWER(display_name) = ?1 THEN 0
                     WHEN LOWER(username) = ?1 THEN 1
                     WHEN role = 'admin' THEN 2
                     ELSE 3
                   END,
                   created_at ASC
                 LIMIT 1`
              )
              .bind(legacyOwner)
              .first()
          : await db
              .prepare(
                `SELECT id FROM users
                 ORDER BY
                   CASE WHEN role = 'admin' THEN 0 ELSE 1 END,
                   created_at ASC
                 LIMIT 1`
              )
              .first();
        if (ownerRow?.id) {
          await db
            .prepare('UPDATE tags SET creator_id = ?1 WHERE creator_id IS NULL')
            .bind(ownerRow.id)
            .run();
        }
      }

      extendedSchemaReady = true;
    } catch {
      // Allow retry on next request if D1 had a transient hiccup
      extendedSchemaPromise = null;
    }
  })();

  await extendedSchemaPromise;
}

export function normalizeNoteContent(rawContent) {
  return String(rawContent || '')
    .replace(/\r\n?/g, '\n')
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n\n');
}

export const RESERVED_TAG_SLUGS = new Set([
  'write',
  'dates',
  'authors',
  'stars',
  'bookmarks',
  'api',
  'assets',
  'site-assets',
  'sw.js',
  'feed.xml',
  'sitemap.xml',
  'robots.txt',
  'manifest.webmanifest',
  'index.html',
]);

export function normalizeTags(rawTags) {
  let list = [];
  if (Array.isArray(rawTags)) {
    list = rawTags;
  } else if (typeof rawTags === 'string') {
    list = rawTags.split(/[,，\n]+/);
  }

  const seen = new Set();
  const result = [];

  for (const item of list) {
    if (typeof item !== 'string') continue;
    const cleaned = item
      .trim()
      .replace(/^#+/, '')
      .replace(/\//g, '-')
      .replace(/\s+/g, ' ')
      .trim();

    if (!cleaned || cleaned.length > 40) continue;
    const key = cleaned.toLowerCase();
    if (RESERVED_TAG_SLUGS.has(key)) continue;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
    if (result.length >= 12) break;
  }

  return result;
}

export async function resolveCanonicalTagName(db, name) {
  const existing = await db
    .prepare(
      'SELECT id, name, creator_id, is_public FROM tags WHERE LOWER(name) = LOWER(?1) ORDER BY id ASC LIMIT 1'
    )
    .bind(name)
    .first();
  return existing
    ? {
        id: existing.id,
        name: existing.name,
        creatorId: existing.creator_id || null,
        isPublic: existing.is_public === 0 ? false : true,
      }
    : null;
}

export async function pruneOrphanTags(db) {
  await db
    .prepare(
      `DELETE FROM tags
       WHERE id NOT IN (SELECT DISTINCT tag_id FROM note_tags)`
    )
    .run();
}

export async function saveNoteWithTag(db, { noteId = null, authorId, creatorId, content, tag, now,
  replyToNoteId = null, defaultIsPublic }) {
  // Resolve the canonical spelling and inherit visibility inside the same write transaction.
  const createTag = db.prepare(`INSERT INTO tags (name, creator_id, is_public, created_at)
    SELECT ?1, ?2, CASE WHEN ?3 IS NULL THEN ?4 ELSE COALESCE((
      SELECT MIN(t.is_public) FROM tags t JOIN note_tags nt ON nt.tag_id = t.id WHERE nt.note_id = ?3
    ), 0) END, ?5
    WHERE NOT EXISTS (SELECT 1 FROM tags WHERE LOWER(name) = LOWER(?1))`)
    .bind(tag, creatorId, noteId, defaultIsPublic ? 1 : 0, now);
  const writeNote = noteId === null
    ? db.prepare('INSERT INTO notes(author_id, reply_to_note_id, content, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?4) RETURNING id')
        .bind(authorId, replyToNoteId, content, now)
    : db.prepare('UPDATE notes SET content = ?1, updated_at = ?2 WHERE id = ?3 RETURNING id')
        .bind(content, now, noteId);
  const canonical = 'SELECT id FROM tags WHERE LOWER(name) = LOWER(?1) ORDER BY id LIMIT 1';
  const statements = [createTag, writeNote];
  if (noteId !== null) statements.push(db.prepare('DELETE FROM note_tags WHERE note_id = ?1').bind(noteId));
  // AUTOINCREMENT assigns the maximum id; this batch holds the write transaction throughout.
  statements.push(db.prepare(`INSERT INTO note_tags (note_id, tag_id)
    VALUES (COALESCE(?2, (SELECT MAX(id) FROM notes)), (${canonical}))`).bind(tag, noteId));
  if (noteId !== null) statements.push(db.prepare('DELETE FROM tags WHERE id NOT IN (SELECT tag_id FROM note_tags)'));
  statements.push(db.prepare(`SELECT name FROM tags WHERE id = (${canonical})`).bind(tag));
  const result = await db.batch(statements);
  return { id: Number(result[1].results[0].id), tag: result.at(-1).results[0].name };
}

export async function getTagsForNoteIds(db, noteIds, { withMetadata = false } = {}) {
  const map = new Map();
  if (!noteIds.length) return map;

  // Cloudflare D1 limits bound parameters to 100 per query; batch chunks in a single round-trip
  const CHUNK_SIZE = 80;
  const stmts = [];
  for (let offset = 0; offset < noteIds.length; offset += CHUNK_SIZE) {
    const chunk = noteIds.slice(offset, offset + CHUNK_SIZE);
    const placeholders = chunk.map((_, i) => `?${i + 1}`).join(', ');
    stmts.push(
      db
        .prepare(
          `SELECT nt.note_id, t.name ${withMetadata ? ', t.is_public, t.creator_id' : ''}
           FROM note_tags nt
           JOIN tags t ON t.id = nt.tag_id
           WHERE nt.note_id IN (${placeholders})
           ORDER BY t.id ASC`
        )
        .bind(...chunk)
    );
  }

  const batchRes = await db.batch(stmts);
  for (const res of batchRes || []) {
    for (const row of res?.results || []) {
      const list = map.get(row.note_id) || [];
      list.push(withMetadata ? { name: row.name, isPublic: row.is_public === 1, creatorId: row.creator_id } : row.name);
      map.set(row.note_id, list);
    }
  }
  return map;
}

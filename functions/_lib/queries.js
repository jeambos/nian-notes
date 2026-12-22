import { normalizeAuthorColor } from './colors.js';
import { getTimezoneOffsetMs } from './site-config.js';
import { getCachedRuntimeSiteConfig } from './site-settings.js';

export const TZ_OFFSET_MS = getTimezoneOffsetMs();
export const DAY_MS = 24 * 60 * 60 * 1000;
export const DATE_FOOTER_LIMIT = 16;

function getLiveTzOffsetMs() {
  return getTimezoneOffsetMs(getCachedRuntimeSiteConfig());
}

const TAG_PAIR_SEP = '\u001f';
const TAG_KV_SEP = '\u001e';

const CHAR_COUNT_SQL = `SUM(
  LENGTH(
    REPLACE(
      REPLACE(
        REPLACE(
          REPLACE(n.content, char(10), ''),
          char(13),
          ''
        ),
        char(9),
        ''
      ),
      ' ',
      ''
    )
  )
)`;

const NOTE_TAGS_SUBQUERY_SQL = `(
  SELECT GROUP_CONCAT(t2.id || char(30) || t2.name, char(31))
  FROM note_tags nt2
  JOIN tags t2 ON t2.id = nt2.tag_id
  WHERE nt2.note_id = n.id
)`;

export const PUBLIC_NOTE_PREDICATE = `1 = (
  SELECT MIN(t_pub.is_public)
  FROM note_tags nt_pub
  JOIN tags t_pub ON t_pub.id = nt_pub.tag_id
  WHERE nt_pub.note_id = n.id
)`;

function buildNoteWhereClause({ authorId = null, publicOnly = false, extra = [] } = {}) {
  const conds = [...extra];
  if (authorId) conds.push('n.author_id = ?');
  if (publicOnly) conds.push(PUBLIC_NOTE_PREDICATE);
  return conds.length ? `WHERE ${conds.join(' AND ')}` : '';
}

function stripLineMarkdownForSnippet(line) {
  return String(line || '')
    .trim()
    .replace(/^#{1,6}[ \t]+/, '')
    .replace(/[ \t]+#+$/, '')
    .replace(/^-[ \t]+/, '')
    .replace(/\\\|/g, '|')
    .replace(/^\|+|\|+$/g, '')
    .replace(/\|/g, ' ')
    .replace(/`([^`\n]+?)`/g, '$1')
    .replace(/\*\*\*([^*\n]+?)\*\*\*/g, '$1')
    .replace(/\*\*([^*\n]+?)\*\*/g, '$1')
    .replace(/(^|[^*])\*([^*\n]+?)\*(?!\*)/g, '$1$2')
    .replace(/\s+/g, ' ')
    .trim();
}

function isSnippetTableDelimiter(line) {
  const s = String(line || '').trim();
  if (!s || !s.includes('|')) return false;
  const parts = s
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
  return parts.length > 0 && parts.every((c) => /^:?-{1,}:?$/.test(c));
}

export function toFirstLineSnippet(rawContent, maxLen = 46) {
  const firstLine = String(rawContent || '')
    .replace(/\r\n?/g, '\n')
    .split(/\n+/)
    .map((l) => l.trim())
    .find((l) => Boolean(l) && !isSnippetTableDelimiter(l));
  if (!firstLine) return '';

  const cleaned = stripLineMarkdownForSnippet(firstLine);
  if (!cleaned) return '';
  const chars = Array.from(cleaned);
  return chars.length > maxLen ? `${chars.slice(0, maxLen).join('')}…` : cleaned;
}

export function toPreviewSnippet(rawContent, maxLen = 80) {
  const lines = String(rawContent || '')
    .replace(/\r\n?/g, '\n')
    .split(/\n+/)
    .map((l) => l.trim())
    .filter((l) => Boolean(l) && !isSnippetTableDelimiter(l));
  if (!lines.length) return '';

  const combined = lines
    .map((line) => stripLineMarkdownForSnippet(line))
    .filter(Boolean)
    .join(' ');

  if (!combined) return '';
  const chars = Array.from(combined);
  return chars.length > maxLen ? `${chars.slice(0, maxLen).join('')}…` : combined;
}

function parseGroupedTags(raw, fallback = []) {
  if (!raw || typeof raw !== 'string') return fallback;
  const pairs = [];
  for (const token of raw.split(TAG_PAIR_SEP)) {
    if (!token) continue;
    const sepIdx = token.indexOf(TAG_KV_SEP);
    if (sepIdx === -1) {
      pairs.push({ id: Number.MAX_SAFE_INTEGER, name: token });
    } else {
      const id = Number.parseInt(token.slice(0, sepIdx), 10);
      const name = token.slice(sepIdx + 1);
      if (name) {
        pairs.push({ id: Number.isFinite(id) ? id : Number.MAX_SAFE_INTEGER, name });
      }
    }
  }
  if (!pairs.length) return fallback;
  pairs.sort((a, b) => a.id - b.id);
  const seen = new Set();
  const names = [];
  for (const p of pairs) {
    if (seen.has(p.name)) continue;
    seen.add(p.name);
    names.push(p.name);
  }
  return names.length ? names : fallback;
}

/**
 * Hydrates `replyTo` (the parent note quoted by each note) and `replies` (all notes quoting each note)
 * in at most ONE D1 batch round-trip while strictly respecting `authorId` isolation and `publicOnly` visibility.
 */
async function attachNoteQuoteLinks(db, notes, { authorId = null, publicOnly = false } = {}) {
  if (!db || !Array.isArray(notes) || !notes.length) return notes;

  const noteIds = [];
  const parentIds = new Set();
  for (const n of notes) {
    if (Number.isFinite(Number(n.id)) && Number(n.id) > 0) {
      noteIds.push(Number(n.id));
    }
    const pid = Number(n.replyToNoteId || 0);
    if (Number.isFinite(pid) && pid > 0) {
      parentIds.add(pid);
    }
  }

  const extraVisibility = [];
  if (publicOnly) extraVisibility.push(PUBLIC_NOTE_PREDICATE);
  if (authorId) extraVisibility.push('n.author_id = ?');
  const visibilitySql = extraVisibility.length ? ` AND ${extraVisibility.join(' AND ')}` : '';

  const parentMap = new Map();
  const repliesMap = new Map();
  const stmts = [];
  const stmtKinds = [];

  const CHUNK = 60;
  const parentArr = Array.from(parentIds);
  for (let i = 0; i < parentArr.length; i += CHUNK) {
    const chunk = parentArr.slice(i, i + CHUNK);
    const placeholders = chunk.map(() => '?').join(', ');
    const params = authorId ? [...chunk, authorId] : [...chunk];
    stmts.push(
      db
        .prepare(
          `SELECT
             n.id,
             n.content,
             n.created_at,
             u.display_name AS author_name,
             (
               SELECT t.name
               FROM note_tags nt
               JOIN tags t ON t.id = nt.tag_id
               WHERE nt.note_id = n.id
               ORDER BY nt.tag_id ASC
               LIMIT 1
             ) AS tag_name
           FROM notes n
           LEFT JOIN users u ON u.id = n.author_id
           WHERE n.id IN (${placeholders})${visibilitySql}`
        )
        .bind(...params)
    );
    stmtKinds.push('parent');
  }

  for (let i = 0; i < noteIds.length; i += CHUNK) {
    const chunk = noteIds.slice(i, i + CHUNK);
    const placeholders = chunk.map(() => '?').join(', ');
    const params = authorId ? [...chunk, authorId] : [...chunk];
    stmts.push(
      db
        .prepare(
          `SELECT
             n.id,
             n.reply_to_note_id,
             n.content,
             n.created_at,
             u.display_name AS author_name,
             (
               SELECT t.name
               FROM note_tags nt
               JOIN tags t ON t.id = nt.tag_id
               WHERE nt.note_id = n.id
               ORDER BY nt.tag_id ASC
               LIMIT 1
             ) AS tag_name
           FROM notes n
           LEFT JOIN users u ON u.id = n.author_id
           WHERE n.reply_to_note_id IN (${placeholders})${visibilitySql}
           ORDER BY n.created_at ASC, n.id ASC`
        )
        .bind(...params)
    );
    stmtKinds.push('replies');
  }

  if (stmts.length) {
    const results = await db.batch(stmts);
    for (let i = 0; i < results.length; i++) {
      const kind = stmtKinds[i];
      const rows = results[i]?.results || [];
      if (kind === 'parent') {
        for (const r of rows) {
          parentMap.set(Number(r.id), {
            id: Number(r.id),
            tag: r.tag_name || '',
            snippet: toFirstLineSnippet(r.content, 48),
            authorName: r.author_name || '作者',
            createdAt: Number(r.created_at || 0),
          });
        }
      } else {
        for (const r of rows) {
          const targetId = Number(r.reply_to_note_id || 0);
          if (!targetId) continue;
          const list = repliesMap.get(targetId) || [];
          list.push({
            id: Number(r.id),
            tag: r.tag_name || '',
            snippet: toFirstLineSnippet(r.content, 48),
            authorName: r.author_name || '作者',
            createdAt: Number(r.created_at || 0),
          });
          repliesMap.set(targetId, list);
        }
      }
    }
  }

  for (const n of notes) {
    const pid = Number(n.replyToNoteId || 0);
    n.replyTo = pid && parentMap.has(pid) ? parentMap.get(pid) : null;
    n.replies = repliesMap.get(Number(n.id)) || [];
    delete n.replyToNoteId;
  }

  return notes;
}

/**
 * Hydrates per-user private bookmark state (`isBookmarked`) in at most ONE D1 batch round-trip.
 */
export async function attachUserBookmarkFlags(db, notes, viewerUserId = null) {
  if (!Array.isArray(notes) || !notes.length) return notes;
  if (!db || !viewerUserId) {
    for (const n of notes) {
      n.isBookmarked = false;
    }
    return notes;
  }

  const noteIds = [];
  for (const n of notes) {
    const id = Number(n.id || 0);
    if (Number.isFinite(id) && id > 0) noteIds.push(id);
  }
  if (!noteIds.length) {
    for (const n of notes) n.isBookmarked = false;
    return notes;
  }

  const bookmarkedSet = new Set();
  const CHUNK = 80;
  const stmts = [];
  for (let i = 0; i < noteIds.length; i += CHUNK) {
    const chunk = noteIds.slice(i, i + CHUNK);
    const placeholders = chunk.map(() => '?').join(', ');
    stmts.push(
      db
        .prepare(
          `SELECT note_id
           FROM user_bookmarks
           WHERE user_id = ? AND note_id IN (${placeholders})`
        )
        .bind(viewerUserId, ...chunk)
    );
  }

  if (stmts.length) {
    try {
      const results = await db.batch(stmts);
      for (const res of results) {
        for (const r of res?.results || []) {
          bookmarkedSet.add(Number(r.note_id));
        }
      }
    } catch {
      // Graceful fallback if table is momentarily unavailable
    }
  }

  for (const n of notes) {
    n.isBookmarked = bookmarkedSet.has(Number(n.id));
  }
  return notes;
}

export function buildAllTagsStatements(db, authorId = null, publicOnly = false) {
  const conds = [];
  if (authorId) conds.push('n.author_id = ?1');
  if (publicOnly) {
    conds.push('t.is_public = 1');
    conds.push(PUBLIC_NOTE_PREDICATE);
  }
  const whereClause = conds.length ? `WHERE ${conds.join(' AND ')}` : '';

  const statsQuery = db.prepare(
    `SELECT
       t.id,
       t.name,
       t.creator_id,
       t.is_public,
       COUNT(nt.note_id) AS note_count,
       ${CHAR_COUNT_SQL} AS char_count,
       MAX(n.created_at) AS latest_at,
       MIN(n.created_at) AS first_at
     FROM tags t
     JOIN note_tags nt ON nt.tag_id = t.id
     JOIN notes n ON n.id = nt.note_id
     ${whereClause}
     GROUP BY t.id, t.name, t.creator_id, t.is_public
     HAVING note_count > 0
     ORDER BY latest_at DESC, t.id ASC`
  );

  const previewsQuery = db.prepare(
    `WITH ranked AS (
       SELECT
         nt.tag_id,
         n.content,
         ROW_NUMBER() OVER (
           PARTITION BY nt.tag_id
           ORDER BY n.created_at DESC, n.id DESC
         ) AS rn
       FROM note_tags nt
       JOIN tags t ON t.id = nt.tag_id
       JOIN notes n ON n.id = nt.note_id
       ${whereClause}
     )
     SELECT tag_id, content
     FROM ranked
     WHERE rn <= 3
     ORDER BY tag_id ASC, rn ASC`
  );

  const statsStmt = authorId ? statsQuery.bind(authorId) : statsQuery;
  const previewsStmt = authorId ? previewsQuery.bind(authorId) : previewsQuery;
  return [statsStmt, previewsStmt];
}

export function assembleAllTags(statsRes, previewsRes) {
  const previewMap = new Map();
  for (const row of previewsRes?.results || []) {
    const list = previewMap.get(row.tag_id) || [];
    const snippet = toPreviewSnippet(row.content, 80);
    if (snippet) list.push(snippet);
    previewMap.set(row.tag_id, list);
  }

  return (statsRes?.results || []).map((row) => ({
    id: row.id,
    name: row.name,
    creatorId: row.creator_id || null,
    isPublic: row.is_public === 0 ? false : true,
    count: Number(row.note_count || 0),
    charCount: Number(row.char_count || 0),
    latestAt: Number(row.latest_at || 0),
    firstAt: Number(row.first_at || 0),
    previews: previewMap.get(row.id) || [],
  }));
}

/**
 * Fetches all tags with note counts, character counts, and top-3 previews in ONE D1 round-trip.
 */
export async function queryAllTags(db, { authorId = null, publicOnly = false } = {}) {
  const [statsRes, previewsRes] = await db.batch(buildAllTagsStatements(db, authorId, publicOnly));
  return assembleAllTags(statsRes, previewsRes);
}

/**
 * Fetches a single tag's notes (with author, tags, and quote-reply links).
 * When `includeAllTags` is true (for SSR hydration), also fetches the full tag directory in the same batch.
 */
export async function queryTagDetail(
  db,
  tagName,
  orderParam = 'asc',
  { includeAllTags = false, authorId = null, publicOnly = false, viewerUserId = null } = {}
) {
  const order = String(orderParam || 'asc').toLowerCase() === 'desc' ? 'desc' : 'asc';
  const orderSql = order === 'desc' ? 'DESC' : 'ASC';

  const tagStmt = db
    .prepare(
      'SELECT id, name, creator_id, is_public FROM tags WHERE LOWER(name) = LOWER(?1) ORDER BY id ASC LIMIT 1'
    )
    .bind(tagName);

  const notesQuery = db.prepare(
    `SELECT
       n.id,
       n.reply_to_note_id,
       n.is_starred,
       n.starred_at,
       n.content,
       n.created_at,
       n.updated_at,
       n.author_id,
       u.display_name AS author_name,
       u.color AS author_color,
       CASE WHEN ${PUBLIC_NOTE_PREDICATE} THEN 1 ELSE 0 END AS is_public,
       ${NOTE_TAGS_SUBQUERY_SQL} AS tag_names
     FROM notes n
     JOIN note_tags nt ON nt.note_id = n.id
     LEFT JOIN users u ON u.id = n.author_id
     WHERE nt.tag_id = (
       SELECT id FROM tags WHERE LOWER(name) = LOWER(?1) ORDER BY id ASC LIMIT 1
     )
     ${authorId ? 'AND n.author_id = ?2' : ''}
     ${publicOnly ? `AND ${PUBLIC_NOTE_PREDICATE}` : ''}
     ORDER BY n.created_at ${orderSql}, n.id ${orderSql}`
  );
  const notesStmt = authorId ? notesQuery.bind(tagName, authorId) : notesQuery.bind(tagName);

  const otherAuthorStmt = authorId
    ? db
        .prepare(
          `SELECT 1 AS hit
           FROM note_tags nt
           JOIN notes n ON n.id = nt.note_id
           WHERE nt.tag_id = (
             SELECT id FROM tags WHERE LOWER(name) = LOWER(?1) ORDER BY id ASC LIMIT 1
           )
           AND n.author_id != ?2
           LIMIT 1`
        )
        .bind(tagName, authorId)
    : null;

  const stmts = [tagStmt, notesStmt];
  if (otherAuthorStmt) stmts.push(otherAuthorStmt);
  const allTagsOffset = stmts.length;
  if (includeAllTags) {
    stmts.push(...buildAllTagsStatements(db, authorId, publicOnly));
  }

  const batchResults = await db.batch(stmts);
  const tagRow = batchResults[0]?.results?.[0] || null;
  const hasOtherAuthorsInTag = otherAuthorStmt
    ? Boolean(batchResults[2]?.results?.[0]?.hit)
    : false;
  const allTags = includeAllTags
    ? assembleAllTags(batchResults[allTagsOffset], batchResults[allTagsOffset + 1])
    : null;

  if (!tagRow || (publicOnly && tagRow.is_public === 0)) {
    return {
      found: false,
      tag: null,
      order,
      notes: [],
      ...(includeAllTags ? { allTags } : {}),
    };
  }

  const rows = batchResults[1]?.results || [];
  const notes = rows.map((row) => ({
    id: row.id,
    replyToNoteId: row.reply_to_note_id ? Number(row.reply_to_note_id) : null,
    isStarred: Boolean(row.is_starred),
    starredAt: row.starred_at ? Number(row.starred_at) : null,
    isBookmarked: false,
    isPublic: Boolean(row.is_public),
    content: row.content,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
    author: {
      id: row.author_id,
      name: row.author_name || '作者',
      color: normalizeAuthorColor(row.author_color),
    },
    tags: parseGroupedTags(row.tag_names, [tagRow.name]),
  }));

  // In isolated mode, treat a tag with 0 notes from this author as not found for this author
  if (authorId && notes.length === 0) {
    return {
      found: false,
      tag: null,
      order,
      notes: [],
      ...(includeAllTags ? { allTags } : {}),
    };
  }

  await Promise.all([
    attachNoteQuoteLinks(db, notes, { authorId, publicOnly }),
    attachUserBookmarkFlags(db, notes, viewerUserId),
  ]);

  return {
    found: true,
    tag: {
      id: tagRow.id,
      name: tagRow.name,
      creatorId: tagRow.creator_id || null,
      isPublic: tagRow.is_public === 0 ? false : true,
      hasOtherAuthors: authorId
        ? hasOtherAuthorsInTag
        : new Set(notes.map((n) => n.author?.id).filter(Boolean)).size > 1,
      count: notes.length,
    },
    order,
    notes,
    ...(includeAllTags ? { allTags } : {}),
  };
}

export function parseDateKey(raw) {
  const clean = String(raw || '').trim();
  const match = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const utcCheck = new Date(Date.UTC(y, m - 1, d));
  if (
    utcCheck.getUTCFullYear() !== y ||
    utcCheck.getUTCMonth() + 1 !== m ||
    utcCheck.getUTCDate() !== d
  ) {
    return null;
  }
  const startMs = Date.UTC(y, m - 1, d) - getLiveTzOffsetMs();
  return { date: clean, startMs, endMs: startMs + DAY_MS };
}

export function buildAllDatesStatements(db, orderParam = 'desc', authorId = null, publicOnly = false) {
  const tzOffsetMs = getLiveTzOffsetMs();
  const order = String(orderParam || 'desc').toLowerCase() === 'asc' ? 'asc' : 'desc';
  const orderSql = order === 'asc' ? 'ASC' : 'DESC';
  const conds = [];
  if (authorId) conds.push('n.author_id = ?1');
  if (publicOnly) conds.push(PUBLIC_NOTE_PREDICATE);
  const whereClause = conds.length ? `WHERE ${conds.join(' AND ')}` : '';

  const summaryQuery = db.prepare(
    `SELECT
       strftime('%Y-%m-%d', (n.created_at + ${tzOffsetMs}) / 1000, 'unixepoch') AS date_key,
       COUNT(n.id) AS note_count,
       ${CHAR_COUNT_SQL} AS char_count,
       MAX(n.created_at) AS latest_at,
       MIN(n.created_at) AS first_at
     FROM notes n
     ${whereClause}
     GROUP BY date_key
     HAVING note_count > 0
     ORDER BY date_key ${orderSql}`
  );

  const previewQuery = db.prepare(
    `WITH ranked AS (
       SELECT
         strftime('%Y-%m-%d', (n.created_at + ${tzOffsetMs}) / 1000, 'unixepoch') AS date_key,
         n.id,
         n.content,
         n.created_at,
         u.id AS author_id,
         u.display_name AS author_name,
         u.color AS author_color,
         (
           SELECT t.name
           FROM note_tags nt
           JOIN tags t ON t.id = nt.tag_id
           WHERE nt.note_id = n.id
           ORDER BY nt.tag_id ASC
           LIMIT 1
         ) AS tag_name,
         ROW_NUMBER() OVER (
           PARTITION BY strftime('%Y-%m-%d', (n.created_at + ${tzOffsetMs}) / 1000, 'unixepoch')
           ORDER BY n.created_at ${orderSql}, n.id ${orderSql}
         ) AS rn
       FROM notes n
       JOIN users u ON u.id = n.author_id
       ${whereClause}
     )
     SELECT date_key, id, content, created_at, author_id, author_name, author_color, tag_name
     FROM ranked
     WHERE rn <= 5
     ORDER BY date_key ${orderSql}, rn ASC`
  );

  const tagRowsQuery = db.prepare(
    `SELECT DISTINCT
       strftime('%Y-%m-%d', (n.created_at + ${tzOffsetMs}) / 1000, 'unixepoch') AS date_key,
       t.name AS tag_name
     FROM notes n
     JOIN note_tags nt ON nt.note_id = n.id
     JOIN tags t ON t.id = nt.tag_id
     ${whereClause}
     ORDER BY date_key DESC, t.id ASC`
  );

  const authorRowsQuery = db.prepare(
    `SELECT DISTINCT
       strftime('%Y-%m-%d', (n.created_at + ${tzOffsetMs}) / 1000, 'unixepoch') AS date_key,
       u.id AS author_id,
       u.display_name AS author_name,
       u.color AS author_color
     FROM notes n
     JOIN users u ON u.id = n.author_id
     ${whereClause}
     ORDER BY date_key DESC, u.created_at ASC`
  );

  return authorId
    ? [
        summaryQuery.bind(authorId),
        previewQuery.bind(authorId),
        tagRowsQuery.bind(authorId),
        authorRowsQuery.bind(authorId),
      ]
    : [summaryQuery, previewQuery, tagRowsQuery, authorRowsQuery];
}

export function assembleAllDates(summaryRes, previewRes, tagRes, authorRes) {
  const previewMap = new Map();
  const itemsMap = new Map();
  for (const row of previewRes?.results || []) {
    const snippet = toPreviewSnippet(row.content, 120);
    if (snippet) {
      const list = previewMap.get(row.date_key) || [];
      list.push(snippet);
      previewMap.set(row.date_key, list);
    }
    const items = itemsMap.get(row.date_key) || [];
    items.push({
      id: Number(row.id),
      snippet,
      createdAt: Number(row.created_at || 0),
      tag: row.tag_name || '',
      author: {
        id: row.author_id,
        name: row.author_name || '作者',
        color: normalizeAuthorColor(row.author_color),
      },
    });
    itemsMap.set(row.date_key, items);
  }

  const tagsMap = new Map();
  for (const row of tagRes?.results || []) {
    const list = tagsMap.get(row.date_key) || [];
    if (row.tag_name && !list.includes(row.tag_name)) {
      list.push(row.tag_name);
    }
    tagsMap.set(row.date_key, list);
  }

  const authorsMap = new Map();
  for (const row of authorRes?.results || []) {
    const list = authorsMap.get(row.date_key) || [];
    if (row.author_id && !list.some((a) => a.id === row.author_id)) {
      list.push({
        id: row.author_id,
        name: row.author_name || '作者',
        color: normalizeAuthorColor(row.author_color),
      });
    }
    authorsMap.set(row.date_key, list);
  }

  return (summaryRes?.results || []).map((row) => ({
    date: row.date_key,
    count: Number(row.note_count || 0),
    charCount: Number(row.char_count || 0),
    latestAt: Number(row.latest_at || 0),
    firstAt: Number(row.first_at || 0),
    tags: (tagsMap.get(row.date_key) || []).slice(0, 6),
    authors: authorsMap.get(row.date_key) || [],
    previews: previewMap.get(row.date_key) || [],
    items: itemsMap.get(row.date_key) || [],
  }));
}

/**
 * Fetches all dates summary, previews, tags, and authors in ONE D1 round-trip.
 */
export async function queryAllDates(db, orderParam = 'desc', { authorId = null, publicOnly = false } = {}) {
  const order = String(orderParam || 'desc').toLowerCase() === 'asc' ? 'asc' : 'desc';
  const [summaryRes, previewRes, tagRes, authorRes] = await db.batch(
    buildAllDatesStatements(db, order, authorId, publicOnly)
  );
  return {
    order,
    dates: assembleAllDates(summaryRes, previewRes, tagRes, authorRes),
  };
}

export async function queryDatePreviews(db, days, { authorId, publicOnly }) {
  const where = buildNoteWhereClause({
    authorId, publicOnly, extra: ['n.created_at >= ?', 'n.created_at < ?'],
  });
  const query = db.prepare(
    `SELECT substr(n.content, 1, 256) AS excerpt FROM notes n ${where}
     ORDER BY n.created_at DESC, n.id DESC LIMIT 1`
  );
  const results = await db.batch(days.map(({ startMs, endMs }) =>
    query.bind(startMs, endMs, ...(authorId ? [authorId] : []))
  ));
  const previews = {};
  for (const [i, result] of results.entries()) {
    const snippet = toPreviewSnippet(result.results[0]?.excerpt, 48);
    if (snippet) previews[days[i].date] = snippet;
  }
  return previews;
}

/**
 * Fetches a single date's notes (with quote-reply links).
 * Optionally includes a bounded footer with adjacent days and sixteen recent counts.
 */
export async function queryDateDetail(
  db,
  parsed,
  orderParam = 'asc',
  { includeFooter = false, authorId = null, publicOnly = false, viewerUserId = null } = {}
) {
  const order = String(orderParam || 'asc').toLowerCase() === 'desc' ? 'desc' : 'asc';
  const orderSql = order === 'desc' ? 'DESC' : 'ASC';

  const notesQuery = db.prepare(
    `SELECT
       n.id,
       n.reply_to_note_id,
       n.is_starred,
       n.starred_at,
       n.content,
       n.created_at,
       n.updated_at,
       n.author_id,
       u.display_name AS author_name,
       u.color AS author_color,
       CASE WHEN ${PUBLIC_NOTE_PREDICATE} THEN 1 ELSE 0 END AS is_public,
       ${NOTE_TAGS_SUBQUERY_SQL} AS tag_names
     FROM notes n
     LEFT JOIN users u ON u.id = n.author_id
     WHERE n.created_at >= ?1 AND n.created_at < ?2
     ${authorId ? 'AND n.author_id = ?3' : ''}
     ${publicOnly ? `AND ${PUBLIC_NOTE_PREDICATE}` : ''}
     ORDER BY n.created_at ${orderSql}, n.id ${orderSql}`
  );
  const notesStmt = authorId
    ? notesQuery.bind(parsed.startMs, parsed.endMs, authorId)
    : notesQuery.bind(parsed.startMs, parsed.endMs);

  let rows;
  let footer = null;
  if (includeFooter) {
    const offset = getLiveTzOffsetMs();
    const dateSql = `strftime('%Y-%m-%d', (n.created_at + ${offset}) / 1000, 'unixepoch')`;
    const visibility = publicOnly ? `AND ${PUBLIC_NOTE_PREDICATE}` : '';
    const byAuthor = authorId ? 'AND n.author_id = ?1' : '';
    const bound = authorId ? '?2' : '?1';
    const bindAuthor = authorId ? [authorId] : [];
    const adjacent = (comparison, direction, limit) => db.prepare(
      `SELECT ${dateSql} AS date FROM notes n WHERE n.created_at ${comparison} ${bound}
       ${byAuthor} ${visibility} ORDER BY n.created_at ${direction} LIMIT 1`
    ).bind(...bindAuthor, limit);
    // Walk the created_at index back one active day at a time. Counting the
    // sixteen bounded ranges avoids grouping every historical note for a footer.
    const dayStart = `1000 * CAST(strftime('%s', (n.created_at + ${offset}) / 1000.0,
      'unixepoch', 'start of day') AS INTEGER) - ${offset}`;
    const recent = db.prepare(
      `WITH RECURSIVE days(start_ms, depth) AS (
         SELECT (SELECT ${dayStart} FROM notes n WHERE 1 = 1 ${byAuthor} ${visibility}
                 ORDER BY n.created_at DESC LIMIT 1), 1
         UNION ALL
         SELECT (SELECT ${dayStart} FROM notes n WHERE n.created_at < days.start_ms
                 ${byAuthor} ${visibility} ORDER BY n.created_at DESC LIMIT 1), depth + 1
         FROM days WHERE start_ms IS NOT NULL AND depth < ${DATE_FOOTER_LIMIT}
       )
       SELECT strftime('%Y-%m-%d', (start_ms + ${offset}) / 1000, 'unixepoch') AS date,
              (SELECT COUNT(*) FROM notes n WHERE n.created_at >= days.start_ms
               AND n.created_at < days.start_ms + ${DAY_MS} ${byAuthor} ${visibility}) AS count
       FROM days WHERE start_ms IS NOT NULL ORDER BY depth`
    );
    const [day, prev, next, recentDays] = await db.batch([
      notesStmt, adjacent('<', 'DESC', parsed.startMs), adjacent('>=', 'ASC', parsed.endMs),
      authorId ? recent.bind(authorId) : recent,
    ]);
    rows = day.results;
    footer = {
      previous: prev.results[0]?.date || null,
      next: next.results[0]?.date || null,
      recent: recentDays.results.map(({ date, count }) => ({ date, count: Number(count) })),
    };
  } else {
    const res = await notesStmt.all();
    rows = res?.results || [];
  }

  const charCount = rows.reduce(
    (sum, r) => sum + String(r.content || '').replace(/\s+/g, '').length,
    0
  );

  const notes = rows.map((row) => ({
    id: row.id,
    replyToNoteId: row.reply_to_note_id ? Number(row.reply_to_note_id) : null,
    isStarred: Boolean(row.is_starred),
    starredAt: row.starred_at ? Number(row.starred_at) : null,
    isBookmarked: false,
    isPublic: Boolean(row.is_public),
    content: row.content,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
    author: {
      id: row.author_id,
      name: row.author_name || '作者',
      color: normalizeAuthorColor(row.author_color),
    },
    tags: parseGroupedTags(row.tag_names, []),
  }));

  await Promise.all([
    attachNoteQuoteLinks(db, notes, { authorId, publicOnly }),
    attachUserBookmarkFlags(db, notes, viewerUserId),
  ]);

  return {
    found: notes.length > 0,
    date: parsed.date,
    count: notes.length,
    charCount,
    order,
    notes,
    ...(includeFooter ? { footer } : {}),
  };
}

export function buildAllAuthorsStatements(db, authorId = null, publicOnly = false) {
  const conds = [];
  if (authorId) conds.push('n.author_id = ?1');
  if (publicOnly) conds.push(PUBLIC_NOTE_PREDICATE);
  const whereClause = conds.length ? `WHERE ${conds.join(' AND ')}` : '';

  const tzOffsetMs = getLiveTzOffsetMs();
  const authorsQuery = db.prepare(
    `SELECT
       u.id,
       u.display_name,
       u.color,
       COUNT(n.id) AS note_count,
       ${CHAR_COUNT_SQL} AS char_count,
       MAX(n.created_at) AS latest_at,
       MIN(n.created_at) AS first_at,
       COUNT(DISTINCT strftime('%Y-%m-%d', (n.created_at + ${tzOffsetMs}) / 1000, 'unixepoch')) AS active_days
     FROM users u
     JOIN notes n ON n.author_id = u.id
     ${whereClause}
     GROUP BY u.id, u.display_name, u.color
     HAVING note_count > 0
     ORDER BY latest_at DESC, u.created_at ASC`
  );

  const tagCountQuery = db.prepare(
    `SELECT
       n.author_id,
       COUNT(DISTINCT nt.tag_id) AS tag_count
     FROM notes n
     JOIN note_tags nt ON nt.note_id = n.id
     ${whereClause}
     GROUP BY n.author_id`
  );

  const topTagsQuery = db.prepare(
    `SELECT
       n.author_id,
       t.name AS tag_name,
       COUNT(n.id) AS tag_notes,
       MAX(n.created_at) AS latest_at
     FROM notes n
     JOIN note_tags nt ON nt.note_id = n.id
     JOIN tags t ON t.id = nt.tag_id
     ${whereClause}
     GROUP BY n.author_id, t.id, t.name
     ORDER BY n.author_id ASC, tag_notes DESC, latest_at DESC`
  );

  const previewQuery = db.prepare(
    `WITH ranked AS (
       SELECT
         n.author_id,
         n.id,
         n.content,
         n.created_at,
         (
           SELECT t.name
           FROM note_tags nt
           JOIN tags t ON t.id = nt.tag_id
           WHERE nt.note_id = n.id
           ORDER BY nt.tag_id ASC
           LIMIT 1
         ) AS tag_name,
         ROW_NUMBER() OVER (
           PARTITION BY n.author_id
           ORDER BY n.created_at DESC, n.id DESC
         ) AS rn
       FROM notes n
       ${whereClause}
     )
     SELECT author_id, id, content, created_at, tag_name
     FROM ranked
     WHERE rn <= 10
     ORDER BY author_id ASC, rn ASC`
  );

  const activitySinceMs = Date.now() - 370 * DAY_MS;
  const activityConds = [...conds, `n.created_at >= ${activitySinceMs}`];
  const activityWhereClause = `WHERE ${activityConds.join(' AND ')}`;

  const dailyActivityQuery = db.prepare(
    `SELECT
       n.author_id,
       strftime('%Y-%m-%d', (n.created_at + ${tzOffsetMs}) / 1000, 'unixepoch') AS date_key,
       COUNT(n.id) AS note_count,
       ${CHAR_COUNT_SQL} AS char_count
     FROM notes n
     ${activityWhereClause}
     GROUP BY n.author_id, date_key
     ORDER BY n.author_id ASC, date_key ASC`
  );

  return authorId
    ? [
        authorsQuery.bind(authorId),
        tagCountQuery.bind(authorId),
        topTagsQuery.bind(authorId),
        previewQuery.bind(authorId),
        dailyActivityQuery.bind(authorId),
      ]
    : [authorsQuery, tagCountQuery, topTagsQuery, previewQuery, dailyActivityQuery];
}

export function assembleAllAuthors(authorsRes, tagCountRes, topTagsRes, previewRes, dailyActivityRes = null) {
  const tagCountMap = new Map(
    (tagCountRes?.results || []).map((r) => [r.author_id, Number(r.tag_count || 0)])
  );
  const topTagsMap = new Map();
  for (const row of topTagsRes?.results || []) {
    const list = topTagsMap.get(row.author_id) || [];
    if (list.length < 5 && row.tag_name) {
      list.push({
        name: row.tag_name,
        count: Number(row.tag_notes || 0),
      });
    }
    topTagsMap.set(row.author_id, list);
  }
  const previewMap = new Map();
  const recentNotesMap = new Map();
  for (const row of previewRes?.results || []) {
    const snippet = toPreviewSnippet(row.content, 120);
    if (snippet) {
      const list = previewMap.get(row.author_id) || [];
      list.push(snippet);
      previewMap.set(row.author_id, list);
    }
    const notesList = recentNotesMap.get(row.author_id) || [];
    notesList.push({
      id: Number(row.id),
      snippet,
      createdAt: Number(row.created_at || 0),
      tag: row.tag_name || '',
    });
    recentNotesMap.set(row.author_id, notesList);
  }
  const dailyMap = new Map();
  for (const row of dailyActivityRes?.results || []) {
    const list = dailyMap.get(row.author_id) || [];
    if (row.date_key) {
      list.push({
        date: row.date_key,
        count: Number(row.note_count || 0),
        charCount: Number(row.char_count || 0),
      });
    }
    dailyMap.set(row.author_id, list);
  }

  return (authorsRes?.results || []).map((row) => ({
    id: row.id,
    name: row.display_name || '作者',
    color: normalizeAuthorColor(row.color),
    count: Number(row.note_count || 0),
    charCount: Number(row.char_count || 0),
    tagCount: tagCountMap.get(row.id) || 0,
    activeDays: Number(row.active_days || 0),
    latestAt: Number(row.latest_at || 0),
    firstAt: Number(row.first_at || 0),
    topTags: topTagsMap.get(row.id) || [],
    previews: previewMap.get(row.id) || [],
    recentNotes: recentNotesMap.get(row.id) || [],
    dailyActivity: dailyMap.get(row.id) || [],
  }));
}

/**
 * Fetches all public authors with stats, top tags, recent 10 notes, and daily activity in ONE D1 round-trip.
 */
export async function queryAllAuthors(db, { authorId = null, publicOnly = false } = {}) {
  const [authorsRes, tagCountRes, topTagsRes, previewRes, dailyActivityRes] = await db.batch(
    buildAllAuthorsStatements(db, authorId, publicOnly)
  );
  return assembleAllAuthors(authorsRes, tagCountRes, topTagsRes, previewRes, dailyActivityRes);
}

/**
 * Fetches an author's profile, notes (with quote-reply links), and tag distribution.
 * When `includeAllAuthors` is true, also fetches the full authors directory in the same batch.
 */
export async function queryAuthorDetail(
  db,
  authorKey,
  orderParam = 'desc',
  { includeAllAuthors = false, authorId = null, publicOnly = false, viewerUserId = null } = {}
) {
  const order = String(orderParam || 'desc').toLowerCase() === 'asc' ? 'asc' : 'desc';
  const orderSql = order === 'asc' ? 'ASC' : 'DESC';

  const userStmt = db
    .prepare(
      `SELECT id, display_name, color, created_at
       FROM users
       WHERE id = ?1 OR LOWER(display_name) = LOWER(?1)
       ORDER BY CASE WHEN id = ?1 THEN 0 ELSE 1 END, created_at ASC
       LIMIT 1`
    )
    .bind(authorKey);

  const notesStmt = db
    .prepare(
      `SELECT
         n.id,
         n.reply_to_note_id,
         n.is_starred,
         n.starred_at,
         n.content,
         n.created_at,
         n.updated_at,
         CASE WHEN ${PUBLIC_NOTE_PREDICATE} THEN 1 ELSE 0 END AS is_public,
         ${NOTE_TAGS_SUBQUERY_SQL} AS tag_names
       FROM notes n
       WHERE n.author_id = (
         SELECT id
         FROM users
         WHERE id = ?1 OR LOWER(display_name) = LOWER(?1)
         ORDER BY CASE WHEN id = ?1 THEN 0 ELSE 1 END, created_at ASC
         LIMIT 1
       )
       ${publicOnly ? `AND ${PUBLIC_NOTE_PREDICATE}` : ''}
       ORDER BY n.created_at ${orderSql}, n.id ${orderSql}`
    )
    .bind(authorKey);

  const stmts = includeAllAuthors
    ? [userStmt, notesStmt, ...buildAllAuthorsStatements(db, authorId, publicOnly)]
    : [userStmt, notesStmt];

  const batchResults = await db.batch(stmts);
  const userRow = batchResults[0]?.results?.[0] || null;
  const allAuthors = includeAllAuthors
    ? assembleAllAuthors(
        batchResults[2],
        batchResults[3],
        batchResults[4],
        batchResults[5],
        batchResults[6]
      )
    : null;

  if (!userRow || (authorId && userRow.id !== authorId)) {
    return {
      found: false,
      author: null,
      tags: [],
      order,
      notes: [],
      ...(includeAllAuthors ? { allAuthors } : {}),
    };
  }

  const rows = batchResults[1]?.results || [];
  const tagCounts = new Map();
  let charCount = 0;
  const authorObj = {
    id: userRow.id,
    name: userRow.display_name || '作者',
    color: normalizeAuthorColor(userRow.color),
  };

  const notes = rows.map((row) => {
    charCount += String(row.content || '').replace(/\s+/g, '').length;
    const noteTags = parseGroupedTags(row.tag_names, []);
    for (const t of noteTags) {
      tagCounts.set(t, (tagCounts.get(t) || 0) + 1);
    }
    return {
      id: row.id,
      replyToNoteId: row.reply_to_note_id ? Number(row.reply_to_note_id) : null,
      isStarred: Boolean(row.is_starred),
      starredAt: row.starred_at ? Number(row.starred_at) : null,
      isBookmarked: false,
      isPublic: Boolean(row.is_public),
      content: row.content,
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at),
      author: authorObj,
      tags: noteTags,
    };
  });

  await Promise.all([
    attachNoteQuoteLinks(db, notes, { authorId, publicOnly }),
    attachUserBookmarkFlags(db, notes, viewerUserId),
  ]);

  const tags = Array.from(tagCounts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh-CN'));

  return {
    found: true,
    author: {
      ...authorObj,
      count: notes.length,
      charCount,
      tagCount: tags.length,
    },
    tags,
    order,
    notes,
    ...(includeAllAuthors ? { allAuthors } : {}),
  };
}

/**
 * Fetches publicly starred notes (respecting author isolation & public tag visibility),
 * sorted by note creation time (`created_at`).
 */
export async function queryStarredNotes(
  db,
  orderParam = 'desc',
  { authorId = null, publicOnly = false, viewerUserId = null } = {}
) {
  const order = String(orderParam || 'desc').toLowerCase() === 'asc' ? 'asc' : 'desc';
  const orderSql = order === 'asc' ? 'ASC' : 'DESC';
  const whereClause = buildNoteWhereClause({
    authorId,
    publicOnly,
    extra: ['n.is_starred = 1'],
  });

  const query = db.prepare(
    `SELECT
       n.id,
       n.reply_to_note_id,
       n.is_starred,
       n.starred_at,
       n.content,
       n.created_at,
       n.updated_at,
       n.author_id,
       u.display_name AS author_name,
       u.color AS author_color,
       CASE WHEN ${PUBLIC_NOTE_PREDICATE} THEN 1 ELSE 0 END AS is_public,
       ${NOTE_TAGS_SUBQUERY_SQL} AS tag_names
     FROM notes n
     LEFT JOIN users u ON u.id = n.author_id
     ${whereClause}
     ORDER BY n.created_at ${orderSql}, n.id ${orderSql}`
  );
  const res = authorId ? await query.bind(authorId).all() : await query.all();
  const rows = res?.results || [];

  const tagCounts = new Map();
  let charCount = 0;
  const notes = rows.map((row) => {
    charCount += String(row.content || '').replace(/\s+/g, '').length;
    const noteTags = parseGroupedTags(row.tag_names, []);
    for (const t of noteTags) {
      tagCounts.set(t, (tagCounts.get(t) || 0) + 1);
    }
    return {
      id: row.id,
      replyToNoteId: row.reply_to_note_id ? Number(row.reply_to_note_id) : null,
      isStarred: true,
      starredAt: row.starred_at ? Number(row.starred_at) : null,
      isBookmarked: false,
      isPublic: Boolean(row.is_public),
      content: row.content,
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at),
      author: {
        id: row.author_id,
        name: row.author_name || '作者',
        color: normalizeAuthorColor(row.author_color),
      },
      tags: noteTags,
    };
  });

  await Promise.all([
    attachNoteQuoteLinks(db, notes, { authorId, publicOnly }),
    attachUserBookmarkFlags(db, notes, viewerUserId),
  ]);

  const tags = Array.from(tagCounts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh-CN'));

  return {
    order,
    count: notes.length,
    charCount,
    tags,
    notes,
  };
}

/**
 * Fetches private bookmarked notes for the signed-in user,
 * sorted by note creation time (`created_at`).
 */
export async function queryBookmarkedNotes(db, userId, orderParam = 'desc') {
  const order = String(orderParam || 'desc').toLowerCase() === 'asc' ? 'asc' : 'desc';
  const orderSql = order === 'asc' ? 'ASC' : 'DESC';

  if (!userId) {
    return { order, count: 0, charCount: 0, tags: [], notes: [] };
  }

  const res = await db
    .prepare(
      `SELECT
         n.id,
         n.reply_to_note_id,
         n.is_starred,
         n.starred_at,
         n.content,
         n.created_at,
         n.updated_at,
         n.author_id,
         ub.created_at AS bookmarked_at,
         u.display_name AS author_name,
         u.color AS author_color,
         CASE WHEN ${PUBLIC_NOTE_PREDICATE} THEN 1 ELSE 0 END AS is_public,
         ${NOTE_TAGS_SUBQUERY_SQL} AS tag_names
       FROM user_bookmarks ub
       JOIN notes n ON n.id = ub.note_id
       LEFT JOIN users u ON u.id = n.author_id
       WHERE ub.user_id = ?1
       ORDER BY n.created_at ${orderSql}, n.id ${orderSql}`
    )
    .bind(userId)
    .all();

  const rows = res?.results || [];
  const tagCounts = new Map();
  let charCount = 0;

  const notes = rows.map((row) => {
    charCount += String(row.content || '').replace(/\s+/g, '').length;
    const noteTags = parseGroupedTags(row.tag_names, []);
    for (const t of noteTags) {
      tagCounts.set(t, (tagCounts.get(t) || 0) + 1);
    }
    return {
      id: row.id,
      replyToNoteId: row.reply_to_note_id ? Number(row.reply_to_note_id) : null,
      isStarred: Boolean(row.is_starred),
      starredAt: row.starred_at ? Number(row.starred_at) : null,
      isBookmarked: true,
      bookmarkedAt: row.bookmarked_at ? Number(row.bookmarked_at) : null,
      isPublic: Boolean(row.is_public),
      content: row.content,
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at),
      author: {
        id: row.author_id,
        name: row.author_name || '作者',
        color: normalizeAuthorColor(row.author_color),
      },
      tags: noteTags,
    };
  });

  await attachNoteQuoteLinks(db, notes, { authorId: null, publicOnly: false });

  const tags = Array.from(tagCounts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh-CN'));

  return {
    order,
    count: notes.length,
    charCount,
    tags,
    notes,
  };
}

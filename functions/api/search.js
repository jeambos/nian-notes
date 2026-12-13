import { jsonResponse, logServerError, resolveViewerScope } from '../_lib/auth.js';
import { normalizeAuthorColor } from '../_lib/colors.js';
import { stripMarkdownToPlain } from '../_lib/share-meta.js';
import { PUBLIC_NOTE_PREDICATE } from '../_lib/queries.js';

function escapeLikePattern(str) {
  return String(str || '').replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function buildMatchSnippet(rawContent, query, maxLen = 84) {
  const plain = stripMarkdownToPlain(rawContent);
  if (!plain) return '';
  const chars = Array.from(plain);
  if (chars.length <= maxLen) return plain;

  const lowerPlain = plain.toLowerCase();
  const lowerQuery = query.toLowerCase();
  const hitIndex = lowerPlain.indexOf(lowerQuery);
  if (hitIndex === -1) {
    return `${chars.slice(0, maxLen).join('')}…`;
  }

  // Convert UTF-16 hitIndex into Unicode code-point index safely
  const prefixChars = Array.from(plain.slice(0, hitIndex)).length;
  const start = Math.max(0, prefixChars - 24);
  const end = Math.min(chars.length, start + maxLen);
  const body = chars.slice(start, end).join('');
  return `${start > 0 ? '…' : ''}${body}${end < chars.length ? '…' : ''}`;
}

export async function onRequestGet(context) {
  const { request, env } = context;
  if (!env.DB) {
    return jsonResponse({ error: '尚未绑定 D1 数据库 (DB)' }, 500);
  }

  const url = new URL(request.url);
  const q = String(url.searchParams.get('q') || '').trim().slice(0, 60);
  if (!q) {
    return jsonResponse({ query: '', tags: [], notes: [] });
  }

  const likePattern = `%${escapeLikePattern(q)}%`;

  try {
    const scope = await resolveViewerScope(request, env);
    const { authorId, publicOnly } = scope;
    const publicNoteFilter = publicOnly ? `AND ${PUBLIC_NOTE_PREDICATE}` : '';

    const tagQuery = env.DB.prepare(
      `SELECT
         t.id,
         t.name,
         COUNT(nt.note_id) AS note_count,
         MAX(n.created_at) AS latest_at
       FROM tags t
       JOIN note_tags nt ON nt.tag_id = t.id
       JOIN notes n ON n.id = nt.note_id
       WHERE LOWER(t.name) LIKE LOWER(?1) ESCAPE '\\'
       ${publicOnly ? 'AND t.is_public = 1' : ''}
       ${publicNoteFilter}
       ${authorId ? 'AND n.author_id = ?2' : ''}
       GROUP BY t.id, t.name
       HAVING note_count > 0
       ORDER BY latest_at DESC, t.id ASC
       LIMIT 20`
    );

    const noteQuery = env.DB.prepare(
      `SELECT
         n.id,
         n.content,
         n.created_at,
         n.author_id,
         u.display_name AS author_name,
         u.color AS author_color,
         (
           SELECT t.name
           FROM note_tags nt
           JOIN tags t ON t.id = nt.tag_id
           WHERE nt.note_id = n.id
           ORDER BY t.id ASC
           LIMIT 1
         ) AS tag_name
       FROM notes n
       LEFT JOIN users u ON u.id = n.author_id
       WHERE LOWER(n.content) LIKE LOWER(?1) ESCAPE '\\'
       ${publicNoteFilter}
       ${authorId ? 'AND n.author_id = ?2' : ''}
       ORDER BY n.created_at DESC, n.id DESC
       LIMIT 40`
    );

    const [tagRes, noteRes] = await env.DB.batch([
      authorId ? tagQuery.bind(likePattern, authorId) : tagQuery.bind(likePattern),
      authorId ? noteQuery.bind(likePattern, authorId) : noteQuery.bind(likePattern),
    ]);
    const tagRows = tagRes?.results || [];
    const noteRows = noteRes?.results || [];

    return jsonResponse({
      query: q,
      tags: (tagRows || []).map((row) => ({
        id: row.id,
        name: row.name,
        count: Number(row.note_count || 0),
        latestAt: Number(row.latest_at || 0),
      })),
      notes: (noteRows || [])
        .filter((row) => Boolean(row.tag_name))
        .map((row) => ({
          id: row.id,
          tag: row.tag_name,
          snippet: buildMatchSnippet(row.content, q),
          createdAt: Number(row.created_at),
          author: {
            id: row.author_id,
            name: row.author_name || '作者',
            color: normalizeAuthorColor(row.author_color),
          },
        })),
    });
  } catch (err) {
    logServerError('api/search:GET', err);
    return jsonResponse({ error: '搜索失败' }, 500);
  }
}

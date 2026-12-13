import { authenticateRequest, jsonResponse } from '../_lib/auth.js';
import { normalizeAuthorColor } from '../_lib/colors.js';
import { getTagsForNoteIds } from '../_lib/db.js';
import { getTimezoneOffsetMinutes } from '../_lib/site-config.js';
import { getRuntimeSiteSettings } from '../_lib/site-settings.js';

export async function onRequestGet(context) {
  const { request, env } = context;
  if (!env.DB) {
    return jsonResponse({ error: '尚未绑定 D1 数据库 (DB)' }, 500);
  }

  const auth = await authenticateRequest(request, env);
  if (!auth) {
    return jsonResponse({ error: '未登录或登录已过期' }, 401);
  }

  const siteSnap = await getRuntimeSiteSettings(env);
  const url = new URL(request.url);
  const format = (url.searchParams.get('format') || 'json').toLowerCase();
  // JS getTimezoneOffset() minutes (e.g. -480 for UTC+8); default to runtime site timezone
  const defaultTzOffset = -getTimezoneOffsetMinutes(siteSnap.config);
  const rawTz = Number.parseInt(url.searchParams.get('tzOffset') ?? String(defaultTzOffset), 10);
  const tzOffsetMin =
    Number.isFinite(rawTz) && rawTz >= -840 && rawTz <= 840 ? rawTz : defaultTzOffset;

  const formatLocalDateTime = (ms) => {
    const shifted = new Date(Number(ms) - tzOffsetMin * 60_000);
    if (Number.isNaN(shifted.getTime())) return '';
    return shifted.toISOString().replace('T', ' ').slice(0, 16);
  };

  const formatLocalDateStamp = (ms) => {
    const shifted = new Date(Number(ms) - tzOffsetMin * 60_000);
    if (Number.isNaN(shifted.getTime())) return new Date().toISOString().slice(0, 10);
    return shifted.toISOString().slice(0, 10);
  };

  const isAdmin = auth.user.role === 'admin';
  const query = isAdmin
    ? env.DB.prepare(
        `SELECT
           n.id,
           n.content,
           n.reply_to_note_id,
           n.created_at,
           n.updated_at,
           n.is_starred,
           n.starred_at,
           n.author_id,
           u.display_name AS author_name,
           u.color AS author_color
         FROM notes n
         LEFT JOIN users u ON u.id = n.author_id
         ORDER BY n.created_at ASC, n.id ASC`
      )
    : env.DB.prepare(
        `SELECT
           n.id,
           n.content,
           n.reply_to_note_id,
           n.created_at,
           n.updated_at,
           n.is_starred,
           n.starred_at,
           n.author_id,
           u.display_name AS author_name,
           u.color AS author_color
         FROM notes n
         LEFT JOIN users u ON u.id = n.author_id
         WHERE n.author_id = ?1
         ORDER BY n.created_at ASC, n.id ASC`
      ).bind(auth.user.id);

  const [{ results }, bookmarkRes] = await Promise.all([
    query.all(),
    env.DB.prepare(
      'SELECT note_id FROM user_bookmarks WHERE user_id = ?1 ORDER BY created_at ASC'
    )
      .bind(auth.user.id)
      .all()
      .catch(() => ({ results: [] })),
  ]);

  const bookmarkedNoteIds = (bookmarkRes?.results || []).map((r) => Number(r.note_id)).filter(Boolean);
  const bookmarkedSet = new Set(bookmarkedNoteIds);

  const rows = results || [];
  const tagMap = await getTagsForNoteIds(
    env.DB,
    rows.map((r) => r.id),
    { withMetadata: true }
  );

  const items = rows.map((row) => ({
    id: row.id,
    content: row.content,
    replyToNoteId: row.reply_to_note_id ?? null,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
    isStarred: Boolean(row.is_starred),
    starredAt: row.starred_at ? Number(row.starred_at) : null,
    isBookmarked: bookmarkedSet.has(Number(row.id)),
    author: {
      id: row.author_id,
      name: row.author_name || '作者',
      color: normalizeAuthorColor(row.author_color),
    },
    tags: (tagMap.get(row.id) || []).map(tag => tag.name),
    tagDetails: tagMap.get(row.id) || [],
  }));

  const dateStamp = formatLocalDateStamp(Date.now());

  if (format === 'md' || format === 'markdown') {
    const byTag = new Map();
    for (const item of items) {
      const effectiveTags = item.tags.length ? item.tags : ['未分类'];
      for (const tag of effectiveTags) {
        const list = byTag.get(tag) || [];
        list.push(item);
        byTag.set(tag, list);
      }
    }

    const sections = [];
    for (const [tag, notes] of byTag.entries()) {
      const blocks = notes.map((n) => {
        const time = formatLocalDateTime(n.createdAt);
        const starMark = n.isStarred ? ' ★' : '';
        return `${n.content}\n\n— ${n.author.name} · ${time}${starMark}`;
      });
      sections.push(`# ${tag}\n\n${blocks.join('\n\n---\n\n')}`);
    }

    return new Response(sections.join('\n\n\n'), {
      status: 200,
      headers: {
        'Content-Type': 'text/markdown; charset=utf-8',
        'Content-Disposition': `attachment; filename="nian-backup-${dateStamp}.md"`,
        'Cache-Control': 'no-store',
      },
    });
  }

  const sourceRow = await env.DB.prepare("SELECT value FROM app_config WHERE key='backup_source_id'").first();
  let sourceId = sourceRow?.value;
  if (!sourceId) {
    await env.DB.prepare("INSERT OR IGNORE INTO app_config (key,value) VALUES ('backup_source_id',?1)").bind(crypto.randomUUID()).run();
    sourceId = (await env.DB.prepare("SELECT value FROM app_config WHERE key='backup_source_id'").first()).value;
  }
  return new Response(
    JSON.stringify(
      {
        exportedAt: Date.now(),
        sourceId,
        formatVersion: 2,
        count: items.length,
        bookmarkedNoteIds,
        notes: items,
      },
      null,
      2
    ),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="nian-backup-${dateStamp}.json"`,
        'Cache-Control': 'no-store',
      },
    }
  );
}

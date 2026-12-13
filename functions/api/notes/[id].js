import {
  authenticateRequest,
  jsonResponse,
  logServerError,
  resolveViewerScope,
  syncUserToDb,
} from '../../_lib/auth.js';
import { normalizeAuthorColor } from '../../_lib/colors.js';
import { saveNoteWithTag, normalizeNoteContent, normalizeTags } from '../../_lib/db.js';
import { toFirstLineSnippet } from '../../_lib/queries.js';

function parseId(raw) {
  const id = Number.parseInt(String(raw || ''), 10);
  return Number.isFinite(id) && id > 0 ? id : null;
}

export async function onRequestGet(context) {
  const { request, env, params } = context;
  if (!env.DB) {
    return jsonResponse({ error: '尚未绑定 D1 数据库 (DB)' }, 500);
  }

  const noteId = parseId(params.id);
  if (!noteId) {
    return jsonResponse({ error: '无效的记录 ID' }, 400);
  }

  try {
    const scope = await resolveViewerScope(request, env);
    const row = await env.DB.prepare(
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
           ORDER BY nt.tag_id ASC
           LIMIT 1
         ) AS tag_name,
         (
           SELECT MIN(t.is_public)
           FROM note_tags nt
           JOIN tags t ON t.id = nt.tag_id
           WHERE nt.note_id = n.id
         ) AS min_public
       FROM notes n
       LEFT JOIN users u ON u.id = n.author_id
       WHERE n.id = ?1`
    )
      .bind(noteId)
      .first();

    if (!row) {
      return jsonResponse({ error: '记录不存在' }, 404);
    }
    if (scope.publicOnly && row.min_public !== 1) {
      return jsonResponse({ error: '记录不存在' }, 404);
    }
    if (scope.authorId && row.author_id !== scope.authorId) {
      return jsonResponse({ error: '记录不存在' }, 404);
    }

    return jsonResponse({
      note: {
        id: Number(row.id),
        tag: row.tag_name || '',
        snippet: toFirstLineSnippet(row.content, 54),
        createdAt: Number(row.created_at || 0),
        author: {
          id: row.author_id,
          name: row.author_name || '作者',
          color: normalizeAuthorColor(row.author_color),
        },
      },
    });
  } catch (err) {
    logServerError('api/notes/[id]:GET', err);
    return jsonResponse({ error: '读取记录失败' }, 500);
  }
}

export async function onRequestPut(context) {
  const { request, env, params } = context;
  if (!env.DB) {
    return jsonResponse({ error: '尚未绑定 D1 数据库 (DB)' }, 500);
  }

  const auth = await authenticateRequest(request, env);
  if (!auth) {
    return jsonResponse({ error: '未登录或登录已过期' }, 401);
  }

  const noteId = parseId(params.id);
  if (!noteId) {
    return jsonResponse({ error: '无效的记录 ID' }, 400);
  }

  const existing = await env.DB.prepare('SELECT id, author_id, created_at, updated_at, content FROM notes WHERE id = ?1')
    .bind(noteId)
    .first();

  if (!existing) {
    return jsonResponse({ error: '记录不存在' }, 404);
  }

  if (existing.author_id !== auth.user.id && auth.user.role !== 'admin') {
    return jsonResponse({ error: '无权修改其他作者的记录' }, 403);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: '请求格式无效' }, 400);
  }

  if (body && Object.hasOwn(body, 'paragraph')) {
    const { index, original, updatedAt, text } = body.paragraph || {};
    if (!Number.isInteger(index) || index < 0 || typeof original !== 'string' ||
        !Number.isSafeInteger(updatedAt) || typeof text !== 'string') {
      return jsonResponse({ error: '段落参数无效' }, 400);
    }
    const parts = normalizeNoteContent(existing.content).split('\n\n');
    const conflict = () => jsonResponse({ error: '笔记已更新。请复制本段修改，刷新后再编辑。' }, 409);
    if (updatedAt !== Number(existing.updated_at) || parts.length < 2 || parts[index] !== original) return conflict();
    const replacement = normalizeNoteContent(text);
    if (!replacement) return jsonResponse({ error: '本段内容不能为空' }, 400);
    parts[index] = replacement;
    const content = parts.join('\n\n');
    if (content.length > 20000) return jsonResponse({ error: '整条笔记最多 20000 字' }, 400);
    const now = Math.max(Date.now(), updatedAt + 1);
    const saved = await env.DB.prepare(
      'UPDATE notes SET content = ?, updated_at = ? WHERE id = ? AND author_id = ? AND updated_at = ? AND content = ?'
    ).bind(content, now, noteId, existing.author_id, updatedAt, existing.content).run();
    if (!saved.meta.changes) return conflict();
    return jsonResponse({ note: { id: noteId, content, updatedAt: now } });
  }

  const content = normalizeNoteContent(typeof body?.content === 'string' ? body.content : '');
  const tags = normalizeTags(body?.tags);

  if (!content) {
    return jsonResponse({ error: '内容不能为空' }, 400);
  }
  if (content.length > 20000) {
    return jsonResponse({ error: '单条内容过长（上限 20000 字）' }, 400);
  }
  if (tags.length !== 1) {
    return jsonResponse({ error: '请为这条笔记保留一个标签' }, 400);
  }

  const now = Date.now();

  try {
    await syncUserToDb(env.DB, auth.user);
    const saved = await saveNoteWithTag(env.DB, {
      noteId, authorId: existing.author_id, creatorId: auth.user.id, content, tag: tags[0], now,
    });

    return jsonResponse({
      note: {
        id: noteId,
        content,
        createdAt: Number(existing.created_at),
        updatedAt: now,
        tags: [saved.tag],
      },
    });
  } catch (err) {
    logServerError('api/notes/[id]:PUT', err);
    return jsonResponse({ error: '更新失败' }, 500);
  }
}

export async function onRequestDelete(context) {
  const { request, env, params } = context;
  if (!env.DB) {
    return jsonResponse({ error: '尚未绑定 D1 数据库 (DB)' }, 500);
  }

  const auth = await authenticateRequest(request, env);
  if (!auth) {
    return jsonResponse({ error: '未登录或登录已过期' }, 401);
  }

  const noteId = parseId(params.id);
  if (!noteId) {
    return jsonResponse({ error: '无效的记录 ID' }, 400);
  }

  const existing = await env.DB.prepare('SELECT id, author_id FROM notes WHERE id = ?1')
    .bind(noteId)
    .first();

  if (!existing) {
    return jsonResponse({ error: '记录不存在' }, 404);
  }

  if (existing.author_id !== auth.user.id && auth.user.role !== 'admin') {
    return jsonResponse({ error: '无权删除其他作者的记录' }, 403);
  }

  try {
    await env.DB.batch([
      env.DB.prepare('UPDATE notes SET reply_to_note_id = NULL WHERE reply_to_note_id = ?1').bind(
        noteId
      ),
      env.DB.prepare('DELETE FROM user_bookmarks WHERE note_id = ?1').bind(noteId),
      env.DB.prepare('DELETE FROM note_tags WHERE note_id = ?1').bind(noteId),
      env.DB.prepare('DELETE FROM notes WHERE id = ?1').bind(noteId),
      env.DB.prepare('DELETE FROM tags WHERE id NOT IN (SELECT DISTINCT tag_id FROM note_tags)'),
    ]);

    return jsonResponse({ ok: true, id: noteId });
  } catch (err) {
    logServerError('api/notes/[id]:DELETE', err);
    return jsonResponse({ error: '删除失败' }, 500);
  }
}

import { authenticateRequest, jsonResponse, logServerError } from '../../../_lib/auth.js';

function parseId(raw) {
  const id = Number.parseInt(String(raw || ''), 10);
  return Number.isFinite(id) && id > 0 ? id : null;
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

  let body = {};
  try {
    const raw = await request.text();
    if (raw && raw.trim()) body = JSON.parse(raw);
  } catch {
    return jsonResponse({ error: '请求格式无效' }, 400);
  }

  try {
    const existing = await env.DB.prepare(
      'SELECT id, author_id, is_starred, starred_at FROM notes WHERE id = ?1'
    )
      .bind(noteId)
      .first();

    if (!existing) {
      return jsonResponse({ error: '记录不存在' }, 404);
    }

    if (existing.author_id !== auth.user.id && auth.user.role !== 'admin') {
      return jsonResponse({ error: '只有作者本人或管理员可以点亮星标' }, 403);
    }

    const nextStarred =
      typeof body?.starred === 'boolean' ? body.starred : !Boolean(existing.is_starred);
    const nextStarredAt = nextStarred ? Date.now() : null;

    await env.DB.prepare('UPDATE notes SET is_starred = ?1, starred_at = ?2 WHERE id = ?3')
      .bind(nextStarred ? 1 : 0, nextStarredAt, noteId)
      .run();

    return jsonResponse({
      ok: true,
      id: noteId,
      isStarred: nextStarred,
      starredAt: nextStarredAt,
    });
  } catch (err) {
    logServerError('api/notes/[id]/star:PUT', err);
    return jsonResponse({ error: '更新星标状态失败' }, 500);
  }
}

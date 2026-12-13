import {
  authenticateRequest,
  jsonResponse,
  logServerError,
  syncUserToDb,
} from '../../../_lib/auth.js';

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
    const existing = await env.DB.prepare('SELECT id FROM notes WHERE id = ?1')
      .bind(noteId)
      .first();

    if (!existing) {
      return jsonResponse({ error: '记录不存在' }, 404);
    }

    const currentRow = await env.DB.prepare(
      'SELECT note_id FROM user_bookmarks WHERE user_id = ?1 AND note_id = ?2'
    )
      .bind(auth.user.id, noteId)
      .first();

    const nextBookmarked =
      typeof body?.bookmarked === 'boolean' ? body.bookmarked : !Boolean(currentRow);

    if (nextBookmarked) {
      await syncUserToDb(env.DB, auth.user);
      const now = Date.now();
      await env.DB.prepare(
        `INSERT INTO user_bookmarks (user_id, note_id, created_at)
         VALUES (?1, ?2, ?3)
         ON CONFLICT(user_id, note_id) DO UPDATE SET created_at = excluded.created_at`
      )
        .bind(auth.user.id, noteId, now)
        .run();
    } else {
      await env.DB.prepare('DELETE FROM user_bookmarks WHERE user_id = ?1 AND note_id = ?2')
        .bind(auth.user.id, noteId)
        .run();
    }

    return jsonResponse({
      ok: true,
      id: noteId,
      isBookmarked: nextBookmarked,
    });
  } catch (err) {
    logServerError('api/notes/[id]/bookmark:PUT', err);
    return jsonResponse({ error: '更新私藏状态失败' }, 500);
  }
}

import { getRuntimeSiteSettings } from '../../_lib/site-settings.js';
import {
  authenticateRequest,
  getUserIsolationEnabled,
  jsonResponse,
  logServerError,
  syncUserToDb,
} from '../../_lib/auth.js';
import { saveNoteWithTag, normalizeNoteContent, normalizeTags } from '../../_lib/db.js';

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!env.DB) {
    return jsonResponse({ error: '尚未绑定 D1 数据库 (DB)' }, 500);
  }

  const auth = await authenticateRequest(request, env);
  if (!auth) {
    return jsonResponse({ error: '未登录或登录已过期' }, 401);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: '请求格式无效' }, 400);
  }

  const content = normalizeNoteContent(typeof body?.content === 'string' ? body.content : '');
  const tags = normalizeTags(body?.tags);

  if (!content) {
    return jsonResponse({ error: '写点什么再发布吧' }, 400);
  }
  if (content.length > 20000) {
    return jsonResponse({ error: '单条内容过长（上限 20000 字）' }, 400);
  }
  if (tags.length !== 1) {
    return jsonResponse({ error: '请为这条笔记选择一个标签' }, 400);
  }

  const rawReplyId = Number.parseInt(String(body?.replyToNoteId || ''), 10);
  const replyToNoteId = Number.isFinite(rawReplyId) && rawReplyId > 0 ? rawReplyId : null;

  const now = Date.now();

  try {
    await syncUserToDb(env.DB, auth.user);

    let validReplyId = null;
    if (replyToNoteId) {
      const isolationOn = await getUserIsolationEnabled(env.DB, auth.user.id);
      const targetRow = isolationOn
        ? await env.DB.prepare('SELECT id FROM notes WHERE id = ?1 AND author_id = ?2')
            .bind(replyToNoteId, auth.user.id)
            .first()
        : await env.DB.prepare('SELECT id FROM notes WHERE id = ?1')
            .bind(replyToNoteId)
            .first();
      if (targetRow?.id) validReplyId = Number(targetRow.id);
    }

    const settings = await getRuntimeSiteSettings(env);
    const saved = await saveNoteWithTag(env.DB, {
      authorId: auth.user.id, creatorId: auth.user.id, content, tag: tags[0], now,
      replyToNoteId: validReplyId, defaultIsPublic: settings.config.privacy.defaultTagPublic,
    });

    return jsonResponse(
      {
        note: {
          id: saved.id,
          content,
          createdAt: now,
          updatedAt: now,
          author: {
            id: auth.user.id,
            name: auth.user.displayName,
            color: auth.user.color,
          },
          tags: [saved.tag],
        },
      },
      201
    );
  } catch (err) {
    logServerError('api/notes:POST', err);
    return jsonResponse({ error: '保存失败' }, 500);
  }
}

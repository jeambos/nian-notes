import { authenticateRequest, jsonResponse, logServerError } from '../../_lib/auth.js';
import { queryBookmarkedNotes } from '../../_lib/queries.js';

export async function onRequestGet(context) {
  const { request, env } = context;
  if (!env.DB) {
    return jsonResponse({ error: '尚未绑定 D1 数据库 (DB)' }, 500);
  }

  const auth = await authenticateRequest(request, env);
  if (!auth) {
    return jsonResponse({ error: '未登录或登录已过期' }, 401);
  }

  const url = new URL(request.url);
  const orderParam = (url.searchParams.get('order') || 'desc').toLowerCase();

  try {
    const data = await queryBookmarkedNotes(env.DB, auth.user.id, orderParam);
    return jsonResponse({
      order: data.order,
      count: data.count,
      charCount: data.charCount,
      tags: data.tags,
      notes: data.notes,
    });
  } catch (err) {
    logServerError('api/bookmarks:GET', err);
    return jsonResponse({ error: '读取私藏列表失败' }, 500);
  }
}

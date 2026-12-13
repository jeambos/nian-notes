import { jsonResponse, logServerError, resolveViewerScope } from '../../_lib/auth.js';
import { queryStarredNotes } from '../../_lib/queries.js';

export async function onRequestGet(context) {
  const { request, env } = context;
  if (!env.DB) {
    return jsonResponse({ error: '尚未绑定 D1 数据库 (DB)' }, 500);
  }

  const url = new URL(request.url);
  const orderParam = (url.searchParams.get('order') || 'desc').toLowerCase();

  try {
    const scope = await resolveViewerScope(request, env);
    const data = await queryStarredNotes(env.DB, orderParam, {
      authorId: scope.authorId,
      publicOnly: scope.publicOnly,
      viewerUserId: scope.user?.id || null,
    });
    return jsonResponse({
      order: data.order,
      count: data.count,
      charCount: data.charCount,
      tags: data.tags,
      notes: data.notes,
      isolated: Boolean(scope.authorId),
    });
  } catch (err) {
    logServerError('api/stars:GET', err);
    return jsonResponse({ error: '读取星标列表失败' }, 500);
  }
}

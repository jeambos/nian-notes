import { jsonResponse, logServerError, resolveViewerScope } from '../../_lib/auth.js';
import { queryAuthorDetail } from '../../_lib/queries.js';

function decodeAuthorParam(raw) {
  try {
    return decodeURIComponent(raw || '').trim();
  } catch {
    return String(raw || '').trim();
  }
}

export async function onRequestGet(context) {
  const { request, env, params } = context;
  if (!env.DB) {
    return jsonResponse({ error: '尚未绑定 D1 数据库 (DB)' }, 500);
  }

  const authorKey = decodeAuthorParam(params.author);
  if (!authorKey) {
    return jsonResponse({ error: '缺少作者标识' }, 400);
  }

  const url = new URL(request.url);
  const orderParam = (url.searchParams.get('order') || 'desc').toLowerCase();

  try {
    const scope = await resolveViewerScope(request, env);
    const detail = await queryAuthorDetail(env.DB, authorKey, orderParam, {
      authorId: scope.authorId,
      publicOnly: scope.publicOnly,
      viewerUserId: scope.user?.id || null,
    });
    if (!detail.found) {
      return jsonResponse({ error: '未找到该作者', notes: [] }, 404);
    }

    return jsonResponse({
      author: detail.author,
      tags: detail.tags,
      order: detail.order,
      notes: detail.notes,
      isolated: Boolean(scope.authorId),
    });
  } catch (err) {
    logServerError('api/authors/[author]:GET', err);
    return jsonResponse({ error: '读取作者内容失败' }, 500);
  }
}

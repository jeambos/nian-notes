import { jsonResponse, logServerError, resolveViewerScope } from '../../_lib/auth.js';
import { queryAllTags } from '../../_lib/queries.js';

export async function onRequestGet(context) {
  const { request, env } = context;
  if (!env.DB) {
    return jsonResponse({ error: '尚未绑定 D1 数据库 (DB)' }, 500);
  }

  try {
    const scope = await resolveViewerScope(request, env);
    const tags = await queryAllTags(env.DB, {
      authorId: scope.authorId,
      publicOnly: scope.publicOnly,
    });
    return jsonResponse({ tags, isolated: Boolean(scope.authorId) });
  } catch (err) {
    logServerError('api/tags:GET', err);
    return jsonResponse({ error: '读取标签列表失败' }, 500);
  }
}

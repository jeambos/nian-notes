import { jsonResponse, logServerError, resolveViewerScope } from '../../_lib/auth.js';
import { queryAllAuthors } from '../../_lib/queries.js';

export async function onRequestGet(context) {
  const { request, env } = context;
  if (!env.DB) {
    return jsonResponse({ error: '尚未绑定 D1 数据库 (DB)' }, 500);
  }

  try {
    const scope = await resolveViewerScope(request, env);
    const authors = await queryAllAuthors(env.DB, {
      authorId: scope.authorId,
      publicOnly: scope.publicOnly,
    });
    return jsonResponse({ authors, isolated: Boolean(scope.authorId) });
  } catch (err) {
    logServerError('api/authors:GET', err);
    return jsonResponse({ error: '读取作者列表失败' }, 500);
  }
}

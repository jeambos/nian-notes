import { jsonResponse, logServerError, resolveViewerScope } from '../../_lib/auth.js';
import { DATE_FOOTER_LIMIT, parseDateKey, queryAllDates, queryDatePreviews } from '../../_lib/queries.js';

export async function onRequestGet(context) {
  const { request, env } = context;
  if (!env.DB) {
    return jsonResponse({ error: '尚未绑定 D1 数据库 (DB)' }, 500);
  }

  const url = new URL(request.url);
  const orderParam = (url.searchParams.get('order') || 'desc').toLowerCase();

  try {
    const scope = await resolveViewerScope(request, env);
    if (url.searchParams.has('previewDates')) {
      const keys = url.searchParams.get('previewDates').split(',');
      if (keys.length > DATE_FOOTER_LIMIT) return jsonResponse({ error: '请求的日期过多' }, 400);
      const days = [...new Set(keys)].map(parseDateKey);
      if (days.some(day => !day)) return jsonResponse({ error: '日期格式无效' }, 400);
      return jsonResponse({ previews: await queryDatePreviews(env.DB, days, scope) });
    }
    const result = await queryAllDates(env.DB, orderParam, {
      authorId: scope.authorId,
      publicOnly: scope.publicOnly,
    });
    return jsonResponse({ ...result, isolated: Boolean(scope.authorId) });
  } catch (err) {
    logServerError('api/dates:GET', err);
    return jsonResponse({ error: '读取日期列表失败' }, 500);
  }
}

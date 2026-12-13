import { jsonResponse, logServerError, resolveViewerScope } from '../../_lib/auth.js';
import { parseDateKey, queryDateDetail } from '../../_lib/queries.js';

export async function onRequestGet(context) {
  const { request, env, params } = context;
  if (!env.DB) {
    return jsonResponse({ error: '尚未绑定 D1 数据库 (DB)' }, 500);
  }

  let rawDate = '';
  try {
    rawDate = decodeURIComponent(params.date || '').trim();
  } catch {
    rawDate = String(params.date || '').trim();
  }

  const parsed = parseDateKey(rawDate);
  if (!parsed) {
    return jsonResponse({ error: '日期格式无效，请使用 YYYY-MM-DD' }, 400);
  }

  const url = new URL(request.url);
  const orderParam = (url.searchParams.get('order') || 'asc').toLowerCase();

  try {
    const scope = await resolveViewerScope(request, env);
    const detail = await queryDateDetail(env.DB, parsed, orderParam, {
      includeFooter: url.searchParams.get('footer') === '1',
      authorId: scope.authorId,
      publicOnly: scope.publicOnly,
      viewerUserId: scope.user?.id || null,
    });
    if (!detail.found) {
      return jsonResponse({ error: '该日期下暂无记录', date: parsed.date, notes: [] }, 404);
    }

    return jsonResponse({
      date: detail.date,
      count: detail.count,
      charCount: detail.charCount,
      order: detail.order,
      notes: detail.notes,
      ...(detail.footer ? { footer: detail.footer } : {}),
      isolated: Boolean(scope.authorId),
    });
  } catch (err) {
    logServerError('api/dates/[date]:GET', err);
    return jsonResponse({ error: '读取当日内容失败' }, 500);
  }
}

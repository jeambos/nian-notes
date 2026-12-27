import { authenticateRequest, jsonResponse } from '../../../_lib/auth.js';
import { buildWeeklyDigest, normalizeDigestType } from '../../../_lib/digest.js';
import { getDigestBrandHost, getSiteName, getSiteOrigin } from '../../../_lib/site-config.js';
import { getRuntimeSiteSettings } from '../../../_lib/site-settings.js';

export async function onRequestPost(context) {
  const { request, env } = context;
  const auth = await authenticateRequest(request, env);
  if (!auth) {
    return jsonResponse({ error: '未登录或登录已过期' }, 401);
  }
  if (auth.user.role !== 'admin') {
    return jsonResponse({ error: '仅管理员可生成周报或日报预览' }, 403);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: '请求格式无效' }, 400);
  }

  const type = normalizeDigestType(body?.type);
  const startDate = String(body?.startDate || '').trim();
  const endDate = String(body?.endDate || '').trim();
  const scope = body?.scope === 'public' ? 'public' : 'all';
  const customNote = typeof body?.customNote === 'string' ? body.customNote : '';

  try {
    const siteSnap = await getRuntimeSiteSettings(env);
    const liveCfg = siteSnap.config;
    const origin = getSiteOrigin(env, request, liveCfg);

    const digest = await buildWeeklyDigest(env.DB, {
      type,
      startDate,
      endDate,
      scope,
      customNote,
      origin,
      siteName: getSiteName(env, liveCfg),
      brandHost: getDigestBrandHost(env, request, liveCfg),
    });

    return jsonResponse({
      ok: true,
      type,
      summary: digest.summary,
      authors: digest.authors,
      daily: digest.daily,
      days: digest.days,
      epigraph: digest.epigraph,
      subject: digest.subject,
      text: digest.text,
      html: digest.html,
    });
  } catch (err) {
    return jsonResponse({ error: err?.message || `生成${type === 'daily' ? '日报' : '周报'}预览失败` }, 400);
  }
}

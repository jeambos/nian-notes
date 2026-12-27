import { authenticateRequest, jsonResponse } from '../../../_lib/auth.js';
import {
  dispatchWeeklyDigest,
  getDigestConfig,
  listWeeklyReportHistory,
  normalizeDigestType,
  resolveConfigRecipients,
} from '../../../_lib/digest.js';
import { isEmailConfigured } from '../../../_lib/email.js';
import { getDigestBrandHost, getSiteName, getSiteOrigin } from '../../../_lib/site-config.js';
import { getRuntimeSiteSettings } from '../../../_lib/site-settings.js';

export async function onRequestPost(context) {
  const { request, env } = context;
  const auth = await authenticateRequest(request, env);
  if (!auth) {
    return jsonResponse({ error: '未登录或登录已过期' }, 401);
  }
  if (auth.user.role !== 'admin') {
    return jsonResponse({ error: '仅管理员可发送周报或日报' }, 403);
  }
  if (!isEmailConfigured(env)) {
    return jsonResponse({ error: '服务端尚未配置 RESEND_API_KEY 密钥' }, 400);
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

  let recipients = body?.recipients;
  if (recipients === undefined || recipients === null) {
    const { config, users } = await getDigestConfig(env.DB, type);
    recipients = resolveConfigRecipients(config, users);
  }

  try {
    const siteSnap = await getRuntimeSiteSettings(env);
    const liveCfg = siteSnap.config;
    const origin = getSiteOrigin(env, request, liveCfg);

    const result = await dispatchWeeklyDigest(env, {
      type,
      startDate,
      endDate,
      scope,
      recipients,
      mode: 'manual',
      customNote,
      origin,
      siteName: getSiteName(env, liveCfg),
      brandHost: getDigestBrandHost(env, request, liveCfg),
    });

    const history = await listWeeklyReportHistory(env.DB, 20);

    return jsonResponse(
      {
        ok: result.ok,
        type,
        summary: result.digest.summary,
        subject: result.digest.subject,
        results: result.results,
        report: result.report,
        history,
      },
      result.ok ? 200 : 207
    );
  } catch (err) {
    return jsonResponse({ error: err?.message || `发送${type === 'daily' ? '日报' : '周报'}失败` }, 400);
  }
}

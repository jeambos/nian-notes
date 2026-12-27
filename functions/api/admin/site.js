import { authenticateRequest, jsonResponse, logServerError } from '../../_lib/auth.js';
import {
  buildPublicSiteConfigPayload,
  getRuntimeSiteSettings,
  sanitizeAdminSiteSettingsPatch,
  saveAdminSiteSettings,
} from '../../_lib/site-settings.js';

export async function onRequestGet(context) {
  const { request, env } = context;
  const auth = await authenticateRequest(request, env);
  if (!auth) return jsonResponse({ error: '未登录或登录已过期' }, 401);
  if (auth.user.role !== 'admin') return jsonResponse({ error: '仅管理员可查看站点配置' }, 403);

  const snapshot = await getRuntimeSiteSettings(env, { bypassCache: true });
  return jsonResponse({
    ok: true,
    rev: snapshot.rev,
    site: buildPublicSiteConfigPayload(snapshot),
    digest: {
      subjectTemplate: snapshot.config.digest.subjectTemplate,
      dailySubjectTemplate: snapshot.config.digest.dailySubjectTemplate,
      brandHost: snapshot.config.digest.brandHost,
      epigraphs: snapshot.config.digest.epigraphs,
      dailyEpigraphs: snapshot.config.digest.dailyEpigraphs,
    },
    assets: snapshot.assets,
  });
}

export async function onRequestPut(context) {
  const { request, env } = context;
  if (!env?.DB) return jsonResponse({ error: '尚未绑定 D1 数据库 (DB)' }, 500);

  const auth = await authenticateRequest(request, env);
  if (!auth) return jsonResponse({ error: '未登录或登录已过期' }, 401);
  if (auth.user.role !== 'admin') return jsonResponse({ error: '仅管理员可修改站点配置' }, 403);

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: '请求格式无效' }, 400);
  }

  try {
    const patch = sanitizeAdminSiteSettingsPatch(body || {});
    await saveAdminSiteSettings(env.DB, patch, {
      replaceOverrides: Boolean(body?.resetToDefaults),
    });
    const snapshot = await getRuntimeSiteSettings(env, { bypassCache: true });
    return jsonResponse({
      ok: true,
      rev: snapshot.rev,
      site: buildPublicSiteConfigPayload(snapshot),
      digest: {
        subjectTemplate: snapshot.config.digest.subjectTemplate,
        dailySubjectTemplate: snapshot.config.digest.dailySubjectTemplate,
        brandHost: snapshot.config.digest.brandHost,
        epigraphs: snapshot.config.digest.epigraphs,
        dailyEpigraphs: snapshot.config.digest.dailyEpigraphs,
      },
      assets: snapshot.assets,
    });
  } catch (err) {
    logServerError('api/admin/site:PUT', err);
    return jsonResponse({ error: '保存站点配置失败' }, 500);
  }
}

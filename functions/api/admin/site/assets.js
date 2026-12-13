import { authenticateRequest, jsonResponse, logServerError } from '../../../_lib/auth.js';
import {
  deleteSiteAssets,
  isAllowedAssetKey,
  upsertSiteAssets,
  validateAndPrepareAsset,
} from '../../../_lib/site-assets.js';
import {
  buildPublicSiteConfigPayload,
  bumpSiteSettingsRev,
  getRuntimeSiteSettings,
} from '../../../_lib/site-settings.js';

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!env?.DB) return jsonResponse({ error: '尚未绑定 D1 数据库 (DB)' }, 500);

  const auth = await authenticateRequest(request, env);
  if (!auth) return jsonResponse({ error: '未登录或登录已过期' }, 401);
  if (auth.user.role !== 'admin') return jsonResponse({ error: '仅管理员可上传站点资源' }, 403);

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: '请求格式无效' }, 400);
  }

  const rawAssets = Array.isArray(body?.assets)
    ? body.assets
    : body?.key
      ? [body]
      : [];

  if (!rawAssets.length || rawAssets.length > 12) {
    return jsonResponse({ error: '请提供 1～12 个有效的上传资源' }, 400);
  }

  const prepared = [];
  for (const item of rawAssets) {
    const res = await validateAndPrepareAsset({
      key: item?.key,
      mimeType: item?.mimeType,
      dataBase64: item?.dataBase64,
    });
    if (res.error) {
      return jsonResponse({ error: res.error }, 400);
    }
    prepared.push(res);
  }

  try {
    await upsertSiteAssets(env.DB, prepared);
    await bumpSiteSettingsRev(env.DB);
    const snapshot = await getRuntimeSiteSettings(env, { bypassCache: true });
    return jsonResponse({
      ok: true,
      rev: snapshot.rev,
      site: buildPublicSiteConfigPayload(snapshot),
      assets: snapshot.assets,
    });
  } catch (err) {
    logServerError('api/admin/site/assets:POST', err);
    return jsonResponse({ error: '保存上传资源失败' }, 500);
  }
}

export async function onRequestDelete(context) {
  const { request, env } = context;
  if (!env?.DB) return jsonResponse({ error: '尚未绑定 D1 数据库 (DB)' }, 500);

  const auth = await authenticateRequest(request, env);
  if (!auth) return jsonResponse({ error: '未登录或登录已过期' }, 401);
  if (auth.user.role !== 'admin') return jsonResponse({ error: '仅管理员可删除站点资源' }, 403);

  const url = new URL(request.url);
  const rawKeys = String(url.searchParams.get('key') || '')
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean);

  if (!rawKeys.length || rawKeys.some((k) => !isAllowedAssetKey(k))) {
    return jsonResponse({ error: '无效的资源标识' }, 400);
  }

  try {
    await deleteSiteAssets(env.DB, rawKeys);
    await bumpSiteSettingsRev(env.DB);
    const snapshot = await getRuntimeSiteSettings(env, { bypassCache: true });
    return jsonResponse({
      ok: true,
      rev: snapshot.rev,
      site: buildPublicSiteConfigPayload(snapshot),
      assets: snapshot.assets,
    });
  } catch (err) {
    logServerError('api/admin/site/assets:DELETE', err);
    return jsonResponse({ error: '恢复默认资源失败' }, 500);
  }
}

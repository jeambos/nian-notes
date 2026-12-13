import { buildAssetHttpResponse, getSiteAsset, isAllowedAssetKey } from '../_lib/site-assets.js';

export async function onRequestGet(context) {
  const { request, env, params } = context;
  let key = '';
  try {
    key = decodeURIComponent(params.key || '').trim();
  } catch {
    key = String(params.key || '').trim();
  }

  if (!key || !isAllowedAssetKey(key) || !env?.DB) {
    return new Response('Not Found', { status: 404 });
  }

  const asset = await getSiteAsset(env.DB, key);
  if (!asset) {
    return new Response('Not Found', { status: 404 });
  }

  return buildAssetHttpResponse(asset, request);
}

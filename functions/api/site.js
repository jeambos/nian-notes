import { jsonResponse } from '../_lib/auth.js';
import {
  buildPublicSiteConfigPayload,
  getRuntimeSiteSettings,
} from '../_lib/site-settings.js';

export async function onRequestGet(context) {
  const { env } = context;
  const snapshot = await getRuntimeSiteSettings(env);
  return jsonResponse(buildPublicSiteConfigPayload(snapshot), 200, {
    'Cache-Control': 'public, max-age=0, s-maxage=30, stale-while-revalidate=60',
  });
}

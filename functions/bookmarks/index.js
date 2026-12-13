import { buildBootstrapViewer, resolveViewerScope } from '../_lib/auth.js';
import { queryBookmarkedNotes } from '../_lib/queries.js';
import { transformHtmlWithShareMeta } from '../_lib/share-meta.js';
import { getDefaultShareImage, getSiteName, getSiteOrigin } from '../_lib/site-config.js';
import {
  buildPublicSiteConfigPayload,
  getRuntimeSiteSettings,
} from '../_lib/site-settings.js';

async function fetchBookmarksShellHtml(request, env) {
  const assetUrl = new URL('/nian/bookmarks/', request.url);
  return env.ASSETS.fetch(new Request(assetUrl.toString(), { method: 'GET' }));
}

export async function renderBookmarksPage(request, env) {
  const includeBootstrap = request.method.toUpperCase() !== 'HEAD';
  const [scope, siteSnap, assetResponse] = await Promise.all([
    resolveViewerScope(request, env),
    getRuntimeSiteSettings(env),
    fetchBookmarksShellHtml(request, env),
  ]);

  const data =
    scope.authenticated && scope.user?.id && env?.DB
      ? await queryBookmarkedNotes(env.DB, scope.user.id, 'desc').catch(() => null)
      : null;

  let bootstrap = null;
  if (includeBootstrap) {
    if (scope.authenticated && data && Array.isArray(data.notes)) {
      bootstrap = {
        kind: 'bookmarks-index',
        order: data.order,
        count: data.count,
        charCount: data.charCount,
        tags: data.tags,
        notes: data.notes,
        viewer: buildBootstrapViewer(scope),
      };
    } else if (!scope.authenticated) {
      bootstrap = {
        kind: 'bookmarks-index',
        unauthorized: true,
        notes: [],
        viewer: buildBootstrapViewer(scope),
      };
    }
  }

  const liveCfg = siteSnap.config;
  const siteConfig = buildPublicSiteConfigPayload(siteSnap);
  const siteName = getSiteName(env, liveCfg);
  const origin = getSiteOrigin(env, request, liveCfg);
  const shareImage = getDefaultShareImage(env, request, liveCfg);
  return transformHtmlWithShareMeta(assetResponse, {
    siteName,
    siteConfig,
    title: `私藏 · ${siteName}`,
    description: `仅自己可见的私藏片段 · ${siteName}`,
    image: shareImage,
    url: origin ? `${origin}/nian/bookmarks` : '/nian/bookmarks',
    type: 'website',
    isPrivate: true,
    bootstrap,
  });
}

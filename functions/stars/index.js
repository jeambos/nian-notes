import { buildBootstrapViewer, resolveViewerScope } from '../_lib/auth.js';
import { queryStarredNotes } from '../_lib/queries.js';
import {
  applyFeaturedNoteMeta,
  getRequestedFormat,
  stripMarkdownToPlain,
  transformHtmlWithShareMeta,
  truncateCaption,
} from '../_lib/share-meta.js';
import { getDefaultShareImage, getSiteName, getSiteOrigin } from '../_lib/site-config.js';
import {
  buildPublicSiteConfigPayload,
  getRuntimeSiteSettings,
} from '../_lib/site-settings.js';

async function fetchStarsShellHtml(request, env) {
  const assetUrl = new URL('/nian/stars/', request.url);
  return env.ASSETS.fetch(new Request(assetUrl.toString(), { method: 'GET' }));
}

export async function renderStarsPage(request, env) {
  const includeBootstrap = request.method.toUpperCase() !== 'HEAD';
  const [scope, siteSnap, assetResponse] = await Promise.all([
    resolveViewerScope(request, env),
    getRuntimeSiteSettings(env),
    fetchStarsShellHtml(request, env),
  ]);

  const liveCfg = siteSnap.config;
  const siteConfig = buildPublicSiteConfigPayload(siteSnap);
  const siteName = getSiteName(env, liveCfg);
  const origin = getSiteOrigin(env, request, liveCfg);
  const shareImage = getDefaultShareImage(env, request, liveCfg);

  if (liveCfg.privacy.siteVisibility === 'private_site' && !scope.authenticated) {
    return transformHtmlWithShareMeta(assetResponse, {
      format: getRequestedFormat(request),
      siteName,
      siteConfig,
      title: `星标 · ${siteName}`,
      description: '私密思考空间 · 登录后即可阅读',
      image: shareImage,
      url: origin ? `${origin}/nian/stars` : '/nian/stars',
      type: 'website',
      isPrivate: true,
      bootstrap: includeBootstrap
        ? {
            kind: 'stars-index',
            privateSite: true,
            notes: [],
            viewer: buildBootstrapViewer(scope),
          }
        : null,
    });
  }

  const data = env?.DB
    ? await queryStarredNotes(env.DB, 'desc', {
        authorId: scope.authorId,
        publicOnly: scope.publicOnly,
        viewerUserId: scope.user?.id || null,
      }).catch(() => null)
    : null;

  let description = `作者点亮的星标片段 · ${siteName}`;
  let bootstrap = null;

  if (data && Array.isArray(data.notes)) {
    const count = data.notes.length;
    if (count > 0) {
      const latestSnippet = truncateCaption(stripMarkdownToPlain(data.notes[0]?.content || ''), 56);
      description = latestSnippet
        ? `共 ${count} 段星标思考 · ${latestSnippet}`
        : `共 ${count} 段星标思考 · ${siteName}`;
    }
    if (includeBootstrap) {
      bootstrap = {
        kind: 'stars-index',
        order: data.order,
        count: data.count,
        charCount: data.charCount,
        tags: data.tags,
        notes: data.notes,
        isolated: Boolean(scope.authorId),
        viewer: buildBootstrapViewer(scope),
      };
    }
  }

  const baseUrl = origin ? `${origin}/nian/stars` : '/nian/stars';
  const shareMeta = applyFeaturedNoteMeta({
    request,
    notes: data?.notes,
    baseTitle: `星标 · ${siteName}`,
    baseDescription: description,
    baseUrl,
  });

  return transformHtmlWithShareMeta(assetResponse, {
    format: getRequestedFormat(request),
    siteName,
    siteConfig,
    title: shareMeta.title,
    description: shareMeta.description,
    image: shareImage,
    url: shareMeta.url,
    canonicalUrl: shareMeta.canonicalUrl,
    type: 'website',
    isPrivate: Boolean(scope.authenticated),
    bootstrap,
  });
}

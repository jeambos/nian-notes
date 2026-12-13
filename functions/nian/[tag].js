import { buildBootstrapViewer, resolveViewerScope } from '../_lib/auth.js';
import { queryAllTags, queryTagDetail } from '../_lib/queries.js';
import {
  applyFeaturedNoteMeta,
  getRequestedFormat,
  stripMarkdownToPlain,
  transformHtmlWithShareMeta,
  truncateCaption,
} from '../_lib/share-meta.js';
import {
  getDefaultShareImage,
  getSiteDescription,
  getSiteName,
  getSiteOrigin,
} from '../_lib/site-config.js';
import {
  buildPublicSiteConfigPayload,
  getRuntimeSiteSettings,
} from '../_lib/site-settings.js';

async function fetchNianShellHtml(request, env) {
  const assetUrl = new URL('/nian/', request.url);
  return env.ASSETS.fetch(new Request(assetUrl.toString(), { method: 'GET' }));
}

export async function renderNianIndexPage(request, env) {
  const includeBootstrap = request.method.toUpperCase() !== 'HEAD';
  const [scope, siteSnap, assetResponse] = await Promise.all([
    resolveViewerScope(request, env, { includeMultiUser: includeBootstrap }),
    getRuntimeSiteSettings(env),
    fetchNianShellHtml(request, env),
  ]);

  const liveCfg = siteSnap.config;
  const siteConfig = buildPublicSiteConfigPayload(siteSnap);
  const siteName = getSiteName(env, liveCfg);
  const origin = getSiteOrigin(env, request, liveCfg);
  const shareImage = getDefaultShareImage(env, request, liveCfg);
  const isPrivateSiteBlocked =
    liveCfg.privacy.siteVisibility === 'private_site' && !scope.authenticated;

  const format = getRequestedFormat(request);
  if (isPrivateSiteBlocked) {
    return transformHtmlWithShareMeta(assetResponse, {
      format,
      siteName,
      siteConfig,
      title: siteName,
      description: '私密思考空间 · 登录后即可阅读',
      image: shareImage,
      url: origin ? `${origin}/nian` : '/nian',
      type: 'website',
      isPrivate: true,
      bootstrap: includeBootstrap
        ? {
            kind: 'nian-index',
            privateSite: true,
            tags: [],
            isolated: false,
            viewer: buildBootstrapViewer(scope),
          }
        : null,
    });
  }

  const tags = env?.DB
    ? await queryAllTags(env.DB, { authorId: scope.authorId, publicOnly: scope.publicOnly }).catch(
        () => null
      )
    : null;

  let description = getSiteDescription(env, liveCfg);
  let bootstrap = null;

  if (Array.isArray(tags)) {
    const tagCount = tags.length;
    const noteCount = tags.reduce((sum, t) => sum + Number(t.count || 0), 0);
    const names = tags.slice(0, 4).map((t) => t.name).filter(Boolean);
    if (tagCount > 0 && noteCount > 0) {
      const suffix = names.length ? ` · ${names.join('、')}` : '';
      description = truncateCaption(`共 ${tagCount} 个主题、${noteCount} 段思考${suffix}`, 76);
    }
    if (includeBootstrap) {
      bootstrap = {
        kind: 'nian-index',
        tags,
        isolated: Boolean(scope.authorId),
        viewer: buildBootstrapViewer(scope),
      };
    }
  }

  return transformHtmlWithShareMeta(assetResponse, {
    format,
    siteName,
    siteConfig,
    title: siteName,
    description,
    image: shareImage,
    url: origin ? `${origin}/nian` : '/nian',
    type: 'website',
    isPrivate: Boolean(scope.authenticated),
    bootstrap,
  });
}

// Serves /nian/<tag> using the shared nian/index.html shell with dynamic title + share meta + SSR bootstrap
export async function onRequestGet(context) {
  const { request, env, params } = context;
  let tagName = '';
  try {
    tagName = decodeURIComponent(params.tag || '').trim();
  } catch {
    tagName = String(params.tag || '').trim();
  }

  if (!tagName) {
    return renderNianIndexPage(request, env);
  }

  const includeBootstrap = request.method.toUpperCase() !== 'HEAD';
  const [scope, siteSnap, assetResponse] = await Promise.all([
    resolveViewerScope(request, env, { includeMultiUser: includeBootstrap }),
    getRuntimeSiteSettings(env),
    fetchNianShellHtml(request, env),
  ]);

  const liveCfg = siteSnap.config;
  const siteConfig = buildPublicSiteConfigPayload(siteSnap);
  const siteName = getSiteName(env, liveCfg);
  const origin = getSiteOrigin(env, request, liveCfg);
  const shareImage = getDefaultShareImage(env, request, liveCfg);
  const isPrivateSiteBlocked =
    liveCfg.privacy.siteVisibility === 'private_site' && !scope.authenticated;

  const format = getRequestedFormat(request);
  if (isPrivateSiteBlocked) {
    return transformHtmlWithShareMeta(assetResponse, {
      format,
      siteName,
      siteConfig,
      title: siteName,
      description: '私密思考空间 · 登录后即可阅读',
      image: shareImage,
      url: origin ? `${origin}/nian` : '/nian',
      type: 'website',
      isPrivate: true,
      bootstrap: includeBootstrap
        ? {
            kind: 'nian-tag',
            privateSite: true,
            found: false,
            requestedTag: tagName,
            notes: [],
            allTags: [],
            isolated: false,
            viewer: buildBootstrapViewer(scope),
          }
        : null,
    });
  }

  const detail = env?.DB
    ? await queryTagDetail(env.DB, tagName, 'asc', {
        includeAllTags: includeBootstrap,
        authorId: scope.authorId,
        publicOnly: scope.publicOnly,
        viewerUserId: scope.user?.id || null,
      }).catch(() => null)
    : null;

  let canonicalName = tagName;
  let description = `关于「${tagName}」的思考碎片与随记 · ${siteName}`;
  let notFound = false;
  let bootstrap = null;

  if (detail) {
    if (detail.found && detail.tag) {
      canonicalName = detail.tag.name || tagName;
      const count = detail.notes.length;
      const latestNote = count > 0 ? detail.notes[count - 1] : null;
      const snippet = truncateCaption(stripMarkdownToPlain(latestNote?.content || ''), 58);
      if (count > 0 && snippet) {
        description = `${count} 段思考 · ${snippet}`;
      } else if (count > 0) {
        description = `收录 ${count} 段关于「${canonicalName}」的思考 · ${siteName}`;
      } else {
        notFound = true;
      }
    } else {
      notFound = true;
    }

    if (includeBootstrap) {
      bootstrap = {
        kind: 'nian-tag',
        found: detail.found,
        requestedTag: tagName,
        tag: detail.tag,
        order: detail.order,
        notes: detail.notes,
        allTags: detail.allTags || [],
        isolated: Boolean(scope.authorId),
        viewer: buildBootstrapViewer(scope),
      };
    }
  }

  const baseUrl = origin
    ? `${origin}/nian/${encodeURIComponent(canonicalName)}`
    : `/nian/${encodeURIComponent(canonicalName)}`;
  const shareMeta = applyFeaturedNoteMeta({
    request,
    notes: detail?.tag?.isPublic === false ? [] : detail?.notes,
    baseTitle: `${canonicalName} · ${siteName}`,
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
    type: 'article',
    status: notFound ? 404 : undefined,
    isPrivate: Boolean(scope.authenticated),
    bootstrap,
  });
}

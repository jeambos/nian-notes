import { buildBootstrapViewer, resolveViewerScope } from '../_lib/auth.js';
import { queryAllAuthors, queryAuthorDetail } from '../_lib/queries.js';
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

async function fetchAuthorsShellHtml(request, env) {
  const assetUrl = new URL('/nian/authors/', request.url);
  return env.ASSETS.fetch(new Request(assetUrl.toString(), { method: 'GET' }));
}

export async function renderAuthorsIndexPage(request, env) {
  const includeBootstrap = request.method.toUpperCase() !== 'HEAD';
  const [scope, siteSnap, assetResponse] = await Promise.all([
    resolveViewerScope(request, env),
    getRuntimeSiteSettings(env),
    fetchAuthorsShellHtml(request, env),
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
      title: `作者 · ${siteName}`,
      description: '私密思考空间 · 登录后即可阅读',
      image: shareImage,
      url: origin ? `${origin}/nian/authors` : '/nian/authors',
      type: 'website',
      isPrivate: true,
      bootstrap: includeBootstrap
        ? {
            kind: 'authors-index',
            privateSite: true,
            authors: [],
            viewer: buildBootstrapViewer(scope),
          }
        : null,
    });
  }

  const authors = env?.DB
    ? await queryAllAuthors(env.DB, {
        authorId: scope.authorId,
        publicOnly: scope.publicOnly,
      }).catch(() => null)
    : null;

  let description = `按作者浏览每一位书写者的思考足迹 · ${siteName}`;
  let bootstrap = null;

  if (Array.isArray(authors)) {
    if (authors.length) {
      const names = authors.map((a) => a.name).filter(Boolean).slice(0, 4);
      description = truncateCaption(
        `共 ${authors.length} 位作者${names.length ? ` · ${names.join('、')}` : ''} · ${siteName}`,
        76
      );
    }
    if (includeBootstrap) {
      bootstrap = {
        kind: 'authors-index',
        authors,
        isolated: Boolean(scope.authorId),
        viewer: buildBootstrapViewer(scope),
      };
    }
  }

  return transformHtmlWithShareMeta(assetResponse, {
    format: getRequestedFormat(request),
    siteName,
    siteConfig,
    title: `作者 · ${siteName}`,
    description,
    image: shareImage,
    url: origin ? `${origin}/nian/authors` : '/nian/authors',
    type: 'website',
    isPrivate: Boolean(scope.authenticated),
    bootstrap,
  });
}

export async function onRequestGet(context) {
  const { request, env, params } = context;
  let authorKey = '';
  try {
    authorKey = decodeURIComponent(params.author || '').trim();
  } catch {
    authorKey = String(params.author || '').trim();
  }

  if (!authorKey) {
    return renderAuthorsIndexPage(request, env);
  }

  const includeBootstrap = request.method.toUpperCase() !== 'HEAD';
  const [scope, siteSnap, assetResponse] = await Promise.all([
    resolveViewerScope(request, env),
    getRuntimeSiteSettings(env),
    fetchAuthorsShellHtml(request, env),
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
      title: `作者 · ${siteName}`,
      description: '私密思考空间 · 登录后即可阅读',
      image: shareImage,
      url: origin ? `${origin}/nian/authors` : '/nian/authors',
      type: 'website',
      isPrivate: true,
      bootstrap: includeBootstrap
        ? {
            kind: 'authors-detail',
            privateSite: true,
            found: false,
            authorKey,
            notes: [],
            allAuthors: [],
            viewer: buildBootstrapViewer(scope),
          }
        : null,
    });
  }

  const detail = env?.DB
    ? await queryAuthorDetail(env.DB, authorKey, 'desc', {
        includeAllAuthors: includeBootstrap,
        authorId: scope.authorId,
        publicOnly: scope.publicOnly,
        viewerUserId: scope.user?.id || null,
      }).catch(() => null)
    : null;

  let displayName = authorKey;
  let description = `${authorKey} 的思考随记 · ${siteName}`;
  let notFound = false;
  let bootstrap = null;

  if (detail) {
    if (detail.found && detail.author) {
      displayName = detail.author.name || authorKey;
      const count = detail.notes.length;
      const latestNote = count > 0 ? detail.notes[0] : null;
      const snippet = truncateCaption(stripMarkdownToPlain(latestNote?.content || ''), 58);
      if (count > 0 && snippet) {
        description = `${displayName} 的 ${count} 段思考 · ${snippet}`;
      } else if (count > 0) {
        description = `收录 ${displayName} 的 ${count} 段思考 · ${siteName}`;
      }
    } else {
      notFound = true;
    }

    if (includeBootstrap) {
      bootstrap = {
        kind: 'authors-detail',
        found: detail.found,
        authorKey,
        author: detail.author,
        tags: detail.tags,
        order: detail.order,
        notes: detail.notes,
        allAuthors: detail.allAuthors || [],
        isolated: Boolean(scope.authorId),
        viewer: buildBootstrapViewer(scope),
      };
    }
  }

  const baseUrl = origin
    ? `${origin}/nian/authors/${encodeURIComponent(authorKey)}`
    : `/nian/authors/${encodeURIComponent(authorKey)}`;
  const shareMeta = applyFeaturedNoteMeta({
    request,
    notes: detail?.notes,
    baseTitle: `${displayName} · 作者 · ${siteName}`,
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

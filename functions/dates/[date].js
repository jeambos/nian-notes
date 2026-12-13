import { buildBootstrapViewer, resolveViewerScope } from '../_lib/auth.js';
import { parseDateKey, queryAllDates, queryDateDetail } from '../_lib/queries.js';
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

async function fetchDatesShellHtml(request, env) {
  const assetUrl = new URL('/nian/dates/', request.url);
  return env.ASSETS.fetch(new Request(assetUrl.toString(), { method: 'GET' }));
}

export async function renderDatesIndexPage(request, env) {
  const includeBootstrap = request.method.toUpperCase() !== 'HEAD';
  const [scope, siteSnap, assetResponse] = await Promise.all([
    resolveViewerScope(request, env),
    getRuntimeSiteSettings(env),
    fetchDatesShellHtml(request, env),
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
      title: `日期 · ${siteName}`,
      description: '私密思考空间 · 登录后即可阅读',
      image: shareImage,
      url: origin ? `${origin}/nian/dates` : '/nian/dates',
      type: 'website',
      isPrivate: true,
      bootstrap: includeBootstrap
        ? {
            kind: 'dates-index',
            privateSite: true,
            dates: [],
            viewer: buildBootstrapViewer(scope),
          }
        : null,
    });
  }

  const result = env?.DB
    ? await queryAllDates(env.DB, 'desc', {
        authorId: scope.authorId,
        publicOnly: scope.publicOnly,
      }).catch(() => null)
    : null;

  let description = `按日期时间线回望每一天的思考碎片 · ${siteName}`;
  let bootstrap = null;

  if (result && Array.isArray(result.dates)) {
    const dayCount = result.dates.length;
    const noteCount = result.dates.reduce((sum, d) => sum + Number(d.count || 0), 0);
    if (dayCount > 0 && noteCount > 0) {
      description = `共 ${dayCount} 天、${noteCount} 段思考 · 按日期聚合阅读 · ${siteName}`;
    }
    if (includeBootstrap) {
      bootstrap = {
        kind: 'dates-index',
        order: result.order,
        dates: result.dates,
        isolated: Boolean(scope.authorId),
        viewer: buildBootstrapViewer(scope),
      };
    }
  }

  return transformHtmlWithShareMeta(assetResponse, {
    format: getRequestedFormat(request),
    siteName,
    siteConfig,
    title: `日期 · ${siteName}`,
    description,
    image: shareImage,
    url: origin ? `${origin}/nian/dates` : '/nian/dates',
    type: 'website',
    isPrivate: Boolean(scope.authenticated),
    bootstrap,
  });
}

export async function onRequestGet(context) {
  const { request, env, params } = context;
  let dateKey = '';
  try {
    dateKey = decodeURIComponent(params.date || '').trim();
  } catch {
    dateKey = String(params.date || '').trim();
  }

  if (!dateKey) {
    return renderDatesIndexPage(request, env);
  }

  const parsed = parseDateKey(dateKey);
  const includeBootstrap = request.method.toUpperCase() !== 'HEAD';
  const [scope, siteSnap, assetResponse] = await Promise.all([
    resolveViewerScope(request, env),
    getRuntimeSiteSettings(env),
    fetchDatesShellHtml(request, env),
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
      title: `日期 · ${siteName}`,
      description: '私密思考空间 · 登录后即可阅读',
      image: shareImage,
      url: origin ? `${origin}/nian/dates` : '/nian/dates',
      type: 'website',
      isPrivate: true,
      bootstrap: includeBootstrap
        ? {
            kind: 'dates-detail',
            privateSite: true,
            found: false,
            date: dateKey,
            notes: [],
            viewer: buildBootstrapViewer(scope),
          }
        : null,
    });
  }

  const detail =
    parsed && env?.DB
      ? await queryDateDetail(env.DB, parsed, 'asc', {
          includeFooter: includeBootstrap,
          authorId: scope.authorId,
          publicOnly: scope.publicOnly,
          viewerUserId: scope.user?.id || null,
        }).catch(() => null)
      : null;

  let description = `${dateKey} 的思考随记 · ${siteName}`;
  let notFound = !parsed;
  let bootstrap = null;

  if (detail) {
    const count = detail.notes.length;
    const latestNote = count > 0 ? detail.notes[count - 1] : null;
    const snippet = truncateCaption(stripMarkdownToPlain(latestNote?.content || ''), 58);
    if (count > 0) {
      notFound = false;
      description = snippet
        ? `${count} 段思考 · ${snippet}`
        : `${dateKey.replace(/-/g, '.')} 收录 ${count} 段思考 · ${siteName}`;
    } else {
      notFound = true;
    }

    if (includeBootstrap) {
      bootstrap = {
        kind: 'dates-detail',
        found: detail.found,
        date: detail.date,
        order: detail.order,
        notes: detail.notes,
        footer: detail.footer,
        isolated: Boolean(scope.authorId),
        viewer: buildBootstrapViewer(scope),
      };
    }
  }

  const displayDate = parsed ? dateKey.replace(/-/g, '.') : dateKey;
  const baseUrl = origin
    ? `${origin}/nian/dates/${encodeURIComponent(dateKey)}`
    : `/nian/dates/${encodeURIComponent(dateKey)}`;
  const shareMeta = applyFeaturedNoteMeta({
    request,
    notes: detail?.notes,
    baseTitle: `${displayDate} · ${siteName}`,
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

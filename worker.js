import { authenticateRequest, logServerError } from './functions/_lib/auth.js';
import { RESERVED_TAG_SLUGS } from './functions/_lib/db.js';
import { getDefaultShareImage, getSiteName, getSiteOrigin, SITE_CONFIG } from './functions/_lib/site-config.js';
import {
  buildDynamicManifestResponse,
  buildPublicSiteConfigPayload,
  getRuntimeSiteSettings,
  REQUEST_SITE_SETTINGS,
  SiteSettingsUnavailable,
} from './functions/_lib/site-settings.js';
import { transformAppShellHtml } from './functions/_lib/share-meta.js';
import { runScheduledDigests } from './functions/_lib/digest.js';
import * as authSetup from './functions/api/auth/setup.js';
import * as authLogin from './functions/api/auth/login.js';
import * as authLogout from './functions/api/auth/logout.js';
import * as authMe from './functions/api/auth/me.js';
import * as authRegister from './functions/api/auth/register.js';
import * as authInvites from './functions/api/auth/invites.js';
import * as authEmailSend from './functions/api/auth/email-code/send.js';
import * as authEmailVerify from './functions/api/auth/email-code/verify.js';
import * as authOnboardingDone from './functions/api/auth/onboarding-done.js';
import * as authSmsSend from './functions/api/auth/sms/send.js';
import * as authWechatQr from './functions/api/auth/wechat/qr.js';
import * as authWechatPoll from './functions/api/auth/wechat/poll.js';
import * as authWechatCallback from './functions/api/auth/wechat/callback.js';
import * as sitePublicApi from './functions/api/site.js';
import * as adminSiteApi from './functions/api/admin/site.js';
import * as adminSiteAssetsApi from './functions/api/admin/site/assets.js';
import * as adminTestEmail from './functions/api/admin/test-email.js';
import * as adminDigestConfig from './functions/api/admin/digest/config.js';
import * as adminDigestPreview from './functions/api/admin/digest/preview.js';
import * as adminDigestSend from './functions/api/admin/digest/send.js';
import * as profileApi from './functions/api/profile.js';
import * as usersApi from './functions/api/users.js';
import * as tagsIndex from './functions/api/tags/index.js';
import * as tagDetail from './functions/api/tags/[tag].js';
import * as datesIndex from './functions/api/dates/index.js';
import * as dateDetail from './functions/api/dates/[date].js';
import * as authorsIndex from './functions/api/authors/index.js';
import * as authorDetail from './functions/api/authors/[author].js';
import * as notesIndex from './functions/api/notes/index.js';
import * as noteDetail from './functions/api/notes/[id].js';
import * as noteStarApi from './functions/api/notes/[id]/star.js';
import * as noteBookmarkApi from './functions/api/notes/[id]/bookmark.js';
import * as starsApi from './functions/api/stars/index.js';
import * as bookmarksApi from './functions/api/bookmarks/index.js';
import * as batchesIndex from './functions/api/batches/index.js';
import * as batchDetail from './functions/api/batches/[batchId].js';
import * as draftApi from './functions/api/draft.js';
import * as exportApi from './functions/api/export.js';
import * as importApi from './functions/api/import.js';
import * as searchApi from './functions/api/search.js';
import * as wechatJssdkApi from './functions/api/wechat/jssdk.js';
import * as siteAssetHandler from './functions/site-assets/[key].js';
import * as feedHandler from './functions/feed.js';
import * as nianTagPage from './functions/nian/[tag].js';
import * as datesPage from './functions/dates/[date].js';
import * as authorsPage from './functions/authors/[author].js';
import * as starsPage from './functions/stars/index.js';
import * as bookmarksPage from './functions/bookmarks/index.js';

function methodNotAllowed() {
  return new Response(JSON.stringify({ error: 'Method Not Allowed' }), {
    status: 405,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

function isNianNoindexPath(pathname) {
  return (
    pathname === '/nian' ||
    pathname === '/nian.txt' ||
    pathname === '/nian.md' ||
    pathname.startsWith('/nian/')
  );
}

export function applySecurityHeaders(response, { noindex = false } = {}) {
  if (!response) return response;
  const headers = new Headers(response.headers);
  if (!headers.has('X-Content-Type-Options')) {
    headers.set('X-Content-Type-Options', 'nosniff');
  }
  if (!headers.has('X-Frame-Options')) {
    headers.set('X-Frame-Options', 'SAMEORIGIN');
  }
  if (!headers.has('Referrer-Policy')) {
    headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  }
  if (!headers.has('Permissions-Policy')) {
    headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  }
  if (noindex && !headers.has('X-Robots-Tag')) {
    headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function isCrossOriginMutation(request, url) {
  const method = request.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return false;
  const origin = request.headers.get('Origin');
  if (origin) return origin !== url.origin;
  const secFetchSite = (request.headers.get('Sec-Fetch-Site') || '').toLowerCase();
  return secFetchSite === 'cross-site';
}

function isPublicReadApiPath(pathname, method) {
  if (method !== 'GET') return false;
  return (
    pathname === '/nian/api/tags' ||
    pathname.startsWith('/nian/api/tags/') ||
    pathname === '/nian/api/dates' ||
    pathname.startsWith('/nian/api/dates/') ||
    pathname === '/nian/api/authors' ||
    pathname.startsWith('/nian/api/authors/') ||
    pathname === '/nian/api/stars' ||
    pathname === '/nian/api/search' ||
    pathname.startsWith('/nian/api/notes/')
  );
}

function isAnonymousPublicCacheable(request, pathname, method, url, isPrivateSite) {
  if (method !== 'GET') return false;
  if (isPrivateSite) return false;
  if (url?.searchParams?.get('__shell') === '1') return false;
  if (request.headers.get('Authorization')) return false;
  const cookie = request.headers.get('Cookie') || '';
  if (cookie.includes('garden_session=')) return false;

  if (
    pathname === '/nian/write' ||
    pathname.startsWith('/nian/write/') ||
    pathname === '/nian/bookmarks' ||
    pathname.startsWith('/nian/bookmarks/') ||
    pathname.startsWith('/nian/assets/') ||
    pathname.startsWith('/nian/site-assets/') ||
    pathname === '/nian/sw.js'
  ) {
    return false;
  }

  if (pathname.startsWith('/nian/api/')) {
    return (
      pathname === '/nian/api/tags' ||
      pathname.startsWith('/nian/api/tags/') ||
      pathname === '/nian/api/dates' ||
      pathname.startsWith('/nian/api/dates/') ||
      pathname === '/nian/api/authors' ||
      pathname.startsWith('/nian/api/authors/') ||
      pathname === '/nian/api/stars' ||
      pathname === '/nian/api/site'
    );
  }

  return (
    pathname === '/nian' ||
    pathname === '/nian.md' ||
    pathname === '/nian.txt' ||
    pathname.startsWith('/nian/') ||
    pathname === '/robots.txt' ||
    pathname === '/sitemap.xml'
  );
}

function getClientCacheControl(pathname) {
  if (
    pathname === '/robots.txt' ||
    pathname === '/sitemap.xml' ||
    pathname === '/nian/robots.txt' ||
    pathname === '/nian/sitemap.xml' ||
    pathname === '/nian/feed.xml' ||
    pathname.endsWith('/feed.xml')
  ) {
    return 'public, max-age=300';
  }
  if (pathname.startsWith('/nian/api/')) {
    return 'no-store';
  }
  return 'public, max-age=0, must-revalidate';
}

function withPlainTextFormat(request) {
  const nextUrl = new URL(request.url);
  if (!nextUrl.searchParams.has('format')) {
    nextUrl.searchParams.set('format', 'txt');
  }
  return new Request(nextUrl.toString(), request);
}

function stripTextSuffix(raw) {
  if (raw.endsWith('.md')) return raw.slice(0, -3);
  if (raw.endsWith('.txt')) return raw.slice(0, -4);
  return null;
}

function isStaticAssetFastPath(pathname, method) {
  if (method !== 'GET' && method !== 'HEAD') return false;
  return (
    pathname.startsWith('/nian/assets/') ||
    pathname === '/nian/sw.js' ||
    pathname.startsWith('/assets/') ||
    pathname === '/sw.js' ||
    pathname === '/favicon.ico'
  );
}

function isReservedSingleSlug(rawSlug) {
  let decoded = rawSlug;
  try {
    decoded = decodeURIComponent(rawSlug);
  } catch {
    // ignore
  }
  const lower = String(decoded || '').toLowerCase();
  if (RESERVED_TAG_SLUGS.has(lower)) return true;
  const stripped = stripTextSuffix(lower);
  if (stripped && RESERVED_TAG_SLUGS.has(stripped)) return true;
  return false;
}

async function routeRequest(request, env, ctx, url, pathname, method, siteSnap) {
  const makeContext = (params = {}) => ({ request, env, ctx, params });
  const liveCfg = siteSnap?.config || SITE_CONFIG;
  const isPrivateSite = liveCfg.privacy.siteVisibility === 'private_site';

  // Block cross-origin mutating API calls (defense-in-depth alongside SameSite=Lax)
  if (pathname.startsWith('/nian/api/') && isCrossOriginMutation(request, url)) {
    return new Response(JSON.stringify({ error: '禁止跨站请求' }), {
      status: 403,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  }

  // Centralized private-site gate for public read APIs
  if (isPrivateSite && isPublicReadApiPath(pathname, method)) {
    const auth = await authenticateRequest(request, env);
    if (!auth) {
      return new Response(
        JSON.stringify({ error: '本站为私密空间，请先登录后阅读', privateSite: true }),
        {
          status: 401,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'private, no-store',
          },
        }
      );
    }
  }

  // Dynamic uploaded site assets (Logo / Favicon / PWA icons / Custom Emojis)
  if (pathname.startsWith('/nian/site-assets/')) {
    const key = pathname.slice('/nian/site-assets/'.length);
    return method === 'GET' || method === 'HEAD'
      ? siteAssetHandler.onRequestGet(makeContext({ key }))
      : methodNotAllowed();
  }

  // Feeds & SEO
  if (pathname === '/nian/feed.xml') {
    return method === 'GET' || method === 'HEAD'
      ? feedHandler.renderRssFeed(request, env)
      : methodNotAllowed();
  }
  if (pathname === '/robots.txt' || pathname === '/nian/robots.txt') {
    return method === 'GET' || method === 'HEAD'
      ? feedHandler.renderRobotsTxt(request, env)
      : methodNotAllowed();
  }
  if (pathname === '/sitemap.xml' || pathname === '/nian/sitemap.xml') {
    return method === 'GET' || method === 'HEAD'
      ? feedHandler.renderSitemapXml(request, env)
      : methodNotAllowed();
  }

  // Dynamic PWA manifest
  if (pathname === '/nian/write/manifest.webmanifest') {
    return method === 'GET' || method === 'HEAD'
      ? buildDynamicManifestResponse(siteSnap)
      : methodNotAllowed();
  }

  // API Routes (all under /nian/api/*)
  if (pathname.startsWith('/nian/api/')) {
    const apiPath = pathname.slice('/nian'.length);
    if (apiPath === '/api/site') {
      return method === 'GET' ? sitePublicApi.onRequestGet(makeContext()) : methodNotAllowed();
    }
    if (apiPath === '/api/admin/site') {
      if (method === 'GET') return adminSiteApi.onRequestGet(makeContext());
      if (method === 'PUT') return adminSiteApi.onRequestPut(makeContext());
      return methodNotAllowed();
    }
    if (apiPath === '/api/admin/site/assets') {
      if (method === 'POST') return adminSiteAssetsApi.onRequestPost(makeContext());
      if (method === 'DELETE') return adminSiteAssetsApi.onRequestDelete(makeContext());
      return methodNotAllowed();
    }
    if (apiPath === '/api/auth/setup') {
      return method === 'POST' ? authSetup.onRequestPost(makeContext()) : methodNotAllowed();
    }
    if (apiPath === '/api/auth/login') {
      return method === 'POST' ? authLogin.onRequestPost(makeContext()) : methodNotAllowed();
    }
    if (apiPath === '/api/auth/logout') {
      return method === 'POST' ? authLogout.onRequestPost(makeContext()) : methodNotAllowed();
    }
    if (apiPath === '/api/auth/me') {
      return method === 'GET' ? authMe.onRequestGet(makeContext()) : methodNotAllowed();
    }
    if (apiPath === '/api/auth/register') {
      return method === 'POST' ? authRegister.onRequestPost(makeContext()) : methodNotAllowed();
    }
    if (apiPath === '/api/auth/invites') {
      if (method === 'GET') return authInvites.onRequestGet(makeContext());
      if (method === 'POST') return authInvites.onRequestPost(makeContext());
      if (method === 'DELETE') return authInvites.onRequestDelete(makeContext());
      return methodNotAllowed();
    }
    if (apiPath === '/api/auth/email-code/send') {
      return method === 'POST' ? authEmailSend.onRequestPost(makeContext()) : methodNotAllowed();
    }
    if (apiPath === '/api/auth/email-code/verify') {
      return method === 'POST' ? authEmailVerify.onRequestPost(makeContext()) : methodNotAllowed();
    }
    if (apiPath === '/api/auth/onboarding-done') {
      return method === 'POST' ? authOnboardingDone.onRequestPost(makeContext()) : methodNotAllowed();
    }
    if (apiPath === '/api/auth/sms/send') {
      return method === 'POST' ? authSmsSend.onRequestPost(makeContext()) : methodNotAllowed();
    }
    if (apiPath === '/api/auth/wechat/qr') {
      return method === 'POST' ? authWechatQr.onRequestPost(makeContext()) : methodNotAllowed();
    }
    if (apiPath === '/api/auth/wechat/poll') {
      return method === 'GET' ? authWechatPoll.onRequestGet(makeContext()) : methodNotAllowed();
    }
    if (apiPath === '/api/auth/wechat/callback') {
      if (method === 'GET') return authWechatCallback.onRequestGet(makeContext());
      if (method === 'POST') return authWechatCallback.onRequestPost(makeContext());
      return methodNotAllowed();
    }
    if (apiPath === '/api/admin/test-email') {
      return method === 'POST' ? adminTestEmail.onRequestPost(makeContext()) : methodNotAllowed();
    }
    if (apiPath === '/api/admin/digest/config') {
      if (method === 'GET') return adminDigestConfig.onRequestGet(makeContext());
      if (method === 'PUT') return adminDigestConfig.onRequestPut(makeContext());
      return methodNotAllowed();
    }
    if (apiPath === '/api/admin/digest/preview') {
      return method === 'POST' ? adminDigestPreview.onRequestPost(makeContext()) : methodNotAllowed();
    }
    if (apiPath === '/api/admin/digest/send') {
      return method === 'POST' ? adminDigestSend.onRequestPost(makeContext()) : methodNotAllowed();
    }
    if (apiPath === '/api/profile') {
      return method === 'PUT' ? profileApi.onRequestPut(makeContext()) : methodNotAllowed();
    }
    if (apiPath === '/api/users') {
      if (method === 'GET') return usersApi.onRequestGet(makeContext());
      if (method === 'POST') return usersApi.onRequestPost(makeContext());
      if (method === 'PUT') return usersApi.onRequestPut(makeContext());
      if (method === 'PATCH') return usersApi.onRequestPatch(makeContext());
      if (method === 'DELETE') return usersApi.onRequestDelete(makeContext());
      return methodNotAllowed();
    }
    if (apiPath === '/api/tags') {
      return method === 'GET' ? tagsIndex.onRequestGet(makeContext()) : methodNotAllowed();
    }
    if (apiPath.startsWith('/api/tags/')) {
      const tag = apiPath.slice('/api/tags/'.length);
      if (method === 'GET') return tagDetail.onRequestGet(makeContext({ tag }));
      if (method === 'PUT') return tagDetail.onRequestPut(makeContext({ tag }));
      return methodNotAllowed();
    }
    if (apiPath === '/api/dates') {
      return method === 'GET' ? datesIndex.onRequestGet(makeContext()) : methodNotAllowed();
    }
    if (apiPath.startsWith('/api/dates/')) {
      const date = apiPath.slice('/api/dates/'.length);
      return method === 'GET' ? dateDetail.onRequestGet(makeContext({ date })) : methodNotAllowed();
    }
    if (apiPath === '/api/authors') {
      return method === 'GET' ? authorsIndex.onRequestGet(makeContext()) : methodNotAllowed();
    }
    if (apiPath.startsWith('/api/authors/')) {
      const author = apiPath.slice('/api/authors/'.length);
      return method === 'GET' ? authorDetail.onRequestGet(makeContext({ author })) : methodNotAllowed();
    }
    if (apiPath === '/api/search') {
      return method === 'GET' ? searchApi.onRequestGet(makeContext()) : methodNotAllowed();
    }
    if (apiPath === '/api/stars') {
      return method === 'GET' ? starsApi.onRequestGet(makeContext()) : methodNotAllowed();
    }
    if (apiPath === '/api/bookmarks') {
      return method === 'GET' ? bookmarksApi.onRequestGet(makeContext()) : methodNotAllowed();
    }
    if (apiPath === '/api/notes') {
      return method === 'POST' ? notesIndex.onRequestPost(makeContext()) : methodNotAllowed();
    }
    if (apiPath.startsWith('/api/notes/')) {
      const rest = apiPath.slice('/api/notes/'.length);
      const starMatch = rest.match(/^(\d+)\/star$/);
      if (starMatch) {
        return method === 'PUT'
          ? noteStarApi.onRequestPut(makeContext({ id: starMatch[1] }))
          : methodNotAllowed();
      }
      const bookmarkMatch = rest.match(/^(\d+)\/bookmark$/);
      if (bookmarkMatch) {
        return method === 'PUT'
          ? noteBookmarkApi.onRequestPut(makeContext({ id: bookmarkMatch[1] }))
          : methodNotAllowed();
      }
      const id = rest;
      if (method === 'GET') return noteDetail.onRequestGet(makeContext({ id }));
      if (method === 'PUT') return noteDetail.onRequestPut(makeContext({ id }));
      if (method === 'DELETE') return noteDetail.onRequestDelete(makeContext({ id }));
      return methodNotAllowed();
    }
    if (apiPath === '/api/batches') {
      return method === 'POST' ? batchesIndex.onRequestPost(makeContext()) : methodNotAllowed();
    }
    if (apiPath.startsWith('/api/batches/')) {
      let batchId = '';
      try {
        batchId = decodeURIComponent(apiPath.slice('/api/batches/'.length));
      } catch {
        return new Response(JSON.stringify({ error: '无效的批次号' }), {
          status: 400,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
          },
        });
      }
      return method === 'PUT' ? batchDetail.onRequestPut(makeContext({ batchId })) : methodNotAllowed();
    }
    if (apiPath === '/api/draft') {
      if (method === 'GET') return draftApi.onRequestGet(makeContext());
      if (method === 'PUT') return draftApi.onRequestPut(makeContext());
      if (method === 'DELETE') return draftApi.onRequestDelete(makeContext());
      return methodNotAllowed();
    }
    if (apiPath === '/api/export') {
      return method === 'GET' ? exportApi.onRequestGet(makeContext()) : methodNotAllowed();
    }
    if (apiPath === '/api/import') {
      return method === 'POST' ? importApi.onRequestPost(makeContext()) : methodNotAllowed();
    }
    if (apiPath === '/api/wechat/jssdk') {
      return method === 'GET' ? wechatJssdkApi.onRequestGet(makeContext()) : methodNotAllowed();
    }
    return new Response(JSON.stringify({ error: 'Not Found' }), {
      status: 404,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  }

  // Optional root redirect when running in standalone 'nian' mode (without a custom landing page)
  if (
    liveCfg.routing.rootMode === 'nian' &&
    (pathname === '/' || pathname === '/index.html') &&
    (method === 'GET' || method === 'HEAD')
  ) {
    const target = new URL('/nian/' + url.search, url.origin);
    return Response.redirect(target.toString(), 302);
  }

  // Fast zero-DB shell mode for Service Worker background shell warming (?__shell=1)
  if (
    (method === 'GET' || method === 'HEAD') &&
    url.searchParams.get('__shell') === '1' &&
    env.ASSETS
  ) {
    const shellMap = {
      '/nian': '/nian/',
      '/nian/index.html': '/nian/',
      '/nian/dates': '/nian/dates/',
      '/nian/dates/index.html': '/nian/dates/',
      '/nian/authors': '/nian/authors/',
      '/nian/authors/index.html': '/nian/authors/',
      '/nian/stars': '/nian/stars/',
      '/nian/stars/index.html': '/nian/stars/',
      '/nian/bookmarks': '/nian/bookmarks/',
      '/nian/bookmarks/index.html': '/nian/bookmarks/',
      '/nian/write/settings': '/nian/write/settings/',
      '/nian/write/settings/index.html': '/nian/write/settings/',
    };
    const shellPath = shellMap[pathname];
    if (shellPath) {
      const assetRes = await env.ASSETS.fetch(
        new Request(new URL(shellPath, url.origin).toString(), { method })
      );
      const publicCfg = buildPublicSiteConfigPayload(siteSnap);
      const shellTitleMap = {
        '/nian/': publicCfg.name,
        '/nian/dates/': `日期 · ${publicCfg.name}`,
        '/nian/authors/': `作者 · ${publicCfg.name}`,
        '/nian/stars/': `星标 · ${publicCfg.name}`,
        '/nian/bookmarks/': `私藏 · ${publicCfg.name}`,
        '/nian/write/settings/': `个人设置 · ${publicCfg.name}`,
      };
      const transformed = transformAppShellHtml(assetRes, {
        siteConfig: publicCfg,
        title: shellTitleMap[shellPath] || publicCfg.name,
      });
      const headers = new Headers(transformed.headers);
      headers.set('Cache-Control', 'no-store');
      return new Response(transformed.body, {
        status: transformed.status,
        statusText: transformed.statusText,
        headers,
      });
    }
  }

  // Dynamic /nian/write/ & /nian/write/settings/ HTML shell injection (live site name, icons, #nian-site-config)
  if (
    (pathname === '/nian/write' || pathname === '/nian/write/index.html') &&
    (method === 'GET' || method === 'HEAD') &&
    env.ASSETS
  ) {
    const assetRes = await env.ASSETS.fetch(new Request(new URL('/nian/write/', url.origin).toString(), { method }));
    const publicCfg = buildPublicSiteConfigPayload(siteSnap);
    const origin = getSiteOrigin(env, request, liveCfg);
    return transformAppShellHtml(assetRes, {
      siteConfig: publicCfg,
      title: liveCfg.site.writeTitle || '写',
      description: liveCfg.site.writeDescription,
      image: getDefaultShareImage(env, request, liveCfg),
      url: origin ? `${origin}/nian/write/` : '/nian/write/',
    });
  }
  if (
    (pathname === '/nian/write/settings' || pathname === '/nian/write/settings/index.html') &&
    (method === 'GET' || method === 'HEAD') &&
    env.ASSETS
  ) {
    const assetRes = await env.ASSETS.fetch(
      new Request(new URL('/nian/write/settings/', url.origin).toString(), { method })
    );
    const publicCfg = buildPublicSiteConfigPayload(siteSnap);
    return transformAppShellHtml(assetRes, {
      siteConfig: publicCfg,
      title: `个人设置 · ${getSiteName(env, liveCfg)}`,
    });
  }

  // Standalone Dates Archive & Daily Essay URLs: /nian/dates and /nian/dates/<YYYY-MM-DD> (+ .md / .txt)
  if (
    pathname === '/nian/dates' ||
    pathname === '/nian/dates/index.html' ||
    pathname === '/nian/dates.md' ||
    pathname === '/nian/dates.txt'
  ) {
    if (method === 'GET' || method === 'HEAD') {
      const req = pathname.endsWith('.md') || pathname.endsWith('.txt') ? withPlainTextFormat(request) : request;
      return datesPage.renderDatesIndexPage(req, env);
    }
  }
  if (pathname.startsWith('/nian/dates/') && pathname !== '/nian/dates/index.html') {
    const rawDate = pathname.slice('/nian/dates/'.length);
    if (method === 'GET' || method === 'HEAD') {
      const stripped = stripTextSuffix(rawDate);
      if (stripped) {
        return datesPage.onRequestGet({ request: withPlainTextFormat(request), env, ctx, params: { date: stripped } });
      }
      return datesPage.onRequestGet(makeContext({ date: rawDate }));
    }
  }

  // Standalone Authors Directory & Author Essay URLs: /nian/authors and /nian/authors/<author> (+ .md / .txt)
  if (
    pathname === '/nian/authors' ||
    pathname === '/nian/authors/index.html' ||
    pathname === '/nian/authors.md' ||
    pathname === '/nian/authors.txt'
  ) {
    if (method === 'GET' || method === 'HEAD') {
      const req = pathname.endsWith('.md') || pathname.endsWith('.txt') ? withPlainTextFormat(request) : request;
      return authorsPage.renderAuthorsIndexPage(req, env);
    }
  }
  if (pathname.startsWith('/nian/authors/') && pathname !== '/nian/authors/index.html') {
    const rawAuthor = pathname.slice('/nian/authors/'.length);
    if (method === 'GET' || method === 'HEAD') {
      const stripped = stripTextSuffix(rawAuthor);
      if (stripped) {
        return authorsPage.onRequestGet({ request: withPlainTextFormat(request), env, ctx, params: { author: stripped } });
      }
      return authorsPage.onRequestGet(makeContext({ author: rawAuthor }));
    }
  }

  // Standalone Starred Notes & Private Bookmarks pages (+ /nian/stars.md / /nian/stars.txt)
  if (
    pathname === '/nian/stars' ||
    pathname === '/nian/stars/index.html' ||
    pathname === '/nian/stars.md' ||
    pathname === '/nian/stars.txt'
  ) {
    if (method === 'GET' || method === 'HEAD') {
      const req = pathname.endsWith('.md') || pathname.endsWith('.txt') ? withPlainTextFormat(request) : request;
      return starsPage.renderStarsPage(req, env);
    }
  }
  if (pathname === '/nian/bookmarks' || pathname === '/nian/bookmarks/index.html') {
    if (method === 'GET' || method === 'HEAD') {
      return bookmarksPage.renderBookmarksPage(request, env);
    }
  }

  // Per-tag RSS feed: /nian/<tag>/feed.xml (exclude reserved system subpaths)
  if (pathname.startsWith('/nian/') && pathname.endsWith('/feed.xml')) {
    if (method === 'GET' || method === 'HEAD') {
      const rawTag = pathname.slice('/nian/'.length, -'/feed.xml'.length);
      if (rawTag && !rawTag.includes('/') && !isReservedSingleSlug(rawTag)) {
        let decoded = rawTag;
        try {
          decoded = decodeURIComponent(rawTag);
        } catch {
          // ignore
        }
        return feedHandler.renderRssFeed(request, env, { tag: decoded });
      }
    } else {
      return methodNotAllowed();
    }
  }

  // Dynamic Share Meta for /nian directory homepage (+ /nian.md / /nian.txt)
  if (pathname === '/nian' || pathname === '/nian/index.html' || pathname === '/nian.md' || pathname === '/nian.txt') {
    if (method === 'GET' || method === 'HEAD') {
      const req = pathname.endsWith('.md') || pathname.endsWith('.txt') ? withPlainTextFormat(request) : request;
      const tagParam = url.searchParams.get('tag');
      if (tagParam && tagParam.trim()) {
        return nianTagPage.onRequestGet({ request: req, env, ctx, params: { tag: tagParam.trim() } });
      }
      return nianTagPage.renderNianIndexPage(req, env);
    }
  }

  // Dynamic Tag Essay URL: /nian/<tag> (+ /nian/<tag>.md / /nian/<tag>.txt)
  // Guard against reserved system slugs and nested paths
  if (pathname.startsWith('/nian/') && pathname !== '/nian/index.html') {
    const rawTag = pathname.slice('/nian/'.length);
    if (rawTag && !rawTag.includes('/') && !isReservedSingleSlug(rawTag)) {
      if (method === 'GET' || method === 'HEAD') {
        const stripped = stripTextSuffix(rawTag);
        if (stripped) {
          return nianTagPage.onRequestGet({ request: withPlainTextFormat(request), env, ctx, params: { tag: stripped } });
        }
        return nianTagPage.onRequestGet(makeContext({ tag: rawTag }));
      }
    }
  }

  // Fallback to static assets
  if (env.ASSETS) {
    const assetRes = await env.ASSETS.fetch(request);
    if (
      method === 'GET' &&
      assetRes.status === 200 &&
      (pathname.startsWith('/nian/assets/emojis/') ||
        (pathname.startsWith('/nian/assets/') && url.searchParams.has('v')))
    ) {
      const headers = new Headers(assetRes.headers);
      headers.set('Cache-Control', 'public, max-age=31536000, immutable');
      return new Response(assetRes.body, {
        status: assetRes.status,
        statusText: assetRes.statusText,
        headers,
      });
    }
    return assetRes;
  }
  return new Response('Not Found', { status: 404 });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const pathname = url.pathname.replace(/\/+$/, '') || '/';
    const method = request.method.toUpperCase();

    try {
      // Fast-path static assets without hitting D1 site_settings
      if (isStaticAssetFastPath(pathname, method) && env.ASSETS) {
        const assetRes = await env.ASSETS.fetch(request);
        if (
          method === 'GET' &&
          assetRes.status === 200 &&
          (pathname.startsWith('/nian/assets/emojis/') ||
            (pathname.startsWith('/nian/assets/') && url.searchParams.has('v')) ||
            (pathname.startsWith('/assets/') && url.searchParams.has('v')))
        ) {
          const headers = new Headers(assetRes.headers);
          headers.set('Cache-Control', 'public, max-age=31536000, immutable');
          return applySecurityHeaders(
            new Response(assetRes.body, {
              status: assetRes.status,
              statusText: assetRes.statusText,
              headers,
            })
          );
        }
        return applySecurityHeaders(assetRes);
      }

      // Edge-cache immutable versioned /nian/site-assets/:key?v=<hash> responses to avoid repeated D1 base64 decodes
      const isVersionedSiteAsset =
        method === 'GET' && pathname.startsWith('/nian/site-assets/') && url.searchParams.has('v');
      if (isVersionedSiteAsset && typeof caches !== 'undefined' && caches.default) {
        const assetCacheKey = new Request(url.toString(), { method: 'GET' });
        const cachedAsset = await caches.default.match(assetCacheKey);
        if (cachedAsset) {
          const hitHeaders = new Headers(cachedAsset.headers);
          hitHeaders.set('X-Nian-Cache', 'HIT');
          return applySecurityHeaders(
            new Response(cachedAsset.body, {
              status: cachedAsset.status,
              statusText: cachedAsset.statusText,
              headers: hitHeaders,
            })
          );
        }
        const key = pathname.slice('/nian/site-assets/'.length);
        const assetRes = await siteAssetHandler.onRequestGet({
          request,
          env,
          ctx,
          params: { key },
        });
        const securedAsset = applySecurityHeaders(assetRes);
        if (
          securedAsset.status === 200 &&
          (securedAsset.headers.get('Cache-Control') || '').includes('immutable')
        ) {
          ctx.waitUntil(caches.default.put(assetCacheKey, securedAsset.clone()).catch(() => {}));
        }
        return securedAsset;
      }

      const siteSnap = await getRuntimeSiteSettings(env, { verifyCurrent: true });
      // Nested renderers must see the same privacy decision even during concurrent updates.
      env = Object.assign(Object.create(env), { [REQUEST_SITE_SETTINGS]: siteSnap });
      const isPrivateSite = siteSnap.config.privacy.siteVisibility === 'private_site';

      const canEdgeCache =
        typeof caches !== 'undefined' &&
        caches.default &&
        isAnonymousPublicCacheable(request, pathname, method, url, isPrivateSite);
      let cacheKey = null;
      if (canEdgeCache && siteSnap.publicReadRevision) {
        const revisionUrl = new URL(url);
        revisionUrl.searchParams.set('__nian_public_rev', siteSnap.publicReadRevision);
        cacheKey = new Request(revisionUrl, { method: 'GET' });
      }

      if (cacheKey) {
        const cached = await caches.default.match(cacheKey);
        if (cached) {
          const hitHeaders = new Headers(cached.headers);
          hitHeaders.set('X-Nian-Cache', 'HIT');
          hitHeaders.set('Cache-Control', getClientCacheControl(pathname));
          return applySecurityHeaders(
            new Response(cached.body, {
              status: cached.status,
              statusText: cached.statusText,
              headers: hitHeaders,
            }),
            { noindex: isNianNoindexPath(pathname) }
          );
        }
      }

      const res = await routeRequest(request, env, ctx, url, pathname, method, siteSnap);
      const secured = applySecurityHeaders(res, { noindex: isNianNoindexPath(pathname) });

      if (
        cacheKey &&
        secured.status === 200 &&
        !secured.headers.has('Set-Cookie') &&
        !(secured.headers.get('Cache-Control') || '').includes('private') &&
        (!(secured.headers.get('Cache-Control') || '').includes('no-store') ||
          isPublicReadApiPath(pathname, method))
      ) {
        const clientRes = secured.clone();
        const edgeHeaders = new Headers(secured.headers);
        edgeHeaders.set('Cache-Control', 'public, max-age=30');
        edgeHeaders.set('Vary', 'Cookie, Authorization');
        const toStore = new Response(secured.body, {
          status: secured.status,
          statusText: secured.statusText,
          headers: edgeHeaders,
        });
        ctx.waitUntil(caches.default.put(cacheKey, toStore).catch(() => {}));

        const clientHeaders = new Headers(clientRes.headers);
        clientHeaders.set('X-Nian-Cache', 'MISS');
        clientHeaders.set('Cache-Control', getClientCacheControl(pathname));
        clientHeaders.set('Vary', 'Cookie, Authorization');
        return new Response(clientRes.body, {
          status: clientRes.status,
          statusText: clientRes.statusText,
          headers: clientHeaders,
        });
      }

      return secured;
    } catch (err) {
      logServerError('worker:fetch', err, { method, pathname });
      if (err instanceof SiteSettingsUnavailable) {
        const isApi = pathname.startsWith('/nian/api/');
        return applySecurityHeaders(
          new Response(isApi ? JSON.stringify({ error: err.message }) : err.message, {
            status: 503,
            headers: {
              'Content-Type': isApi ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8',
              'Cache-Control': 'no-store',
            },
          })
        );
      }
      if (pathname.startsWith('/nian/api/')) {
        return applySecurityHeaders(
          new Response(JSON.stringify({ error: '服务暂时繁忙，请稍后再试' }), {
            status: 500,
            headers: {
              'Content-Type': 'application/json; charset=utf-8',
              'Cache-Control': 'no-store',
            },
          })
        );
      }
      return applySecurityHeaders(
        new Response('Internal Server Error', {
          status: 500,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        })
      );
    }
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(
      (async () => {
        if (!env?.DB) return;
        const scheduledTime = event?.scheduledTime || Date.now();
        try {
          const result = await runScheduledDigests(env, { scheduledTime });
          if (result?.weeklyError) {
            logServerError('worker:scheduled:weekly', result.weeklyError, { scheduledTime });
          }
          if (result?.dailyError) {
            logServerError('worker:scheduled:daily', result.dailyError, { scheduledTime });
          }
        } catch (err) {
          logServerError('worker:scheduled', err, { scheduledTime });
        }
      })()
    );
  },
};

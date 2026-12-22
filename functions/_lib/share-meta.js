import {
  getDefaultShareImage,
  getSiteDescription,
  getSiteName,
  getSiteOrigin,
} from './site-config.js';
import {
  isTableDelimiterLineServer,
  renderBootstrapMainHtml,
  renderBootstrapMarkdown,
} from './ssr-render.js';

export function getRequestedFormat(request) {
  if (!request?.url) return '';
  try {
    const raw = (new URL(request.url).searchParams.get('format') || '').trim().toLowerCase();
    if (raw === 'md' || raw === 'markdown' || raw === 'txt') return raw;
  } catch {
    // ignore
  }
  return '';
}

export function getRequestedNoteId(request) {
  if (!request?.url) return null;
  try {
    const raw = (new URL(request.url).searchParams.get('note') || '').trim();
    if (!/^\d+$/.test(raw)) return null;
    const id = Number.parseInt(raw, 10);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
  } catch {
    return null;
  }
}

export function applyFeaturedNoteMeta({
  request,
  notes,
  baseTitle,
  baseDescription,
  baseUrl,
} = {}) {
  const noteId = getRequestedNoteId(request);
  if (!noteId || !Array.isArray(notes) || !notes.length) {
    return {
      title: baseTitle,
      description: baseDescription,
      url: baseUrl,
      canonicalUrl: baseUrl,
    };
  }
  const target = notes.find((n) => Number(n?.id) === noteId);
  if (!target || target.isPublic === false) {
    return {
      title: baseTitle,
      description: baseDescription,
      url: baseUrl,
      canonicalUrl: baseUrl,
    };
  }
  const plain = stripMarkdownToPlain(target.content || '');
  const titleSnippet = truncateCaption(plain, 28);
  const descSnippet = truncateCaption(plain, 72);
  const authorPrefix = target.author?.name ? `${target.author.name}：` : '';
  const url = baseUrl.includes('?') ? `${baseUrl}&note=${noteId}` : `${baseUrl}?note=${noteId}`;
  return {
    title: titleSnippet ? `「${titleSnippet}」· ${baseTitle}` : baseTitle,
    description: descSnippet ? `${authorPrefix}${descSnippet}` : baseDescription,
    url,
    canonicalUrl: baseUrl,
  };
}

export const SITE_ORIGIN = getSiteOrigin();
export const DEFAULT_SHARE_IMAGE = getDefaultShareImage();

export function stripMarkdownToPlain(rawText) {
  return String(rawText || '')
    .replace(/\r\n?/g, '\n')
    .split(/\n+/)
    .map((line) => line.trim())
    .filter((line) => Boolean(line) && !isTableDelimiterLineServer(line))
    .map((line) =>
      line
        .replace(/^#{1,6}[ \t]+/, '')
        .replace(/[ \t]+#+$/, '')
        .replace(/^-[ \t]+/, '')
        .replace(/\\\|/g, '|')
        .replace(/^\|+|\|+$/g, '')
        .replace(/\|/g, ' ')
        .replace(/`([^`\n]+?)`/g, '$1')
        .replace(/\*\*\*([^*\n]+?)\*\*\*/g, '$1')
        .replace(/\*\*([^*\n]+?)\*\*/g, '$1')
        .replace(/(^|[^*])\*([^*\n]+?)\*(?!\*)/g, '$1$2')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter(Boolean)
    .join(' ');
}

export function truncateCaption(text, maxLen = 72) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  const chars = Array.from(clean);
  return chars.length > maxLen ? `${chars.slice(0, maxLen).join('')}…` : clean;
}

function escapeAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function serializeBootstrapJson(data) {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function applyIconRewriter(rewriter, icons) {
  if (!icons) return rewriter;
  return rewriter
    .on('link[rel="icon"][sizes="64x64"]', {
      element(el) {
        if (icons.favicon64) el.setAttribute('href', icons.favicon64);
      },
    })
    .on('link[rel="icon"][sizes="192x192"]', {
      element(el) {
        if (icons.icon192) el.setAttribute('href', icons.icon192);
      },
    })
    .on('link[rel="icon"][type="image/svg+xml"]', {
      element(el) {
        if (icons.svg) el.setAttribute('href', icons.svg);
      },
    })
    .on('link[rel="apple-touch-icon"]', {
      element(el) {
        if (icons.icon180) el.setAttribute('href', icons.icon180);
      },
    });
}

/**
 * Injects dynamic <title>, Open Graph, Schema.org itemprop, Twitter Card,
 * optional live siteConfig JSON, optional SSR bootstrap JSON, dynamic icons,
 * and WeChat first-image fallback (>=300x300 non-display:none) into an HTML Response.
 */
export function transformHtmlWithShareMeta(response, meta) {
  const siteCfg = meta?.siteConfig || null;
  const siteName = String(meta?.siteName || siteCfg?.name || getSiteName());
  const title = String(meta?.title || siteName);
  const description = String(meta?.description || siteCfg?.description || getSiteDescription());
  const image = String(meta?.image || DEFAULT_SHARE_IMAGE);
  const url = String(meta?.url || (SITE_ORIGIN ? `${SITE_ORIGIN}/nian` : '/nian'));
  const canonicalUrl = String(meta?.canonicalUrl || url);
  const type = String(meta?.type || 'website');

  const reqFormat = String(meta?.format || '').toLowerCase();
  if (reqFormat === 'md' || reqFormat === 'markdown' || reqFormat === 'txt') {
    const md = meta?.bootstrap ? renderBootstrapMarkdown(meta.bootstrap, siteCfg, url) : '';
    if (md !== null) {
      const isPrivateBlocked = Boolean(meta?.bootstrap?.privateSite);
      const status = isPrivateBlocked
        ? 401
        : typeof meta?.status === 'number'
          ? meta.status
          : 200;
      const headers = new Headers();
      headers.set('Content-Type', 'text/plain; charset=utf-8');
      if (meta?.isPrivate || isPrivateBlocked) {
        headers.set('Cache-Control', 'private, no-store');
      } else {
        headers.set('Cache-Control', 'public, max-age=0, must-revalidate');
      }
      headers.set('Vary', 'Cookie');
      return new Response(md, {
        status,
        statusText: status === 404 ? 'Not Found' : status === 401 ? 'Unauthorized' : 'OK',
        headers,
      });
    }
  }

  if (typeof HTMLRewriter === 'undefined') {
    return response;
  }

  const metaTagsList = [
    `<meta name="robots" content="noindex, nofollow, noarchive" />`,
    `<meta name="description" content="${escapeAttr(description)}" />`,
    `<meta itemprop="name" content="${escapeAttr(title)}" />`,
    `<meta itemprop="description" content="${escapeAttr(description)}" />`,
    `<meta itemprop="image" content="${escapeAttr(image)}" />`,
    `<meta property="og:type" content="${escapeAttr(type)}" />`,
    `<meta property="og:site_name" content="${escapeAttr(siteName)}" />`,
    `<meta property="og:title" content="${escapeAttr(title)}" />`,
    `<meta property="og:description" content="${escapeAttr(description)}" />`,
    `<meta property="og:image" content="${escapeAttr(image)}" />`,
    `<meta property="og:image:width" content="512" />`,
    `<meta property="og:image:height" content="512" />`,
    `<meta property="og:url" content="${escapeAttr(url)}" />`,
    `<meta name="twitter:card" content="summary" />`,
    `<meta name="twitter:title" content="${escapeAttr(title)}" />`,
    `<meta name="twitter:description" content="${escapeAttr(description)}" />`,
    `<meta name="twitter:image" content="${escapeAttr(image)}" />`,
  ];

  if (/^https?:\/\//i.test(canonicalUrl)) {
    metaTagsList.push(`<link rel="canonical" href="${escapeAttr(canonicalUrl)}" />`);
    if (meta?.bootstrap && !meta.bootstrap.privateSite && meta.bootstrap.kind !== 'bookmarks-index') {
      const txtHref = canonicalUrl.includes('?') ? `${canonicalUrl}&format=txt` : `${canonicalUrl}.txt`;
      metaTagsList.push(`<link rel="alternate" type="text/plain" href="${escapeAttr(txtHref)}" />`);
    }
  }

  if (siteCfg) {
    try {
      metaTagsList.push(
        `<script id="nian-site-config" type="application/json">${serializeBootstrapJson(siteCfg)}</script>`
      );
    } catch {
      // ignore
    }
  }

  let bootstrapScriptHtml = '';
  if (meta?.bootstrap) {
    try {
      bootstrapScriptHtml = `\n    <script id="nian-bootstrap" type="application/json">${serializeBootstrapJson(meta.bootstrap)}</script>\n  `;
    } catch {
      // ignore non-serializable payload
    }
  }
  const metaTagsHtml = metaTagsList.join('\n    ');

  const hiddenThumbHtml =
    `<div aria-hidden="true" style="position:absolute;width:0;height:0;overflow:hidden;opacity:0;pointer-events:none;">` +
    `<img src="${escapeAttr(image)}" alt="" width="300" height="300" />` +
    `</div>`;

  let ssrMainHtml = null;
  if (meta?.bootstrap) {
    try {
      ssrMainHtml = renderBootstrapMainHtml(meta.bootstrap, siteCfg);
    } catch {
      ssrMainHtml = null;
    }
  }
  const shouldAddGridShellClass = Boolean(
    ssrMainHtml &&
      meta?.bootstrap?.kind === 'nian-index' &&
      !meta.bootstrap.privateSite &&
      Array.isArray(meta.bootstrap.tags) &&
      meta.bootstrap.tags.length > 0
  );

  let hasInjectedMeta = false;
  let hasInjectedThumb = false;

  let rewriter = new HTMLRewriter()
    .on('html', {
      element(el) {
        if (siteCfg?.lang) el.setAttribute('lang', siteCfg.lang);
      },
    })
    .on('title', {
      element(el) {
        el.setInnerContent(title);
      },
    })
    .on(
      'meta[name="robots"], meta[name="description"], meta[itemprop], meta[property^="og:"], meta[name^="twitter:"], link[rel="canonical"]',
      {
        element(el) {
          el.remove();
        },
      }
    )
    .on('head', {
      element(el) {
        if (!hasInjectedMeta) {
          hasInjectedMeta = true;
          el.append(`\n    ${metaTagsHtml}\n  `, { html: true });
        }
      },
    })
    .on('body', {
      element(el) {
        if (!hasInjectedThumb) {
          hasInjectedThumb = true;
          el.prepend(hiddenThumbHtml, { html: true });
          if (bootstrapScriptHtml) {
            el.append(bootstrapScriptHtml, { html: true });
          }
        }
      },
    });

  if (shouldAddGridShellClass) {
    rewriter = rewriter.on('.garden-shell', {
      element(el) {
        const cls = el.getAttribute('class') || '';
        if (!cls.split(/\s+/).includes('is-grid-index')) {
          el.setAttribute('class', `${cls} is-grid-index`.trim());
        }
      },
    });
  }

  if (ssrMainHtml) {
    rewriter = rewriter.on('main#app', {
      element(el) {
        el.setInnerContent(ssrMainHtml, { html: true });
      },
    });
  }

  if (siteCfg?.icons) {
    rewriter = applyIconRewriter(rewriter, siteCfg.icons);
  }

  // Also replace pre-built skeleton logo SVG when admin switched to text or uploaded custom logo image
  if (siteCfg?.logo?.mode === 'text' || (siteCfg?.logo?.mode === 'image' && siteCfg?.logo?.imageUrl)) {
    const logoMarkup =
      siteCfg.logo.mode === 'image' && siteCfg.logo.imageUrl
        ? `<img class="site-logo-img${siteCfg.logo.invertInDark ? ' is-invert-dark' : ''}" src="${escapeAttr(siteCfg.logo.imageUrl)}" alt="${escapeAttr(siteName)}" />`
        : `<span class="site-logo-text">${escapeAttr(siteName)}</span>`;
    rewriter = rewriter.on('h1.index-title, h1.index-title--logo, h1.login-title--logo', {
      element(el) {
        el.setAttribute('aria-label', siteName);
        el.setInnerContent(logoMarkup, { html: true });
      },
    });
  }

  const transformed = rewriter.transform(response);

  const headers = new Headers(transformed.headers);
  headers.set('Content-Type', 'text/html; charset=utf-8');
  if (meta?.isPrivate) {
    headers.set('Cache-Control', 'private, no-store');
    headers.set('Vary', 'Cookie');
  } else {
    headers.set('Cache-Control', 'public, max-age=0, must-revalidate');
    headers.set('Vary', 'Cookie');
  }
  const status = typeof meta?.status === 'number' ? meta.status : transformed.status;
  return new Response(transformed.body, {
    status,
    statusText: status === 404 ? 'Not Found' : transformed.statusText,
    headers,
  });
}

/**
 * Lightweight dynamic site-config & icon injector for /write/ and /write/settings/ shells.
 */
export function transformAppShellHtml(response, { siteConfig, title, description, image, url } = {}) {
  if (typeof HTMLRewriter === 'undefined' || !siteConfig) {
    return response;
  }

  const siteName = String(siteConfig.name || getSiteName());
  const effectiveTitle = String(title || siteName);
  let hasInjectedCfg = false;
  const cfgScript = `<meta name="robots" content="noindex, nofollow, noarchive" />\n    <script id="nian-site-config" type="application/json">${serializeBootstrapJson(siteConfig)}</script>`;

  let rewriter = new HTMLRewriter()
    .on('html', {
      element(el) {
        if (siteConfig.lang) el.setAttribute('lang', siteConfig.lang);
      },
    })
    .on('title', {
      element(el) {
        el.setInnerContent(effectiveTitle);
      },
    })
    .on('meta[name="apple-mobile-web-app-title"]', {
      element(el) {
        el.setAttribute('content', siteConfig.shortName || siteName);
      },
    })
    .on('meta[property="og:site_name"]', {
      element(el) {
        el.setAttribute('content', siteName);
      },
    })
    .on('meta[property="og:title"], meta[itemprop="name"]', {
      element(el) {
        el.setAttribute('content', effectiveTitle);
      },
    })
    .on('meta[name="description"], meta[property="og:description"], meta[itemprop="description"]', {
      element(el) {
        if (description) el.setAttribute('content', description);
      },
    })
    .on('meta[property="og:image"], meta[itemprop="image"]', {
      element(el) {
        if (image) el.setAttribute('content', image);
      },
    })
    .on('meta[property="og:url"]', {
      element(el) {
        if (url) el.setAttribute('content', url);
      },
    })
    .on('head', {
      element(el) {
        if (!hasInjectedCfg) {
          hasInjectedCfg = true;
          el.append(`\n    ${cfgScript}\n  `, { html: true });
        }
      },
    });

  if (siteConfig.icons) {
    rewriter = applyIconRewriter(rewriter, siteConfig.icons);
  }

  if (siteConfig.logo?.mode === 'text' || (siteConfig.logo?.mode === 'image' && siteConfig.logo?.imageUrl)) {
    const logoMarkup =
      siteConfig.logo.mode === 'image' && siteConfig.logo.imageUrl
        ? `<img class="site-logo-img${siteConfig.logo.invertInDark ? ' is-invert-dark' : ''}" src="${escapeAttr(siteConfig.logo.imageUrl)}" alt="${escapeAttr(siteName)}" />`
        : `<span class="site-logo-text">${escapeAttr(siteName)}</span>`;
    rewriter = rewriter.on('h1.index-title, h1.index-title--logo, h1.login-title--logo', {
      element(el) {
        el.setAttribute('aria-label', siteName);
        el.setInnerContent(logoMarkup, { html: true });
      },
    });
  }

  const transformed = rewriter.transform(response);
  const headers = new Headers(transformed.headers);
  headers.set('Content-Type', 'text/html; charset=utf-8');
  headers.set('Cache-Control', 'public, max-age=0, must-revalidate');
  return new Response(transformed.body, {
    status: transformed.status,
    statusText: transformed.statusText,
    headers,
  });
}

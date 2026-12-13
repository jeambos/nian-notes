import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SITE_CONFIG } from '../functions/_lib/site-config.js';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const NIAN_DIR = path.resolve(SCRIPT_DIR, '..');
const PARENT_DIR = path.resolve(NIAN_DIR, '..');
const isLandingMode =
  SITE_CONFIG.routing.rootMode === 'landing' &&
  fs.existsSync(path.join(PARENT_DIR, 'index.html')) &&
  fs.existsSync(path.join(PARENT_DIR, 'wrangler.jsonc'));
const DEPLOY_ROOT = isLandingMode ? PARENT_DIR : NIAN_DIR;
const OUT_DIR = path.join(DEPLOY_ROOT, '.deploy_dist');
const OUT_NIAN_DIR = path.join(OUT_DIR, 'nian');

function escapeHtmlAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function resolveAbsoluteUrl(origin, pathname) {
  const clean = String(pathname || '').trim();
  if (!clean) return '';
  if (/^https?:\/\//i.test(clean)) return clean;
  const normalized = clean.startsWith('/') ? clean : `/${clean}`;
  return origin ? `${origin}${normalized}` : normalized;
}

function buildPublicFrontendConfigModule(cfg) {
  const publicCfg = {
    rev: 0,
    name: cfg.site.name,
    shortName: cfg.site.shortName,
    writeTitle: cfg.site.writeTitle,
    lang: cfg.site.lang,
    description: cfg.site.description,
    writeDescription: cfg.site.writeDescription,
    pwaDescription: cfg.site.pwaDescription,
    origin: cfg.site.origin,
    hostDisplay: cfg.site.hostDisplay,
    domainDisplay: cfg.site.domainDisplay,
    logo: {
      mode: cfg.site.logo.mode,
      customSvg: cfg.site.logo.customSvg,
      imageUrl: cfg.site.logo.imageUrl || '',
      invertInDark: Boolean(cfg.site.logo.invertInDark),
    },
    shareImage: cfg.site.shareImage,
    icons: cfg.site.icons,
    timezone: {
      offsetMinutes: cfg.timezone.offsetMinutes,
      iana: cfg.timezone.iana,
      label: cfg.timezone.label,
    },
    features: {
      ambientHeader: cfg.features.ambientHeader,
      emojiStyle: cfg.features.emojiStyle,
      defaultEmojiSlots: cfg.features.defaultEmojiSlots,
      customEmojiImages: cfg.features.customEmojiImages,
      emojiOverrides: cfg.features.emojiOverrides,
    },
    guestBanner: cfg.guestBanner,
    footer: cfg.footer,
    privacy: cfg.privacy,
    auth: {
      maxUsers: cfg.auth.maxUsers,
      allowColorReuse: cfg.auth.allowColorReuse,
      registrationMode: cfg.auth.registrationMode,
      defaultIsolation: cfg.auth.defaultIsolation,
    },
    login: cfg.login,
    setup: {
      usernamePlaceholder: cfg.setup.usernamePlaceholder,
    },
    routing: {
      rootMode: cfg.routing.rootMode,
    },
  };

  return `// Auto-generated from nian/site.config.js by nian/scripts/prepare-deploy.mjs — DO NOT EDIT DIRECTLY.
// Public frontend site configuration (hydrates synchronously from Worker-injected #nian-site-config).

const BUILD_DEFAULT_CONFIG = ${JSON.stringify(publicCfg, null, 2)};
const RUNTIME_STORAGE_KEY = 'nian_site_runtime_v1';

const REPLACE_MAP_KEYS = new Set(['customEmojiImages', 'emojiOverrides']);

function mergeShallowDeep(base, patch) {
  if (!patch || typeof patch !== 'object') return base;
  const out = { ...base };
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    if (
      !REPLACE_MAP_KEYS.has(k) &&
      v &&
      typeof v === 'object' &&
      !Array.isArray(v) &&
      out[k] &&
      typeof out[k] === 'object' &&
      !Array.isArray(out[k])
    ) {
      out[k] = mergeShallowDeep(out[k], v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

function loadRuntimeConfig() {
  let domCfg = null;
  if (typeof document !== 'undefined') {
    const el = document.getElementById('nian-site-config');
    if (el && el.textContent) {
      try {
        const parsed = JSON.parse(el.textContent);
        if (parsed && typeof parsed === 'object') domCfg = parsed;
      } catch {}
    }
  }
  let storedCfg = null;
  if (typeof localStorage !== 'undefined') {
    try {
      const cached = localStorage.getItem(RUNTIME_STORAGE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed && typeof parsed === 'object') storedCfg = parsed;
      }
    } catch {}
  }

  const domRev = Number(domCfg?.rev || 0);
  const storedRev = Number(storedCfg?.rev || 0);

  if (domCfg && (!storedCfg || domRev >= storedRev)) {
    try {
      localStorage.setItem(RUNTIME_STORAGE_KEY, JSON.stringify(domCfg));
    } catch {}
    return mergeShallowDeep(BUILD_DEFAULT_CONFIG, domCfg);
  }
  if (storedCfg) {
    return mergeShallowDeep(BUILD_DEFAULT_CONFIG, storedCfg);
  }
  return BUILD_DEFAULT_CONFIG;
}

export const SITE_CONFIG = loadRuntimeConfig();

export function cacheRuntimeSiteConfig(nextCfg) {
  if (!nextCfg || typeof nextCfg !== 'object') return;
  try {
    localStorage.setItem(RUNTIME_STORAGE_KEY, JSON.stringify(nextCfg));
  } catch {}
}

export const SITE_NAME = SITE_CONFIG.name || '念';
export const SITE_SHORT_NAME = SITE_CONFIG.shortName || SITE_NAME;
export const SITE_DESCRIPTION = SITE_CONFIG.description || '一册随时间自然生长的极简纯文字思考笔记。';
export const SITE_TZ_OFFSET_MINUTES = Number.isFinite(Number(SITE_CONFIG.timezone?.offsetMinutes))
  ? Number(SITE_CONFIG.timezone.offsetMinutes)
  : 480;
export const SITE_TZ_OFFSET_MS = SITE_TZ_OFFSET_MINUTES * 60 * 1000;
export const SITE_TZ_LABEL = SITE_CONFIG.timezone?.label || 'UTC+8';

export function getSiteOrigin() {
  if (typeof window !== 'undefined' && window.location?.origin) {
    const loc = window.location;
    if (SITE_CONFIG.origin) {
      try {
        const cfgHost = new URL(SITE_CONFIG.origin).hostname;
        if (loc.hostname === cfgHost) return loc.origin;
      } catch {
        // ignore
      }
    }
    return loc.origin;
  }
  return SITE_CONFIG.origin || '';
}

export function getDefaultShareImageUrl() {
  const img = SITE_CONFIG.shareImage || '/nian/assets/icons/nian-icon-512.png';
  if (/^https?:\\/\\//i.test(img)) return img;
  const origin = getSiteOrigin();
  const normalizedPath = img.startsWith('/') ? img : \`/\${img}\`;
  return origin ? \`\${origin}\${normalizedPath}\` : normalizedPath;
}

export function formatPageTitle(prefix = '') {
  const clean = String(prefix || '').trim();
  return clean ? \`\${clean} · \${SITE_NAME}\` : SITE_NAME;
}

export function formatSiteCaption(text = '') {
  const clean = String(text || '').trim();
  return clean ? \`\${clean} · \${SITE_NAME}\` : SITE_NAME;
}
`;
}

// 1. Sync public frontend site-config.js from nian/site.config.js
const frontendConfigPath = path.join(NIAN_DIR, 'assets', 'garden', 'site-config.js');
const generatedFrontendConfig = buildPublicFrontendConfigModule(SITE_CONFIG);
const prevFrontendConfig = fs.existsSync(frontendConfigPath)
  ? fs.readFileSync(frontendConfigPath, 'utf8')
  : '';
if (prevFrontendConfig !== generatedFrontendConfig) {
  fs.writeFileSync(frontendConfigPath, generatedFrontendConfig, 'utf8');
}

// 2. Verify version metadata consistency across nian/assets/garden/version.json, nian/assets/garden/write.js, and nian/sw.js
const versionMeta = JSON.parse(
  fs.readFileSync(path.join(NIAN_DIR, 'assets', 'garden', 'version.json'), 'utf8')
);
const writeJs = fs.readFileSync(path.join(NIAN_DIR, 'assets', 'garden', 'write.js'), 'utf8');
const swJs = fs.readFileSync(path.join(NIAN_DIR, 'sw.js'), 'utf8');

const writeVerMatch = writeJs.match(/const\s+APP_VERSION\s*=\s*['"]([^'"]+)['"]/);
const swVerMatch = swJs.match(/const\s+CACHE_VERSION\s*=\s*['"]([^'"]+)['"]/);

if (!writeVerMatch || writeVerMatch[1] !== versionMeta.version) {
  throw new Error(
    `Version mismatch: nian/assets/garden/version.json (${versionMeta.version}) !== nian/assets/garden/write.js APP_VERSION (${writeVerMatch?.[1] || 'missing'})`
  );
}
if (!swVerMatch || swVerMatch[1] !== versionMeta.cacheVersion) {
  throw new Error(
    `Cache version mismatch: nian/assets/garden/version.json (${versionMeta.cacheVersion}) !== nian/sw.js CACHE_VERSION (${swVerMatch?.[1] || 'missing'})`
  );
}

// 3. Copy clean public static assets into .deploy_dist/
fs.rmSync(OUT_DIR, { recursive: true, force: true });
fs.mkdirSync(OUT_NIAN_DIR, { recursive: true });

// 3a. Landing page assets at root (only when running in landing mode alongside parent index.html)
if (isLandingMode) {
  for (const entry of ['index.html', 'favicon.ico', 'sw.js', 'assets']) {
    const src = path.join(PARENT_DIR, entry);
    const dst = path.join(OUT_DIR, entry);
    if (!fs.existsSync(src)) continue;
    fs.cpSync(src, dst, {
      recursive: true,
      filter: (itemPath) => {
        const rel = path.relative(PARENT_DIR, itemPath).replace(/\\/g, '/');
        if (rel === 'assets/sass' || rel.startsWith('assets/sass/')) return false;
        return true;
      },
    });
  }
}

// 3b. All Nian public static assets strictly under .deploy_dist/nian/
const NIAN_PUBLIC_INCLUDE = ['index.html', 'dates', 'authors', 'stars', 'bookmarks', 'write', 'sw.js', 'assets'];
for (const entry of NIAN_PUBLIC_INCLUDE) {
  const src = path.join(NIAN_DIR, entry);
  const dst = path.join(OUT_NIAN_DIR, entry);
  if (!fs.existsSync(src)) continue;
  fs.cpSync(src, dst, {
    recursive: true,
    filter: (itemPath) => {
      const rel = path.relative(NIAN_DIR, itemPath).replace(/\\/g, '/');
      if (rel === 'assets/icons/garden-app-icon.svg') return false;
      if (
        (rel === 'assets/emojis' || rel.startsWith('assets/emojis/')) &&
        SITE_CONFIG.features.emojiStyle !== 'custom' &&
        Object.keys(SITE_CONFIG.features.customEmojiImages || {}).length === 0
      ) {
        return false;
      }
      return true;
    },
  });
}

// 4. Stamp site.config.js values into .deploy_dist/nian/write/manifest.webmanifest
const manifestPath = path.join(OUT_NIAN_DIR, 'write', 'manifest.webmanifest');
if (fs.existsSync(manifestPath)) {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  manifest.name = SITE_CONFIG.site.name;
  manifest.short_name = SITE_CONFIG.site.shortName;
  manifest.description = SITE_CONFIG.site.pwaDescription;
  manifest.id = '/nian/write/';
  manifest.start_url = '/nian/write/';
  manifest.scope = '/nian/';
  manifest.icons = [
    {
      src: SITE_CONFIG.site.icons.icon192,
      sizes: '192x192',
      type: 'image/png',
      purpose: 'any',
    },
    {
      src: SITE_CONFIG.site.icons.desktop512,
      sizes: '512x512',
      type: 'image/png',
      purpose: 'any',
    },
    {
      src: SITE_CONFIG.site.icons.icon512,
      sizes: '512x512',
      type: 'image/png',
      purpose: 'maskable',
    },
  ];
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
}

// 5. Apply site.config.js metadata, icons, logo & placeholder onto .deploy_dist/nian/ HTML pages
const siteNameEsc = escapeHtmlAttr(SITE_CONFIG.site.name);
const writeTitleEsc = escapeHtmlAttr(SITE_CONFIG.site.writeTitle);
const siteDescEsc = escapeHtmlAttr(SITE_CONFIG.site.description);
const writeDescEsc = escapeHtmlAttr(SITE_CONFIG.site.writeDescription);
const shareImgAbs = escapeHtmlAttr(
  resolveAbsoluteUrl(SITE_CONFIG.site.origin, SITE_CONFIG.site.shareImage)
);
const customLogoHtml =
  SITE_CONFIG.site.logo.customSvg
    ? SITE_CONFIG.site.logo.customSvg
    : SITE_CONFIG.site.logo.mode === 'text'
      ? `<span class="site-logo-text">${siteNameEsc}</span>`
      : '';

function applySiteConfigToAppHtml(html, pagePath) {
  let out = html;
  const pageUrlAbs = escapeHtmlAttr(resolveAbsoluteUrl(SITE_CONFIG.site.origin, pagePath));

  // <html lang="...">
  out = out.replace(/<html\s+lang="[^"]*"/i, `<html lang="${escapeHtmlAttr(SITE_CONFIG.site.lang)}"`);

  // Share image & page canonical og:url
  out = out.replace(
    /(<meta\s+(?:itemprop="image"|property="og:image")\s+content=")[^"]*(")/g,
    `$1${shareImgAbs}$2`
  );
  out = out.replace(
    /(<meta\s+property="og:url"\s+content=")[^"]*(")/g,
    `$1${pageUrlAbs}$2`
  );
  out = out.replace(
    /(<img\s+src=")\/nian\/assets\/icons\/nian-icon-512\.png("\s+alt=""\s+width="300"\s+height="300")/g,
    `$1${shareImgAbs}$2`
  );

  // Site name & descriptions in head/body when customized
  out = out.replace(
    /(<meta\s+property="og:site_name"\s+content=")[^"]*(")/g,
    `$1${siteNameEsc}$2`
  );
  out = out.replace(
    /(<meta\s+name="apple-mobile-web-app-title"\s+content=")[^"]*(")/g,
    `$1${escapeHtmlAttr(SITE_CONFIG.site.shortName)}$2`
  );

  if (SITE_CONFIG.site.name !== '念') {
    out = out
      .replace(/<title>念<\/title>/g, `<title>${siteNameEsc}</title>`)
      .replace(/<title>([^<]+) · 念<\/title>/g, `<title>$1 · ${siteNameEsc}</title>`)
      .replace(/(content=")念(")/g, `$1${siteNameEsc}$2`)
      .replace(/(content="[^"]*?) · 念(")/g, `$1 · ${siteNameEsc}$2`)
      .replace(/aria-label="念"/g, `aria-label="${siteNameEsc}"`)
      .replace(/开启「念」/g, `开启「${siteNameEsc}」`)
      .replace(/加入「念」/g, `加入「${siteNameEsc}」`)
      .replace(/已收进「念」/g, `已收进「${siteNameEsc}」`)
      .replace(/欢迎来到「念」/g, `欢迎来到「${siteNameEsc}」`)
      .replace(/导入「念」导出的 JSON 备份文件/g, `导入「${siteNameEsc}」导出的 JSON 备份文件`);
  }

  if (pagePath === '/nian/write/') {
    if (SITE_CONFIG.site.writeTitle !== '写') {
      out = out
        .replace(/<title>写<\/title>/g, `<title>${writeTitleEsc}</title>`)
        .replace(/(content=")写 · /g, `$1${writeTitleEsc} · `);
    }
    out = out.replace(
      /(<meta\s+(?:name|itemprop|property)="(?:description|og:description)"\s+content=")[^"]*(")/g,
      `$1${writeDescEsc}$2`
    );
    out = out.replace(
      /(id="setup-username"\s+type="text"\s+placeholder=")[^"]*(")/,
      `$1${escapeHtmlAttr(SITE_CONFIG.setup.usernamePlaceholder)}$2`
    );
  } else if (pagePath === '/nian') {
    out = out.replace(
      /(<meta\s+(?:name|itemprop|property)="(?:description|og:description)"\s+content=")[^"]*(")/g,
      `$1${siteDescEsc}$2`
    );
  }

  // Custom icons
  out = out
    .replace(/href="\/nian\/assets\/icons\/nian-favicon-64\.png"/g, `href="${escapeHtmlAttr(SITE_CONFIG.site.icons.favicon64)}"`)
    .replace(/href="\/nian\/assets\/icons\/nian-icon-192\.png"/g, `href="${escapeHtmlAttr(SITE_CONFIG.site.icons.icon192)}"`)
    .replace(/href="\/nian\/assets\/icons\/nian-icon-180\.png"/g, `href="${escapeHtmlAttr(SITE_CONFIG.site.icons.icon180)}"`)
    .replace(/href="\/nian\/assets\/icons\/nian-icon\.svg"/g, `href="${escapeHtmlAttr(SITE_CONFIG.site.icons.svg)}"`);

  // Optional text or custom SVG logo replacement in pre-built HTML skeletons & login header
  if (customLogoHtml) {
    out = out.replace(/<svg\s+class="nian-logo-svg"[\s\S]*?<\/svg>/g, customLogoHtml);
  }

  return out;
}

const APP_HTML_PAGES = [
  { rel: 'index.html', pagePath: '/nian', stampCacheBust: true },
  { rel: path.join('dates', 'index.html'), pagePath: '/nian/dates', stampCacheBust: true },
  { rel: path.join('authors', 'index.html'), pagePath: '/nian/authors', stampCacheBust: true },
  { rel: path.join('stars', 'index.html'), pagePath: '/nian/stars', stampCacheBust: true },
  { rel: path.join('bookmarks', 'index.html'), pagePath: '/nian/bookmarks', stampCacheBust: true },
  { rel: path.join('write', 'settings', 'index.html'), pagePath: '/nian/write/settings/', stampCacheBust: true },
  { rel: path.join('write', 'index.html'), pagePath: '/nian/write/', stampCacheBust: true },
];

// 6. Stamp ?v=<version> cache-busting query onto all app HTML pages (including /nian/write/, matched by .deploy_dist/nian/sw.js)
// so browsers, Cloudflare edge, and Service Worker all share ONE exact versioned ES module graph with zero duplicates.
const vTag = encodeURIComponent(versionMeta.version);
const rootIndexHtml = path.join(OUT_DIR, 'index.html');
if (isLandingMode && fs.existsSync(rootIndexHtml)) {
  let html = fs.readFileSync(rootIndexHtml, 'utf8');
  html = html.replace(
    /(assets\/css\/main\.css|\/assets\/icons\/site-(?:favicon-64|icon-180)\.png|\/favicon\.ico)(?:\?v=[^"']+)?/g,
    `$1?v=${vTag}`
  );
  fs.writeFileSync(rootIndexHtml, html, 'utf8');
}

for (const item of APP_HTML_PAGES) {
  const targetHtml = path.join(OUT_NIAN_DIR, item.rel);
  if (!fs.existsSync(targetHtml)) continue;
  let html = fs.readFileSync(targetHtml, 'utf8');
  html = applySiteConfigToAppHtml(html, item.pagePath);
  if (item.stampCacheBust) {
    html = html.replace(
      /(\/nian\/assets\/garden\/(?:garden|dates|authors|stars|bookmarks|settings|write)\.(?:css|js)|\/nian\/assets\/icons\/nian-(?:favicon-64\.png|icon-180\.png|icon-192\.png|icon\.svg))(?:\?v=[^"']+)?/g,
      `$1?v=${vTag}`
    );
  }
  fs.writeFileSync(targetHtml, html, 'utf8');
}

// 7. Stamp ?v=<version> uniformly across ALL ES module imports in .deploy_dist/nian/assets/garden/*.js
// AND align .deploy_dist/nian/sw.js WRITE_SHELL_ASSETS to those exact versioned URLs so /nian/write/ stays 100% offline & 0ms.
for (const relJs of [
  path.join('assets', 'garden', 'garden.js'),
  path.join('assets', 'garden', 'dates.js'),
  path.join('assets', 'garden', 'authors.js'),
  path.join('assets', 'garden', 'stars.js'),
  path.join('assets', 'garden', 'bookmarks.js'),
  path.join('assets', 'garden', 'collection-page.js'),
  path.join('assets', 'garden', 'settings.js'),
  path.join('assets', 'garden', 'settings-admin.js'),
  path.join('assets', 'garden', 'reading-shared.js'),
  path.join('assets', 'garden', 'write.js'),
  path.join('assets', 'garden', 'markdown.js'),
  path.join('assets', 'garden', 'wechat.js'),
]) {
  const targetJs = path.join(OUT_NIAN_DIR, relJs);
  if (!fs.existsSync(targetJs)) continue;
  let js = fs.readFileSync(targetJs, 'utf8');
  js = js.replace(
    /(['"])\.\/(reading-shared|collection-page|markdown|colors|wechat|site-config|emoji-catalog|settings-admin)\.js(?:\?v=[^'"]+)?\1/g,
    `$1./$2.js?v=${vTag}$1`
  );
  fs.writeFileSync(targetJs, js, 'utf8');
}

const distSwPath = path.join(OUT_NIAN_DIR, 'sw.js');
if (fs.existsSync(distSwPath)) {
  let distSw = fs.readFileSync(distSwPath, 'utf8');
  distSw = distSw.replace(
    /(const\s+WRITE_SHELL_ASSETS\s*=\s*\[)([\s\S]*?)(\];)/,
    (_, head, body, tail) =>
      head +
      body.replace(
        /('\/nian\/assets\/garden\/(?:write\.css|write\.js|markdown\.js|colors\.js|wechat\.js|site-config\.js|emoji-catalog\.js))'/g,
        `$1?v=${vTag}'`
      ) +
      tail
  );
  fs.writeFileSync(distSwPath, distSw, 'utf8');
}

console.log(
  `Prepared clean static assets in ${OUT_DIR} (v${versionMeta.version} / ${versionMeta.cacheVersion}, site="${SITE_CONFIG.site.name}", rootMode="${SITE_CONFIG.routing.rootMode}")`
);

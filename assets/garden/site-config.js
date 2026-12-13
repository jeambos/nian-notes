// Auto-generated from nian/site.config.js by nian/scripts/prepare-deploy.mjs — DO NOT EDIT DIRECTLY.
// Public frontend site configuration (hydrates synchronously from Worker-injected #nian-site-config).

const BUILD_DEFAULT_CONFIG = {
  "rev": 0,
  "name": "念",
  "shortName": "念",
  "writeTitle": "写",
  "lang": "zh-CN",
  "description": "一册随时间自然生长的极简纯文字思考笔记。",
  "writeDescription": "随时落笔的一页空白圆点纸 · 念",
  "pwaDescription": "随时随地记录无干扰的新思考",
  "origin": "",
  "hostDisplay": "",
  "domainDisplay": "",
  "logo": {
    "mode": "nian-svg",
    "customSvg": "",
    "imageUrl": "",
    "invertInDark": false
  },
  "shareImage": "/nian/assets/icons/nian-icon-512.png",
  "icons": {
    "favicon64": "/nian/assets/icons/nian-favicon-64.png",
    "icon180": "/nian/assets/icons/nian-icon-180.png",
    "icon192": "/nian/assets/icons/nian-icon-192.png",
    "icon512": "/nian/assets/icons/nian-icon-512.png",
    "desktop512": "/nian/assets/icons/nian-desktop-512.png",
    "splash512": "/nian/assets/icons/nian-splash-512.png",
    "svg": "/nian/assets/icons/nian-icon.svg"
  },
  "timezone": {
    "offsetMinutes": 480,
    "iana": "Asia/Shanghai",
    "label": "UTC+8"
  },
  "features": {
    "ambientHeader": true,
    "emojiStyle": "ink-wash",
    "defaultEmojiSlots": [
      "hug",
      "kiss",
      "pleading",
      "sob",
      "sigh",
      "shy",
      "heart",
      "broken-heart",
      "grin"
    ],
    "customEmojiImages": {},
    "emojiOverrides": {}
  },
  "guestBanner": {
    "enabled": true,
    "title": "落笔 · 进入写作",
    "description": "如果你是本站作者，可由此进入空白纸页记录此刻的想法。",
    "href": "/nian/write/?new=1"
  },
  "footer": {
    "showHomeLink": "auto",
    "homeLinkText": "回到全站首页",
    "homeLinkUrl": "/",
    "customText": ""
  },
  "privacy": {
    "siteVisibility": "public_plaza",
    "defaultTagPublic": true
  },
  "auth": {
    "maxUsers": 12,
    "allowColorReuse": false,
    "registrationMode": "closed",
    "defaultIsolation": true
  },
  "login": {
    "showAuthorPicker": true
  },
  "setup": {
    "usernamePlaceholder": "登录账号（如 admin）"
  },
  "routing": {
    "rootMode": "nian"
  }
};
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
  if (/^https?:\/\//i.test(img)) return img;
  const origin = getSiteOrigin();
  const normalizedPath = img.startsWith('/') ? img : `/${img}`;
  return origin ? `${origin}${normalizedPath}` : normalizedPath;
}

export function formatPageTitle(prefix = '') {
  const clean = String(prefix || '').trim();
  return clean ? `${clean} · ${SITE_NAME}` : SITE_NAME;
}

export function formatSiteCaption(text = '') {
  const clean = String(text || '').trim();
  return clean ? `${clean} · ${SITE_NAME}` : SITE_NAME;
}

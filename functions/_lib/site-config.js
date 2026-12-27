import rawSiteConfig from '../../site.config.js';
import { DEFAULT_NINE_EMOJI_IDS, EMOJI_PRESET_MAP } from '../../assets/garden/emoji-catalog.js';

const DEFAULT_ICONS = {
  favicon64: '/nian/assets/icons/nian-favicon-64.png',
  icon180: '/nian/assets/icons/nian-icon-180.png',
  icon192: '/nian/assets/icons/nian-icon-192.png',
  icon512: '/nian/assets/icons/nian-icon-512.png',
  desktop512: '/nian/assets/icons/nian-desktop-512.png',
  splash512: '/nian/assets/icons/nian-splash-512.png',
  svg: '/nian/assets/icons/nian-icon.svg',
};

function cleanStr(val, fallback = '') {
  return typeof val === 'string' && val.trim() ? val.trim() : fallback;
}

function cleanSafeHref(val, fallback = '/') {
  const s = cleanStr(val, '');
  if (!s) return fallback;
  if ((s.startsWith('/') && !s.startsWith('//')) || /^https?:\/\//i.test(s)) {
    return s;
  }
  return fallback;
}

function normalizeOrigin(raw) {
  const s = cleanStr(raw, '');
  if (!s) return '';
  try {
    const u = new URL(s);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    return u.origin;
  } catch {
    return s.replace(/\/+$/, '');
  }
}

function normalizeOffsetMinutes(val, fallback = 480) {
  const num = Number(val);
  if (Number.isFinite(num) && num >= -720 && num <= 840) {
    return Math.round(num);
  }
  return fallback;
}

function formatUtcOffsetLabel(offsetMinutes) {
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMinutes);
  const hh = Math.floor(abs / 60);
  const mm = abs % 60;
  return mm ? `UTC${sign}${hh}:${String(mm).padStart(2, '0')}` : `UTC${sign}${hh}`;
}

export function normalizeEmojiSlots(rawList, fallback = DEFAULT_NINE_EMOJI_IDS) {
  const list = Array.isArray(rawList) ? rawList : [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const id = String(item || '').trim();
    if (!id || seen.has(id) || !EMOJI_PRESET_MAP.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= 9) break;
  }
  if (!out.length) {
    return [...fallback];
  }
  return out;
}

function normalizeEmojiOverrides(rawMap) {
  const out = {};
  if (!rawMap || typeof rawMap !== 'object') return out;
  for (const [id, entry] of Object.entries(rawMap)) {
    if (!EMOJI_PRESET_MAP.has(id) || !entry || typeof entry !== 'object') continue;
    const item = {};
    if (typeof entry.label === 'string' && entry.label.trim()) {
      item.label = entry.label.trim().slice(0, 12);
    }
    if (typeof entry.emoji === 'string' && entry.emoji.trim()) {
      item.emoji = entry.emoji.trim().slice(0, 16);
    }
    if (Array.isArray(entry.aliases)) {
      item.aliases = entry.aliases
        .map((a) => String(a || '').trim().slice(0, 16))
        .filter(Boolean)
        .slice(0, 5);
    }
    if (Object.keys(item).length) {
      out[id] = item;
    }
  }
  return out;
}

function normalizeCustomEmojiImages(rawMap) {
  const out = {};
  if (!rawMap || typeof rawMap !== 'object') return out;
  for (const [id, url] of Object.entries(rawMap)) {
    if (!EMOJI_PRESET_MAP.has(id)) continue;
    const clean = cleanStr(url, '');
    if (clean) out[id] = clean;
  }
  return out;
}

export function normalizeSiteConfig(raw = {}) {
  const site = raw?.site || {};
  const tz = raw?.timezone || {};
  const routing = raw?.routing || {};
  const features = raw?.features || {};
  const guestBanner = raw?.guestBanner || {};
  const footer = raw?.footer || {};
  const privacy = raw?.privacy || {};
  const email = raw?.email || {};
  const digest = raw?.digest || {};
  const auth = raw?.auth || {};
  const login = raw?.login || {};
  const setup = raw?.setup || {};
  const database = raw?.database || {};

  const name = cleanStr(site.name, '念');
  const shortName = cleanStr(site.shortName, name);
  const writeTitle = cleanStr(site.writeTitle, '写');
  const lang = cleanStr(site.lang, 'zh-CN');
  const description = cleanStr(site.description, '一册随时间自然生长的极简纯文字思考笔记。');
  const writeDescription = cleanStr(site.writeDescription, `随时落笔的一页空白圆点纸 · ${name}`);
  const pwaDescription = cleanStr(site.pwaDescription, '随时随地记录无干扰的新思考');
  const origin = normalizeOrigin(site.origin);
  const hostDisplay = cleanStr(site.hostDisplay, '');
  const domainDisplay = cleanStr(site.domainDisplay, '');
  const logoMode = ['nian-svg', 'text', 'image'].includes(site.logo?.mode)
    ? site.logo.mode
    : 'nian-svg';
  const customSvg = typeof site.logo?.customSvg === 'string' ? site.logo.customSvg.trim() : '';
  const logoImageUrl = cleanStr(site.logo?.imageUrl, '');
  const invertInDark = Boolean(site.logo?.invertInDark);

  const icons = {
    favicon64: cleanStr(site.icons?.favicon64, DEFAULT_ICONS.favicon64),
    icon180: cleanStr(site.icons?.icon180, DEFAULT_ICONS.icon180),
    icon192: cleanStr(site.icons?.icon192, DEFAULT_ICONS.icon192),
    icon512: cleanStr(site.icons?.icon512, DEFAULT_ICONS.icon512),
    desktop512: cleanStr(site.icons?.desktop512, DEFAULT_ICONS.desktop512),
    splash512: cleanStr(site.icons?.splash512, DEFAULT_ICONS.splash512),
    svg: cleanStr(site.icons?.svg, DEFAULT_ICONS.svg),
  };
  const shareImage = cleanStr(site.shareImage, icons.icon512);

  const offsetMinutes = normalizeOffsetMinutes(tz.offsetMinutes, 480);
  const iana = cleanStr(tz.iana, offsetMinutes === 480 ? 'Asia/Shanghai' : 'UTC');
  const label = cleanStr(tz.label, formatUtcOffsetLabel(offsetMinutes));

  const emojiStyle = ['custom', 'ink-wash', 'ink-line', 'native', 'off'].includes(features.emojiStyle)
    ? features.emojiStyle
    : 'ink-wash';

  const maxUsersNum = Number.parseInt(String(auth.maxUsers ?? 12), 10);
  const maxUsers = Number.isFinite(maxUsersNum) && maxUsersNum >= 1 ? Math.min(maxUsersNum, 1000) : 12;
  const registrationMode = ['closed', 'invite', 'open'].includes(auth.registrationMode)
    ? auth.registrationMode
    : 'closed';

  const showHomeLinkRaw = footer.showHomeLink;
  const showHomeLink =
    showHomeLinkRaw === true || showHomeLinkRaw === false ? showHomeLinkRaw : 'auto';

  return {
    site: {
      name,
      shortName,
      writeTitle,
      lang,
      description,
      writeDescription,
      pwaDescription,
      origin,
      hostDisplay,
      domainDisplay,
      logo: {
        mode: logoMode,
        customSvg,
        imageUrl: logoImageUrl,
        invertInDark,
      },
      shareImage,
      icons,
    },
    timezone: {
      offsetMinutes,
      offsetMs: offsetMinutes * 60 * 1000,
      iana,
      label,
    },
    routing: {
      rootMode: routing.rootMode === 'landing' ? 'landing' : 'nian',
      legacyGardenRedirect: Boolean(routing.legacyGardenRedirect),
    },
    features: {
      ambientHeader: features.ambientHeader !== false,
      emojiStyle,
      defaultEmojiSlots: normalizeEmojiSlots(features.defaultEmojiSlots, DEFAULT_NINE_EMOJI_IDS),
      customEmojiImages: normalizeCustomEmojiImages(features.customEmojiImages),
      emojiOverrides: normalizeEmojiOverrides(features.emojiOverrides),
    },
    guestBanner: {
      enabled: guestBanner.enabled !== false,
      title: cleanStr(guestBanner.title, '落笔 · 进入写作'),
      description: cleanStr(
        guestBanner.description,
        '如果你是本站作者，可由此进入空白纸页记录此刻的想法。'
      ),
      href: cleanSafeHref(guestBanner.href, '/nian/write/?new=1'),
    },
    footer: {
      showHomeLink,
      homeLinkText: cleanStr(footer.homeLinkText, '回到全站首页'),
      homeLinkUrl: cleanSafeHref(footer.homeLinkUrl, '/'),
      customText: typeof footer.customText === 'string' ? footer.customText.trim().slice(0, 120) : '',
    },
    privacy: {
      siteVisibility: privacy.siteVisibility === 'private_site' ? 'private_site' : 'public_plaza',
      defaultTagPublic: privacy.defaultTagPublic !== false,
    },
    email: {
      defaultFrom: cleanStr(email.defaultFrom, ''),
      otpSubject: cleanStr(email.otpSubject, '「{siteName}」登录验证码：{code}'),
      otpIgnoreNotice: cleanStr(email.otpIgnoreNotice, '如果这不是你的操作，请忽略此邮件。'),
      signature: cleanStr(email.signature, '—— {siteName}'),
    },
    digest: {
      brandHost: cleanStr(digest.brandHost, ''),
      subjectTemplate: cleanStr(
        digest.subjectTemplate,
        '你没来的这一周，有{noteCount}条，共{charCount}字笔记在「{siteName}」等着你'
      ),
      dailySubjectTemplate: cleanStr(
        digest.dailySubjectTemplate,
        '{rangeLabel}，有{noteCount}条，共{charCount}字笔记在「{siteName}」等着你'
      ),
      epigraphs: Array.isArray(digest.epigraphs)
        ? digest.epigraphs.map((s) => cleanStr(s, '')).filter(Boolean)
        : [],
      dailyEpigraphs: Array.isArray(digest.dailyEpigraphs)
        ? digest.dailyEpigraphs.map((s) => cleanStr(s, '')).filter(Boolean)
        : [],
    },
    auth: {
      defaultEnvAdminName: cleanStr(auth.defaultEnvAdminName, '管理员'),
      maxUsers,
      allowColorReuse: auth.allowColorReuse === true || maxUsers > 12,
      registrationMode,
      defaultIsolation: auth.defaultIsolation !== false,
    },
    login: {
      showAuthorPicker: login.showAuthorPicker !== false,
    },
    setup: {
      usernamePlaceholder: cleanStr(setup.usernamePlaceholder, '登录账号（如 admin）'),
      legacyBackfillOwner: cleanStr(setup.legacyBackfillOwner, ''),
    },
    database: {
      name: cleanStr(database.name, 'nian-db'),
    },
  };
}

export const SITE_CONFIG = normalizeSiteConfig(rawSiteConfig);

export function getSiteName(env, cfg = null) {
  if (cfg && cfg !== SITE_CONFIG) {
    return cleanStr(cfg.site?.name, cleanStr(env?.SITE_NAME, SITE_CONFIG.site.name));
  }
  return cleanStr(env?.SITE_NAME, SITE_CONFIG.site.name);
}

export function getSiteDescription(env, cfg = null) {
  if (cfg && cfg !== SITE_CONFIG) {
    return cleanStr(cfg.site?.description, cleanStr(env?.SITE_DESCRIPTION, SITE_CONFIG.site.description));
  }
  return cleanStr(env?.SITE_DESCRIPTION, SITE_CONFIG.site.description);
}

export function getSiteOrigin(env, request, cfg = SITE_CONFIG) {
  const effectiveCfg = cfg || SITE_CONFIG;
  const fromEnv = normalizeOrigin(env?.SITE_ORIGIN);
  if (fromEnv && effectiveCfg === SITE_CONFIG) return fromEnv;
  if (effectiveCfg !== SITE_CONFIG && effectiveCfg.site?.origin) {
    return effectiveCfg.site.origin;
  }
  if (fromEnv) return fromEnv;

  if (request) {
    try {
      const reqUrl = new URL(typeof request === 'string' ? request : request.url);
      if (effectiveCfg.site.origin) {
        const cfgHost = new URL(effectiveCfg.site.origin).hostname;
        if (reqUrl.hostname === cfgHost) return reqUrl.origin;
        if (
          reqUrl.hostname.endsWith('.workers.dev') ||
          reqUrl.hostname === 'localhost' ||
          reqUrl.hostname === '127.0.0.1'
        ) {
          return effectiveCfg.site.origin;
        }
      }
      return reqUrl.origin;
    } catch {
      // fall through
    }
  }

  return effectiveCfg.site.origin || '';
}

export function getSiteHostDisplay(env, request, cfg = SITE_CONFIG) {
  const fromEnv = cleanStr(env?.SITE_HOST_DISPLAY, '');
  if (fromEnv) return fromEnv;
  if (cfg.site.hostDisplay) return cfg.site.hostDisplay;
  const origin = getSiteOrigin(env, request, cfg);
  if (origin) {
    try {
      return new URL(origin).host;
    } catch {
      // ignore
    }
  }
  return getSiteName(env, cfg);
}

export function getSiteDomainDisplay(env, request, cfg = SITE_CONFIG) {
  const fromEnv = cleanStr(env?.SITE_DOMAIN_DISPLAY, '');
  if (fromEnv) return fromEnv;
  if (cfg.site.domainDisplay) return cfg.site.domainDisplay;
  const origin = getSiteOrigin(env, request, cfg);
  if (origin) {
    try {
      return new URL(origin).hostname;
    } catch {
      // ignore
    }
  }
  return '';
}

export function getDigestBrandHost(env, request, cfg = SITE_CONFIG) {
  return (
    cleanStr(env?.DIGEST_BRAND_HOST, '') ||
    cfg.digest.brandHost ||
    getSiteHostDisplay(env, request, cfg)
  );
}

export function resolveSiteAssetUrl(assetPath, env, request, cfg = SITE_CONFIG) {
  const clean = cleanStr(assetPath, '');
  if (!clean) return '';
  if (/^https?:\/\//i.test(clean)) return clean;
  const origin = getSiteOrigin(env, request, cfg);
  const normalizedPath = clean.startsWith('/') ? clean : `/${clean}`;
  return origin ? `${origin}${normalizedPath}` : normalizedPath;
}

export function getDefaultShareImage(env, request, cfg = SITE_CONFIG) {
  return resolveSiteAssetUrl(cfg.site.shareImage, env, request, cfg);
}

export function getDefaultEmailFrom(env, request, cfg = SITE_CONFIG) {
  const fromEnv = cleanStr(env?.RESEND_FROM, '');
  if (fromEnv) return fromEnv;
  if (cfg.email.defaultFrom) return cfg.email.defaultFrom;
  const siteName = getSiteName(env, cfg);
  const domain = getSiteDomainDisplay(env, request, cfg) || 'example.com';
  return `${siteName} <noreply@${domain}>`;
}

export function formatSiteTemplate(template, vars = {}) {
  return String(template || '').replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key) => {
    if (Object.prototype.hasOwnProperty.call(vars, key)) {
      return String(vars[key] ?? '');
    }
    return match;
  });
}

export function getTimezoneOffsetMinutes(cfg = SITE_CONFIG) {
  return cfg.timezone.offsetMinutes;
}

export function getTimezoneOffsetMs(cfg = SITE_CONFIG) {
  return cfg.timezone.offsetMs;
}

export function getTimezoneLabel(cfg = SITE_CONFIG) {
  return cfg.timezone.label;
}

export function getTimezoneIana(cfg = SITE_CONFIG) {
  return cfg.timezone.iana;
}

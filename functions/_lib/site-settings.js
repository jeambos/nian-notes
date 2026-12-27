import {
  normalizeEmojiSlots,
  normalizeSiteConfig,
  SITE_CONFIG,
} from './site-config.js';
import { listSiteAssetsMeta } from './site-assets.js';
import { DEFAULT_NINE_EMOJI_IDS, EMOJI_PRESET_MAP } from '../../assets/garden/emoji-catalog.js';

export const SITE_SETTINGS_KEY = 'site_settings';
export const SITE_SETTINGS_REV_KEY = 'site_settings_rev';

const CACHE_TTL_MS = 5000;
let cachedSnapshot = null;
let cachedAt = 0;
export const REQUEST_SITE_SETTINGS = Symbol('request site settings');
export class SiteSettingsUnavailable extends Error {}

export function invalidateSiteSettingsCache() {
  cachedSnapshot = null;
  cachedAt = 0;
}

export function getCachedRuntimeSiteConfig() {
  return cachedSnapshot?.config || SITE_CONFIG;
}

function mergePlainObjects(base, patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return base;
  const out = { ...base };
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    if (
      v &&
      typeof v === 'object' &&
      !Array.isArray(v) &&
      out[k] &&
      typeof out[k] === 'object' &&
      !Array.isArray(out[k])
    ) {
      out[k] = mergePlainObjects(out[k], v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

function buildEffectiveConfig(overrides, assetsMeta, env) {
  const mergedRaw = mergePlainObjects(SITE_CONFIG, overrides || {});

  // Apply env overrides if set and not overridden in D1
  if (env?.SITE_NAME && !overrides?.site?.name) {
    mergedRaw.site = { ...mergedRaw.site, name: String(env.SITE_NAME).trim() };
  }
  if (env?.SITE_DESCRIPTION && !overrides?.site?.description) {
    mergedRaw.site = { ...mergedRaw.site, description: String(env.SITE_DESCRIPTION).trim() };
  }
  if (env?.SITE_ORIGIN && !overrides?.site?.origin) {
    mergedRaw.site = { ...mergedRaw.site, origin: String(env.SITE_ORIGIN).trim() };
  }

  // Merge uploaded D1 site_assets URLs
  const icons = { ...(mergedRaw.site?.icons || {}) };
  if (assetsMeta['favicon-64']?.url) icons.favicon64 = assetsMeta['favicon-64'].url;
  if (assetsMeta['icon-180']?.url) icons.icon180 = assetsMeta['icon-180'].url;
  if (assetsMeta['icon-192']?.url) icons.icon192 = assetsMeta['icon-192'].url;
  if (assetsMeta['icon-512']?.url) icons.icon512 = assetsMeta['icon-512'].url;
  if (assetsMeta['desktop-512']?.url || assetsMeta['icon-512']?.url) {
    icons.desktop512 = assetsMeta['desktop-512']?.url || assetsMeta['icon-512'].url;
  }
  if (assetsMeta['favicon-svg']?.url) icons.svg = assetsMeta['favicon-svg'].url;

  const shareImage =
    assetsMeta['share-image']?.url ||
    assetsMeta['icon-512']?.url ||
    mergedRaw.site?.shareImage ||
    icons.icon512;

  const logo = { ...(mergedRaw.site?.logo || {}) };
  if (assetsMeta['logo']?.url) {
    logo.imageUrl = assetsMeta['logo'].url;
  }

  const customEmojiImages = { ...(mergedRaw.features?.customEmojiImages || {}) };
  for (const [key, meta] of Object.entries(assetsMeta || {})) {
    if (key.startsWith('emoji:') && meta?.url) {
      const emojiId = key.slice('emoji:'.length);
      if (EMOJI_PRESET_MAP.has(emojiId)) {
        customEmojiImages[emojiId] = meta.url;
      }
    }
  }

  mergedRaw.site = {
    ...mergedRaw.site,
    icons,
    shareImage,
    logo,
  };
  mergedRaw.features = {
    ...mergedRaw.features,
    customEmojiImages,
  };

  return normalizeSiteConfig(mergedRaw);
}

export async function getRuntimeSiteSettings(env, { bypassCache = false, skipCacheWrite = false, verifyCurrent = false } = {}) {
  if (!bypassCache && env?.[REQUEST_SITE_SETTINGS]) return env[REQUEST_SITE_SETTINGS];
  const fresh = cachedSnapshot && Date.now() - cachedAt < CACHE_TTL_MS;
  if (!verifyCurrent && !bypassCache && fresh) return cachedSnapshot;

  let raw = null;
  let rev = 0;
  let publicReadRevision = null;
  let overrides = {};
  if (env?.DB) {
    // Default D1 bindings read from the primary. Keep the policy and cache generation in one read.
    try {
      const { results } = await env.DB.prepare(
        "SELECT key, value FROM app_config WHERE key IN ('site_settings', 'site_settings_rev', 'public_read_revision')"
      ).all();
      const values = new Map(results.map(({ key, value }) => [key, value]));
      raw = values.get(SITE_SETTINGS_KEY) ?? null;
      rev = Number(values.get(SITE_SETTINGS_REV_KEY)) || 0;
      publicReadRevision = values.get('public_read_revision') || null;
      if (fresh && !bypassCache && cachedSnapshot.raw === raw && cachedSnapshot.rev === rev) {
        return { ...cachedSnapshot, publicReadRevision };
      }
      overrides = raw === null ? {} : JSON.parse(raw);
      if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides)) {
        throw new Error('Invalid settings');
      }
      const visibility = overrides.privacy?.siteVisibility;
      if (visibility !== undefined && visibility !== 'private_site' && visibility !== 'public_plaza') {
        throw new Error('Invalid site visibility');
      }
    } catch (cause) {
      throw new SiteSettingsUnavailable('无法确认站点配置，请稍后重试', { cause });
    }
  }
  const assets = await listSiteAssetsMeta(env?.DB);
  const config = buildEffectiveConfig(overrides, assets, env);
  const snapshot = { config, overrides, assets, raw, rev, publicReadRevision };
  if (!bypassCache && !skipCacheWrite) {
    cachedSnapshot = snapshot;
    cachedAt = Date.now();
  }
  return snapshot;
}

export async function bumpSiteSettingsRev(db) {
  if (!db) return 1;
  const row = await db
    .prepare('SELECT value FROM app_config WHERE key = ?1')
    .bind(SITE_SETTINGS_REV_KEY)
    .first()
    .catch(() => null);
  const next = (Number.parseInt(String(row?.value ?? '0'), 10) || 0) + 1;
  await db
    .prepare(
      `INSERT INTO app_config (key, value) VALUES (?1, ?2)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`
    )
    .bind(SITE_SETTINGS_REV_KEY, String(next))
    .run();
  invalidateSiteSettingsCache();
  return next;
}

export function sanitizeAdminSiteSettingsPatch(body = {}) {
  const patch = {};

  if (body.site && typeof body.site === 'object') {
    const s = {};
    if (typeof body.site.name === 'string') {
      const v = body.site.name.trim().slice(0, 32);
      if (v) s.name = v;
    }
    if (typeof body.site.shortName === 'string') {
      const v = body.site.shortName.trim().slice(0, 16);
      if (v) s.shortName = v;
    }
    if (typeof body.site.writeTitle === 'string') {
      const v = body.site.writeTitle.trim().slice(0, 16);
      if (v) s.writeTitle = v;
    }
    if (typeof body.site.description === 'string') {
      s.description = body.site.description.trim().slice(0, 160);
    }
    if (typeof body.site.writeDescription === 'string') {
      s.writeDescription = body.site.writeDescription.trim().slice(0, 160);
    }
    if (typeof body.site.pwaDescription === 'string') {
      s.pwaDescription = body.site.pwaDescription.trim().slice(0, 160);
    }
    if (body.site.logo && typeof body.site.logo === 'object') {
      const l = {};
      if (['nian-svg', 'text', 'image'].includes(body.site.logo.mode)) {
        l.mode = body.site.logo.mode;
      }
      if (typeof body.site.logo.invertInDark === 'boolean') {
        l.invertInDark = body.site.logo.invertInDark;
      }
      if (Object.keys(l).length) s.logo = l;
    }
    if (Object.keys(s).length) patch.site = s;
  }

  if (body.timezone && typeof body.timezone === 'object') {
    const t = {};
    if (body.timezone.offsetMinutes !== undefined) {
      const n = Number(body.timezone.offsetMinutes);
      if (Number.isFinite(n) && n >= -720 && n <= 840) {
        t.offsetMinutes = Math.round(n);
      }
    }
    if (typeof body.timezone.iana === 'string' && body.timezone.iana.trim()) {
      t.iana = body.timezone.iana.trim().slice(0, 64);
    }
    if (typeof body.timezone.label === 'string' && body.timezone.label.trim()) {
      t.label = body.timezone.label.trim().slice(0, 24);
    }
    if (Object.keys(t).length) patch.timezone = t;
  }

  if (body.features && typeof body.features === 'object') {
    const f = {};
    if (typeof body.features.ambientHeader === 'boolean') {
      f.ambientHeader = body.features.ambientHeader;
    }
    if (['custom', 'ink-wash', 'ink-line', 'native', 'off'].includes(body.features.emojiStyle)) {
      f.emojiStyle = body.features.emojiStyle;
    }
    if (Array.isArray(body.features.defaultEmojiSlots)) {
      f.defaultEmojiSlots = normalizeEmojiSlots(
        body.features.defaultEmojiSlots,
        DEFAULT_NINE_EMOJI_IDS
      );
    }
    if (body.features.emojiOverrides && typeof body.features.emojiOverrides === 'object') {
      const ov = {};
      for (const [id, entry] of Object.entries(body.features.emojiOverrides)) {
        if (!EMOJI_PRESET_MAP.has(id) || !entry || typeof entry !== 'object') continue;
        const clean = {};
        if (typeof entry.label === 'string' && entry.label.trim()) {
          clean.label = entry.label.trim().slice(0, 12);
        }
        if (typeof entry.emoji === 'string' && entry.emoji.trim()) {
          clean.emoji = entry.emoji.trim().slice(0, 16);
        }
        if (Array.isArray(entry.aliases)) {
          clean.aliases = entry.aliases
            .map((a) => String(a || '').trim().slice(0, 16))
            .filter(Boolean)
            .slice(0, 5);
        }
        if (Object.keys(clean).length) ov[id] = clean;
      }
      f.emojiOverrides = ov;
    }
    if (Object.keys(f).length) patch.features = f;
  }

  if (body.guestBanner && typeof body.guestBanner === 'object') {
    const g = {};
    if (typeof body.guestBanner.enabled === 'boolean') g.enabled = body.guestBanner.enabled;
    if (typeof body.guestBanner.title === 'string') {
      g.title = body.guestBanner.title.trim().slice(0, 40);
    }
    if (typeof body.guestBanner.description === 'string') {
      g.description = body.guestBanner.description.trim().slice(0, 120);
    }
    if (typeof body.guestBanner.href === 'string') {
      const href = body.guestBanner.href.trim().slice(0, 200);
      if (!href || (href.startsWith('/') && !href.startsWith('//')) || /^https?:\/\//i.test(href)) {
        g.href = href || '/nian/write/?new=1';
      }
    }
    if (Object.keys(g).length) patch.guestBanner = g;
  }

  if (body.footer && typeof body.footer === 'object') {
    const ft = {};
    if (
      body.footer.showHomeLink === true ||
      body.footer.showHomeLink === false ||
      body.footer.showHomeLink === 'auto'
    ) {
      ft.showHomeLink = body.footer.showHomeLink;
    }
    if (typeof body.footer.homeLinkText === 'string') {
      ft.homeLinkText = body.footer.homeLinkText.trim().slice(0, 40);
    }
    if (typeof body.footer.homeLinkUrl === 'string') {
      const u = body.footer.homeLinkUrl.trim().slice(0, 200);
      if (!u || (u.startsWith('/') && !u.startsWith('//')) || /^https?:\/\//i.test(u)) {
        ft.homeLinkUrl = u || '/';
      }
    }
    if (typeof body.footer.customText === 'string') {
      ft.customText = body.footer.customText.trim().slice(0, 120);
    }
    if (Object.keys(ft).length) patch.footer = ft;
  }

  if (body.privacy && typeof body.privacy === 'object') {
    const p = {};
    if (['public_plaza', 'private_site'].includes(body.privacy.siteVisibility)) {
      p.siteVisibility = body.privacy.siteVisibility;
    }
    if (typeof body.privacy.defaultTagPublic === 'boolean') {
      p.defaultTagPublic = body.privacy.defaultTagPublic;
    }
    if (Object.keys(p).length) patch.privacy = p;
  }

  if (body.auth && typeof body.auth === 'object') {
    const a = {};
    if (['closed', 'invite', 'open'].includes(body.auth.registrationMode)) {
      a.registrationMode = body.auth.registrationMode;
    }
    if (body.auth.maxUsers !== undefined) {
      const n = Number.parseInt(String(body.auth.maxUsers), 10);
      if (Number.isFinite(n) && n >= 1 && n <= 1000) {
        a.maxUsers = n;
        a.allowColorReuse = n > 12;
      }
    }
    if (typeof body.auth.defaultIsolation === 'boolean') {
      a.defaultIsolation = body.auth.defaultIsolation;
    }
    if (Object.keys(a).length) patch.auth = a;
  }

  if (body.login && typeof body.login === 'object') {
    const l = {};
    if (typeof body.login.showAuthorPicker === 'boolean') {
      l.showAuthorPicker = body.login.showAuthorPicker;
    }
    if (Object.keys(l).length) patch.login = l;
  }

  if (body.digest && typeof body.digest === 'object') {
    const d = {};
    if (typeof body.digest.subjectTemplate === 'string') {
      d.subjectTemplate = body.digest.subjectTemplate.trim().slice(0, 160);
    }
    if (typeof body.digest.dailySubjectTemplate === 'string') {
      d.dailySubjectTemplate = body.digest.dailySubjectTemplate.trim().slice(0, 160);
    }
    if (typeof body.digest.brandHost === 'string') {
      d.brandHost = body.digest.brandHost.trim().slice(0, 80);
    }
    if (Array.isArray(body.digest.epigraphs)) {
      d.epigraphs = body.digest.epigraphs
        .map((s) => String(s || '').trim().slice(0, 200))
        .filter(Boolean)
        .slice(0, 10);
    }
    if (Array.isArray(body.digest.dailyEpigraphs)) {
      d.dailyEpigraphs = body.digest.dailyEpigraphs
        .map((s) => String(s || '').trim().slice(0, 200))
        .filter(Boolean)
        .slice(0, 10);
    }
    if (Object.keys(d).length) patch.digest = d;
  }

  return patch;
}

export async function saveAdminSiteSettings(db, patch, { replaceOverrides = false } = {}) {
  let existing = {};
  if (!replaceOverrides) {
    const row = await db
      .prepare('SELECT value FROM app_config WHERE key = ?1')
      .bind(SITE_SETTINGS_KEY)
      .first()
      .catch(() => null);
    if (row?.value) {
      try {
        existing = JSON.parse(row.value) || {};
      } catch {
        existing = {};
      }
    }
  }

  const next = replaceOverrides ? patch : mergePlainObjects(existing, patch);
  // Replace emojiOverrides cleanly if explicitly provided so deleted overrides don't linger
  if (patch?.features && Object.prototype.hasOwnProperty.call(patch.features, 'emojiOverrides')) {
    next.features = { ...(next.features || {}), emojiOverrides: patch.features.emojiOverrides };
  }
  if (patch?.digest && Object.prototype.hasOwnProperty.call(patch.digest, 'epigraphs')) {
    next.digest = { ...(next.digest || {}), epigraphs: patch.digest.epigraphs };
  }
  if (patch?.digest && Object.prototype.hasOwnProperty.call(patch.digest, 'dailyEpigraphs')) {
    next.digest = { ...(next.digest || {}), dailyEpigraphs: patch.digest.dailyEpigraphs };
  }

  await db
    .prepare(
      `INSERT INTO app_config (key, value) VALUES (?1, ?2)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`
    )
    .bind(SITE_SETTINGS_KEY, JSON.stringify(next))
    .run();

  const rev = await bumpSiteSettingsRev(db);
  return { overrides: next, rev };
}

export function buildPublicSiteConfigPayload(snapshot) {
  const cfg = snapshot?.config || SITE_CONFIG;
  return {
    rev: Number(snapshot?.rev || 0),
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
      imageUrl: cfg.site.logo.imageUrl,
      invertInDark: cfg.site.logo.invertInDark,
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
}

export function buildDynamicManifestResponse(snapshot) {
  const cfg = snapshot?.config || SITE_CONFIG;
  const manifest = {
    name: cfg.site.name,
    short_name: cfg.site.shortName,
    id: '/nian/write/',
    start_url: '/nian/write/',
    scope: '/nian/',
    display: 'standalone',
    background_color: '#faf9f5',
    theme_color: '#faf9f5',
    description: cfg.site.pwaDescription,
    icons: [
      {
        src: cfg.site.icons.icon192,
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: cfg.site.icons.desktop512 || cfg.site.icons.icon512,
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: cfg.site.icons.icon512,
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };

  return new Response(`${JSON.stringify(manifest, null, 2)}\n`, {
    status: 200,
    headers: {
      'Content-Type': 'application/manifest+json; charset=utf-8',
      'Cache-Control': 'public, max-age=60, must-revalidate',
    },
  });
}

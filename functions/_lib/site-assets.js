/**
 * Multi-format site asset validation, SVG XSS sanitization, D1 storage, and HTTP serving.
 * Supports SVG, PNG, JPEG, WebP, and GIF without requiring Cloudflare R2.
 */

import { EMOJI_PRESET_MAP } from '../../assets/garden/emoji-catalog.js';

const BASE_ASSET_SPECS = {
  logo: {
    maxBytes: 256 * 1024,
    mimes: new Set(['image/svg+xml', 'image/png', 'image/jpeg', 'image/webp', 'image/gif']),
  },
  'favicon-svg': {
    maxBytes: 128 * 1024,
    mimes: new Set(['image/svg+xml']),
  },
  'favicon-64': {
    maxBytes: 128 * 1024,
    mimes: new Set(['image/png', 'image/webp', 'image/jpeg', 'image/gif', 'image/x-icon']),
  },
  'icon-180': {
    maxBytes: 256 * 1024,
    mimes: new Set(['image/png', 'image/webp', 'image/jpeg']),
  },
  'icon-192': {
    maxBytes: 256 * 1024,
    mimes: new Set(['image/png', 'image/webp', 'image/jpeg']),
  },
  'icon-512': {
    maxBytes: 384 * 1024,
    mimes: new Set(['image/png', 'image/webp', 'image/jpeg']),
  },
  'desktop-512': {
    maxBytes: 384 * 1024,
    mimes: new Set(['image/png', 'image/webp', 'image/jpeg']),
  },
  'share-image': {
    maxBytes: 384 * 1024,
    mimes: new Set(['image/png', 'image/webp', 'image/jpeg']),
  },
};

const EMOJI_ASSET_SPEC = {
  maxBytes: 128 * 1024,
  mimes: new Set(['image/svg+xml', 'image/png', 'image/jpeg', 'image/webp', 'image/gif']),
};

export function getAssetSpec(key) {
  const clean = String(key || '').trim();
  if (!clean) return null;
  if (Object.prototype.hasOwnProperty.call(BASE_ASSET_SPECS, clean)) {
    return BASE_ASSET_SPECS[clean];
  }
  if (clean.startsWith('emoji:')) {
    const id = clean.slice('emoji:'.length);
    if (EMOJI_PRESET_MAP.has(id)) {
      return EMOJI_ASSET_SPEC;
    }
  }
  return null;
}

export function isAllowedAssetKey(key) {
  return Boolean(getAssetSpec(key));
}

export function decodeBase64ToBytes(b64) {
  const clean = String(b64 || '')
    .replace(/^data:[^;]+;base64,/i, '')
    .replace(/\s+/g, '');
  if (!clean || clean.length % 4 === 1) return null;
  try {
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

export function encodeBytesToBase64(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/**
 * Verifies actual file magic bytes against declared MIME type.
 */
export function verifyAssetMagicBytes(bytes, mimeType) {
  if (!bytes || bytes.length < 4) return false;
  switch (mimeType) {
    case 'image/png':
      return (
        bytes.length >= 8 &&
        bytes[0] === 0x89 &&
        bytes[1] === 0x50 &&
        bytes[2] === 0x4e &&
        bytes[3] === 0x47 &&
        bytes[4] === 0x0d &&
        bytes[5] === 0x0a &&
        bytes[6] === 0x1a &&
        bytes[7] === 0x0a
      );
    case 'image/jpeg':
      return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    case 'image/gif':
      return (
        bytes.length >= 6 &&
        bytes[0] === 0x47 &&
        bytes[1] === 0x49 &&
        bytes[2] === 0x46 &&
        bytes[3] === 0x38 &&
        (bytes[4] === 0x37 || bytes[4] === 0x39) &&
        bytes[5] === 0x61
      );
    case 'image/webp':
      return (
        bytes.length >= 12 &&
        bytes[0] === 0x52 &&
        bytes[1] === 0x49 &&
        bytes[2] === 0x46 &&
        bytes[3] === 0x46 &&
        bytes[8] === 0x57 &&
        bytes[9] === 0x45 &&
        bytes[10] === 0x42 &&
        bytes[11] === 0x50
      );
    case 'image/x-icon':
      return bytes[0] === 0x00 && bytes[1] === 0x00 && (bytes[2] === 0x01 || bytes[2] === 0x02) && bytes[3] === 0x00;
    case 'image/svg+xml': {
      const head = new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(0, 512)).trim();
      return /<svg[\s>]/i.test(head) || (/^<\?xml/i.test(head) && /<svg[\s>]/i.test(new TextDecoder().decode(bytes)));
    }
    default:
      return false;
  }
}

/**
 * Strips active/scriptable elements and dangerous URLs from uploaded SVG markup.
 */
export function sanitizeSvgText(rawSvg) {
  let text = String(rawSvg || '').trim();
  if (!text) return '';
  // Multi-pass loop until fixed point to neutralize nested tags like <scr<script></script>ipt>
  let prev = '';
  for (let i = 0; i < 6 && text !== prev; i++) {
    prev = text;
    // Remove XML DOCTYPE/ENTITY declarations (prevent XXE/billion laughs)
    text = text.replace(/<!DOCTYPE[\s\S]*?>/gi, '');
    text = text.replace(/<!ENTITY[\s\S]*?>/gi, '');
    // Remove dangerous active/external elements and their bodies
    text = text.replace(
      /<\s*(script|iframe|object|embed|foreignObject|audio|video|link|meta|base|style|animate|animateTransform|animateMotion|set|use|handler|image)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,
      ''
    );
    text = text.replace(
      /<\s*(script|iframe|object|embed|foreignObject|audio|video|link|meta|base|style|animate|animateTransform|animateMotion|set|use|handler|image)\b[^>]*\/?\s*>/gi,
      ''
    );
    // Remove inline event handlers (including slash-delimited <svg/onload=...>)
    text = text.replace(/[\s/]+on[a-z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
    // Neutralize javascript: / vbscript: / data:text/html / entity-encoded schemes in href / xlink:href / src
    text = text.replace(
      /((?:xlink:)?href|src)\s*=\s*(['"])\s*(?:javascript:|vbscript:|data:\s*text\/html|&#)[\s\S]*?\2/gi,
      '$1=$2#$2'
    );
    text = text.replace(
      /((?:xlink:)?href|src)\s*=\s*(?:javascript:|vbscript:|data:\s*text\/html|&#)[^\s>]*/gi,
      '$1="#"'
    );
    text = text.replace(/expression\s*\(/gi, 'blocked(');
    text = text.replace(/url\(\s*['"]?\s*(?:javascript:|vbscript:|data:\s*text\/html|&#)/gi, 'url(#');
  }
  if (!/<svg[\s>]/i.test(text) || !/<\/svg\s*>/i.test(text)) {
    return '';
  }
  return text;
}

async function computeSha256Hex(bytes) {
  const buf = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function validateAndPrepareAsset({ key, mimeType, dataBase64 }) {
  const spec = getAssetSpec(key);
  if (!spec) {
    return { error: `不支持的资源标识：${key}` };
  }
  const normalizedMime = String(mimeType || '').trim().toLowerCase().split(';')[0];
  if (!spec.mimes.has(normalizedMime)) {
    return { error: `资源 ${key} 不支持文件类型 ${normalizedMime || '未知'}` };
  }

  let bytes = decodeBase64ToBytes(dataBase64);
  if (!bytes || !bytes.length) {
    return { error: `资源 ${key} 文件内容无效` };
  }

  if (bytes.length > spec.maxBytes) {
    const kb = Math.round(spec.maxBytes / 1024);
    return { error: `资源 ${key} 超过大小上限（最大 ${kb} KB）` };
  }

  if (!verifyAssetMagicBytes(bytes, normalizedMime)) {
    return { error: `资源 ${key} 文件头校验失败，请确认文件格式真实有效` };
  }

  if (normalizedMime === 'image/svg+xml') {
    const rawText = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    const safeSvg = sanitizeSvgText(rawText);
    if (!safeSvg) {
      return { error: `资源 ${key} 不是合法的 SVG 矢量文件` };
    }
    bytes = new TextEncoder().encode(safeSvg);
    if (bytes.length > spec.maxBytes) {
      const kb = Math.round(spec.maxBytes / 1024);
      return { error: `资源 ${key} 超过大小上限（最大 ${kb} KB）` };
    }
  }

  const sha256 = await computeSha256Hex(bytes);
  return {
    key: String(key).trim(),
    mimeType: normalizedMime,
    dataBase64: encodeBytesToBase64(bytes),
    sha256,
    sizeBytes: bytes.length,
  };
}

let assetsTableEnsured = false;

export async function ensureSiteAssetsTable(db) {
  if (!db || assetsTableEnsured) return;
  try {
    await db
      .prepare(
        `CREATE TABLE IF NOT EXISTS site_assets (
          key TEXT PRIMARY KEY,
          mime_type TEXT NOT NULL,
          data_base64 TEXT NOT NULL,
          sha256 TEXT NOT NULL,
          size_bytes INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        )`
      )
      .run();
    assetsTableEnsured = true;
  } catch {
    // non-fatal
  }
}

export async function listSiteAssetsMeta(db) {
  const map = {};
  if (!db) return map;
  try {
    const { results } = await db
      .prepare('SELECT key, mime_type, sha256, size_bytes, updated_at FROM site_assets')
      .all();
    for (const r of results || []) {
      const hash8 = String(r.sha256 || '').slice(0, 10);
      const urlKey = encodeURIComponent(r.key);
      map[r.key] = {
        key: r.key,
        mimeType: r.mime_type,
        sha256: r.sha256,
        sizeBytes: Number(r.size_bytes || 0),
        updatedAt: Number(r.updated_at || 0),
        url: `/nian/site-assets/${urlKey}?v=${hash8}`,
      };
    }
  } catch {
    // Table may not exist yet before first migration; silently return empty map
  }
  return map;
}

export async function getSiteAsset(db, key) {
  if (!db || !isAllowedAssetKey(key)) return null;
  try {
    const row = await db
      .prepare(
        'SELECT key, mime_type, data_base64, sha256, size_bytes, updated_at FROM site_assets WHERE key = ?1'
      )
      .bind(key)
      .first();
    if (!row) return null;
    return {
      key: row.key,
      mimeType: row.mime_type,
      dataBase64: row.data_base64,
      sha256: row.sha256,
      sizeBytes: Number(row.size_bytes || 0),
      updatedAt: Number(row.updated_at || 0),
    };
  } catch {
    return null;
  }
}

export async function upsertSiteAssets(db, preparedList) {
  if (!db || !preparedList.length) return;
  await ensureSiteAssetsTable(db);
  const now = Date.now();
  const stmts = preparedList.map((item) =>
    db
      .prepare(
        `INSERT INTO site_assets (key, mime_type, data_base64, sha256, size_bytes, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT(key) DO UPDATE SET
           mime_type = excluded.mime_type,
           data_base64 = excluded.data_base64,
           sha256 = excluded.sha256,
           size_bytes = excluded.size_bytes,
           updated_at = excluded.updated_at`
      )
      .bind(item.key, item.mimeType, item.dataBase64, item.sha256, item.sizeBytes, now)
  );
  await db.batch(stmts);
}

export async function deleteSiteAssets(db, keys) {
  if (!db || !Array.isArray(keys) || !keys.length) return;
  const validKeys = keys.filter((k) => isAllowedAssetKey(k));
  if (!validKeys.length) return;
  try {
    await db.batch(
      validKeys.map((k) => db.prepare('DELETE FROM site_assets WHERE key = ?1').bind(k))
    );
  } catch {
    // ignore if table doesn't exist
  }
}

export function buildAssetHttpResponse(asset, request) {
  const requestUrl = typeof request === 'string' ? request : request?.url || '';
  const etag = `"${asset.sha256}"`;
  const ifNoneMatch = typeof request === 'object' ? request?.headers?.get('If-None-Match') || '' : '';

  const url = new URL(requestUrl || 'https://localhost/');
  const vParam = url.searchParams.get('v') || '';
  const hashPrefix = String(asset.sha256 || '').slice(0, 10);
  const isVersionedMatch = Boolean(vParam && hashPrefix && vParam === hashPrefix);

  const headers = new Headers({
    'Content-Type': asset.mimeType === 'image/svg+xml' ? 'image/svg+xml; charset=utf-8' : asset.mimeType,
    ETag: etag,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': isVersionedMatch
      ? 'public, max-age=31536000, immutable'
      : 'public, max-age=60, must-revalidate',
  });
  if (asset.mimeType === 'image/svg+xml') {
    headers.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
  }

  if (ifNoneMatch && (ifNoneMatch === etag || ifNoneMatch === `W/${etag}` || ifNoneMatch === '*')) {
    return new Response(null, { status: 304, headers });
  }

  const bytes = decodeBase64ToBytes(asset.dataBase64);
  if (!bytes) {
    return new Response('Not Found', { status: 404 });
  }
  return new Response(bytes, { status: 200, headers });
}

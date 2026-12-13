import { normalizeAuthorColor } from './colors.js';
import { normalizeEmojiSlots, SITE_CONFIG } from './site-config.js';
import { getCachedRuntimeSiteConfig } from './site-settings.js';

const requestAuthCache = new WeakMap();

const COOKIE_NAME = 'garden_session';
const SESSION_MAX_AGE = 60 * 60 * 24 * 90; // 90 days
const REFRESH_THRESHOLD_MS = 1000 * 60 * 60 * 24; // refresh token after 1 day
const OTP_PW_RESET_WINDOW_MS = 15 * 60 * 1000; // 15 min direct password-set window after email OTP
const PBKDF2_ITERATIONS = 100000;
const LOGIN_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const LOGIN_MAX_ACCOUNT_FAILS = 8;
const LOGIN_MAX_IP_FAILS = 20;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (str.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function toHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function fromHex(hex) {
  const clean = String(hex || '').trim();
  if (clean.length % 2 !== 0) return new Uint8Array(0);
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

async function sha256Bytes(text) {
  const buf = await crypto.subtle.digest('SHA-256', encoder.encode(String(text)));
  return new Uint8Array(buf);
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export async function hashPassword(password) {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(String(password)),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return `pbkdf2_sha256$${PBKDF2_ITERATIONS}$${toHex(salt)}$${toHex(new Uint8Array(derived))}`;
}

export async function verifyStoredPasswordHash(password, storedHash) {
  if (typeof password !== 'string' || !password || typeof storedHash !== 'string' || !storedHash) {
    return false;
  }
  if (storedHash.startsWith('pbkdf2_sha256$')) {
    const parts = storedHash.split('$');
    if (parts.length !== 4) return false;
    const iterations = Number.parseInt(parts[1], 10);
    const salt = fromHex(parts[2]);
    const expected = fromHex(parts[3]);
    if (!Number.isFinite(iterations) || iterations < 1000 || !salt.length || !expected.length) {
      return false;
    }
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      encoder.encode(password),
      'PBKDF2',
      false,
      ['deriveBits']
    );
    const derived = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt,
        iterations,
        hash: 'SHA-256',
      },
      keyMaterial,
      expected.length * 8
    );
    return timingSafeEqual(new Uint8Array(derived), expected);
  }
  // Legacy/manual sha256:<hex> support
  const cleanSha = storedHash.trim().replace(/^sha256:/i, '').toLowerCase();
  if (/^[0-9a-f]{64}$/.test(cleanSha)) {
    const actualHex = toHex(await sha256Bytes(password));
    return timingSafeEqual(encoder.encode(actualHex), encoder.encode(cleanSha));
  }
  return false;
}

export async function verifyPassword(input, expected, expectedHash = '') {
  if (typeof input !== 'string' || !input) return false;
  if (expectedHash) {
    return verifyStoredPasswordHash(input, expectedHash);
  }
  if (typeof expected !== 'string' || !expected) return false;
  const [a, b] = await Promise.all([sha256Bytes(input), sha256Bytes(expected)]);
  return timingSafeEqual(a, b);
}

export function getConfiguredUsers(env) {
  const raw = env?.USERS_JSON;
  if (raw && typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed
          .filter(
            (u) =>
              u &&
              ((typeof u.password === 'string' && u.password.length > 0) ||
                (typeof u.passwordHash === 'string' && u.passwordHash.trim().length > 0))
          )
          .map((u, idx) => ({
            id: String(u.id || `u${idx + 1}`),
            username: String(u.username || `user${idx + 1}`).trim(),
            displayName: String(u.name || u.displayName || u.username || `作者${idx + 1}`).trim(),
            password: typeof u.password === 'string' ? u.password : '',
            passwordHash: typeof u.passwordHash === 'string' ? u.passwordHash.trim() : '',
            color: normalizeAuthorColor(u.color),
            role: u.role === 'admin' || (idx === 0 && !u.role) ? 'admin' : 'author',
          }));
      }
    } catch {
      // ignore malformed JSON
    }
  }

  if (env?.ADMIN_PASSWORD && String(env.ADMIN_PASSWORD).trim()) {
    return [
      {
        id: 'u1',
        username: String(env.ADMIN_USERNAME || 'owner').trim(),
        displayName: String(env.ADMIN_NAME || SITE_CONFIG.auth.defaultEnvAdminName).trim(),
        password: String(env.ADMIN_PASSWORD),
        passwordHash: '',
        color: normalizeAuthorColor(env.ADMIN_COLOR),
        role: 'admin',
      },
    ];
  }

  return [];
}

let cachedDbSessionSecret = '';

/**
 * Resolves the HMAC session secret.
 * Priority: Cloudflare Secret `SESSION_SECRET` -> D1 `app_config` auto-generated 256-bit key.
 */
export async function getSessionSecret(env) {
  if (env?.SESSION_SECRET && String(env.SESSION_SECRET).trim()) {
    return String(env.SESSION_SECRET).trim();
  }

  if (cachedDbSessionSecret) {
    return cachedDbSessionSecret;
  }

  if (env?.DB) {
    try {
      const row = await env.DB.prepare("SELECT value FROM app_config WHERE key = 'session_secret'").first();
      if (row?.value) {
        cachedDbSessionSecret = String(row.value);
        return cachedDbSessionSecret;
      }

      const bytes = new Uint8Array(32);
      crypto.getRandomValues(bytes);
      const generated = toHex(bytes);
      await env.DB.prepare(
        "INSERT OR IGNORE INTO app_config (key, value) VALUES ('session_secret', ?1)"
      )
        .bind(generated)
        .run();
      const saved = await env.DB.prepare("SELECT value FROM app_config WHERE key = 'session_secret'").first();
      if (saved?.value) {
        cachedDbSessionSecret = String(saved.value);
        return cachedDbSessionSecret;
      }
    } catch {
      // fall through
    }
  }

  const fallback = env?.USERS_JSON || env?.ADMIN_PASSWORD || '';
  return fallback ? `garden-fallback-${fallback}` : '';
}

export async function listDbUsers(db) {
  if (!db) return [];
  const { results } = await db
    .prepare(
      `SELECT id, username, display_name, password_hash, color, role, created_at
       FROM users
       ORDER BY created_at ASC, id ASC`
    )
    .all();
  return (results || []).map((r) => ({
    id: r.id,
    username: r.username,
    displayName: r.display_name,
    passwordHash: r.password_hash || '',
    color: normalizeAuthorColor(r.color),
    role: r.role === 'admin' ? 'admin' : 'author',
    createdAt: Number(r.created_at || 0),
  }));
}

export async function getDbUserById(db, id) {
  if (!db || !id) return null;
  const r = await db
    .prepare(
      `SELECT id, username, display_name, password_hash, color, role, created_at
       FROM users
       WHERE id = ?1`
    )
    .bind(id)
    .first();
  if (!r) return null;
  return {
    id: r.id,
    username: r.username,
    displayName: r.display_name,
    passwordHash: r.password_hash || '',
    color: normalizeAuthorColor(r.color),
    role: r.role === 'admin' ? 'admin' : 'author',
    createdAt: Number(r.created_at || 0),
  };
}

export async function getAuthModeStatus(env) {
  const dbUsers = await listDbUsers(env?.DB);
  const envUsers = getConfiguredUsers(env);
  const dbPasswordUsers = dbUsers.filter((u) => Boolean(u.passwordHash));
  const totalCount = Math.max(dbPasswordUsers.length, envUsers.length);
  return {
    needsSetup: dbPasswordUsers.length === 0 && envUsers.length === 0,
    multiUser: totalCount > 1,
    dbUsers,
    envUsers,
  };
}

async function importHmacKey(secret) {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

export async function getUserTokenVersion(db, userId) {
  if (!db || !userId) return 0;
  const row = await db
    .prepare('SELECT value FROM app_config WHERE key = ?1')
    .bind(`user_tv:${userId}`)
    .first();
  return Number(row?.value ?? 0);
}

export async function bumpUserTokenVersion(db, userId) {
  if (!db || !userId) return 0;
  const row = await db
    .prepare(
      `INSERT INTO app_config (key, value) VALUES (?1, '1')
       ON CONFLICT(key) DO UPDATE SET value = CAST(value AS INTEGER) + 1
       RETURNING value`
    )
    .bind(`user_tv:${userId}`)
    .first();
  return Number(row.value);
}

// The newly salted hash identifies this particular successful change inside the transaction.
export function passwordChangeStatements(db, userId, oldHash, newHash, expectedVersion) {
  const versionKey = `user_tv:${userId}`;
  return [
    db.prepare(`UPDATE users SET password_hash = ?1 WHERE id = ?2
      AND COALESCE(password_hash, '') = ?3
      AND COALESCE((SELECT CAST(value AS INTEGER) FROM app_config WHERE key = ?4), 0) = ?5`)
      .bind(newHash, userId, oldHash, versionKey, expectedVersion),
    db.prepare(`INSERT INTO app_config (key, value)
      SELECT ?1, ?2 FROM users WHERE id = ?3 AND password_hash = ?4
      ON CONFLICT(key) DO UPDATE SET value = excluded.value`)
      .bind(versionKey, String(expectedVersion + 1), userId, newHash),
    db.prepare(`DELETE FROM app_config WHERE key = ?1
      AND EXISTS (SELECT 1 FROM users WHERE id = ?2 AND password_hash = ?3)`)
      .bind(`login_otp:${userId}`, userId, newHash),
  ];
}

export async function changePassword(db, userId, oldHash, newHash, expectedVersion) {
  const [updated] = await db.batch(passwordChangeStatements(db, userId, oldHash, newHash, expectedVersion));
  return updated.meta.changes === 1;
}

export async function getUserEmail(db, userId) {
  if (!db || !userId) return '';
  try {
    const row = await db
      .prepare('SELECT value FROM app_config WHERE key = ?1')
      .bind(`user_email:${userId}`)
      .first();
    return row?.value ? String(row.value).trim().toLowerCase() : '';
  } catch {
    return '';
  }
}

export async function setUserEmail(db, userId, email, { revokeExisting = false } = {}) {
  if (!db || !userId) return;
  const clean = String(email || '').trim().toLowerCase();
  const key = `user_email:${userId}`;
  const writes = [];
  if (revokeExisting) {
    const changed = "COALESCE((SELECT value FROM app_config WHERE key = ?2), '') != ?3";
    writes.push(
      db.prepare(`INSERT INTO app_config (key, value) SELECT ?1, '1' WHERE ${changed}
        ON CONFLICT(key) DO UPDATE SET value = CAST(value AS INTEGER) + 1`)
        .bind(`user_tv:${userId}`, key, clean),
      db.prepare(`DELETE FROM app_config WHERE key = ?1 AND ${changed}`)
        .bind(`login_otp:${userId}`, key, clean)
    );
  }
  writes.push(clean
    ? db.prepare('INSERT OR REPLACE INTO app_config (key, value) VALUES (?1, ?2)').bind(key, clean)
    : db.prepare('DELETE FROM app_config WHERE key = ?1').bind(key));
  await db.batch(writes);
}

export async function getAllUserEmails(db) {
  const map = new Map();
  if (!db) return map;
  try {
    const { results } = await db
      .prepare("SELECT key, value FROM app_config WHERE key >= 'user_email:' AND key < 'user_email;'")
      .all();
    for (const r of results || []) {
      const uid = String(r.key || '').slice('user_email:'.length);
      const val = String(r.value || '').trim().toLowerCase();
      if (uid && val) map.set(uid, val);
    }
  } catch {
    // ignore
  }
  return map;
}

export async function getUserOnboarded(db, userId) {
  if (!db || !userId) return false;
  try {
    const row = await db
      .prepare('SELECT value FROM app_config WHERE key = ?1')
      .bind(`user_onboarded:${userId}`)
      .first();
    return row?.value === '1';
  } catch {
    return false;
  }
}

export async function setUserOnboarded(db, userId) {
  if (!db || !userId) return;
  await db
    .prepare(
      `INSERT INTO app_config (key, value) VALUES (?1, '1')
       ON CONFLICT(key) DO UPDATE SET value = '1'`
    )
    .bind(`user_onboarded:${userId}`)
    .run();
}

export async function getUserEmojiSlots(db, userId) {
  if (!db || !userId) return null;
  try {
    const row = await db
      .prepare('SELECT value FROM app_config WHERE key = ?1')
      .bind(`user_emojis:${userId}`)
      .first();
    if (!row?.value) return null;
    const parsed = JSON.parse(row.value);
    return Array.isArray(parsed) && parsed.length ? normalizeEmojiSlots(parsed) : null;
  } catch {
    return null;
  }
}

export async function setUserEmojiSlots(db, userId, slots) {
  if (!db || !userId) return null;
  if (slots === null) {
    await db
      .prepare('DELETE FROM app_config WHERE key = ?1')
      .bind(`user_emojis:${userId}`)
      .run();
    return null;
  }
  const normalized = normalizeEmojiSlots(slots);
  await db
    .prepare(
      `INSERT INTO app_config (key, value) VALUES (?1, ?2)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`
    )
    .bind(`user_emojis:${userId}`, JSON.stringify(normalized))
    .run();
  return normalized;
}

export async function getUserDisabled(db, userId) {
  if (!db || !userId) return false;
  const row = await db.prepare('SELECT value FROM app_config WHERE key = ?1')
    .bind(`user_disabled:${userId}`).first();
  return Boolean(row?.value && row.value !== '0');
}

export async function setUserDisabled(db, userId, disabled) {
  if (!db || !userId) return;
  if (!disabled) {
    await db
      .prepare('DELETE FROM app_config WHERE key = ?1')
      .bind(`user_disabled:${userId}`)
      .run();
    return;
  }
  await db
    .prepare(
      `INSERT INTO app_config (key, value) VALUES (?1, ?2)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`
    )
    .bind(`user_disabled:${userId}`, String(Date.now()))
    .run();
}

export async function getAllDisabledUsers(db) {
  const set = new Set();
  if (!db) return set;
  try {
    const { results } = await db
      .prepare(
        "SELECT key, value FROM app_config WHERE key >= 'user_disabled:' AND key < 'user_disabled;'"
      )
      .all();
    for (const r of results || []) {
      const uid = String(r.key || '').slice('user_disabled:'.length);
      if (uid && r.value && r.value !== '0') set.add(uid);
    }
  } catch {
    // ignore
  }
  return set;
}

export async function signSessionToken(
  user,
  secret,
  tokenVersion = 0,
  { via = '', otpResetUntil = 0, sessionId = crypto.randomUUID() } = {}
) {
  const now = Date.now();
  const payload = {
    uid: user.id,
    sid: sessionId,
    un: user.username,
    dn: user.displayName,
    col: user.color,
    role: user.role,
    tv: Number.isFinite(Number(tokenVersion)) ? Number(tokenVersion) : 0,
    iat: now,
    exp: now + SESSION_MAX_AGE * 1000,
  };
  const effectiveOtpExp =
    Number.isFinite(Number(otpResetUntil)) && Number(otpResetUntil) > now
      ? Number(otpResetUntil)
      : via === 'email_otp'
        ? now + OTP_PW_RESET_WINDOW_MS
        : 0;
  if (effectiveOtpExp > now) {
    payload.otpExp = effectiveOtpExp;
  }
  const key = await importHmacKey(secret);
  // This proof can revoke a session after an offline logout, but cannot authenticate a request.
  const revocation = `${sessionId}.${payload.exp}`;
  const proof = await crypto.subtle.sign('HMAC', key, encoder.encode(`logout:${revocation}`));
  payload.logout = `${revocation}.${toBase64Url(new Uint8Array(proof))}`;
  const payloadStr = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const sigBuf = await crypto.subtle.sign('HMAC', key, encoder.encode(payloadStr));
  const sigStr = toBase64Url(new Uint8Array(sigBuf));
  return `${payloadStr}.${sigStr}`;
}

export async function verifySessionToken(token, secret) {
  if (!token || !secret || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadStr, sigStr] = parts;
  try {
    const key = await importHmacKey(secret);
    const sigBytes = fromBase64Url(sigStr);
    const ok = await crypto.subtle.verify('HMAC', key, sigBytes, encoder.encode(payloadStr));
    if (!ok) return null;

    const payload = JSON.parse(decoder.decode(fromBase64Url(payloadStr)));
    if (!payload || typeof payload.exp !== 'number' || payload.exp < Date.now()) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader) {
  const map = {};
  if (!cookieHeader) return map;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try { map[key] = decodeURIComponent(val); } catch { /* Ignore malformed cookies. */ }
    }
  }
  return map;
}

export function buildSessionCookie(token, requestUrl, maxAge = SESSION_MAX_AGE) {
  const isHttps = typeof requestUrl === 'string' && requestUrl.startsWith('https://');
  const attrs = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${maxAge}`,
    'HttpOnly',
    'SameSite=Lax',
  ];
  if (isHttps) attrs.push('Secure');
  return attrs.join('; ');
}

export function buildClearSessionCookie(requestUrl) {
  return buildSessionCookie('', requestUrl, 0);
}

export async function revokeRequestSessions(request, env) {
  const cookieToken = parseCookies(request.headers.get('Cookie') || '')[COOKIE_NAME];
  const tokens = new Set([extractRequestToken(request), cookieToken].filter(Boolean));
  const proof = request.headers.get('X-Nian-Logout') || '';
  if (!tokens.size && !proof) return;
  const secret = await getSessionSecret(env);
  if (!secret || !env.DB) throw new Error('Session store unavailable');
  const now = Date.now();
  const ids = new Set();
  for (const token of tokens) {
    const payload = await verifySessionToken(token, secret);
    if (!payload) continue;
    const id = payload.sid || toHex(await sha256Bytes(token));
    ids.add(id);
  }
  const parts = /^([a-f\d-]{36,64})\.(\d{13})\.([\w-]{43})$/.exec(proof);
  if (parts && Number(parts[2]) > now) {
    const key = await importHmacKey(secret);
    const ok = await crypto.subtle.verify('HMAC', key, fromBase64Url(parts[3]),
      encoder.encode(`logout:${parts[1]}.${parts[2]}`));
    if (ok) ids.add(parts[1]);
  }
  const writes = [...ids].map(id =>
    env.DB.prepare('INSERT OR REPLACE INTO app_config (key, value) VALUES (?1, ?2)')
      .bind(`revoked_session:${id}`, String(now + (SESSION_MAX_AGE + 86400) * 1000)));
  if (writes.length) {
    writes.push(env.DB.prepare(`DELETE FROM app_config WHERE key >= 'revoked_session:'
      AND key < 'revoked_session;' AND CAST(value AS INTEGER) < ?1`).bind(now));
    await env.DB.batch(writes);
  }
}

export function extractRequestToken(request) {
  const authHeader = request.headers.get('Authorization') || '';
  if (authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }
  const cookies = parseCookies(request.headers.get('Cookie') || '');
  return cookies[COOKIE_NAME] || '';
}

export async function authenticateRequest(request, env, { includeMultiUser = false } = {}) {
  if (parseCookies(request.headers.get('Cookie') || '').nian_logged_out === '1') return null;
  if (!includeMultiUser && request && typeof request === 'object' && requestAuthCache.has(request)) {
    return requestAuthCache.get(request);
  }

  const token = extractRequestToken(request);
  if (!token) {
    if (!includeMultiUser && request && typeof request === 'object') {
      requestAuthCache.set(request, null);
    }
    return null;
  }

  const secret = await getSessionSecret(env);
  if (!secret) return null;

  const payload = await verifySessionToken(token, secret);
  if (!payload) {
    if (!includeMultiUser && request && typeof request === 'object') {
      requestAuthCache.set(request, null);
    }
    return null;
  }
  const sessionId = payload.sid || toHex(await sha256Bytes(token));

  // Fetch tokenVersion, live D1 user record, isolation pref, disabled flag, emojiSlots (and optional multiUser count) in ONE D1 round-trip
  let currentTv = 0;
  let dbUser = null;
  const defaultIso = getCachedRuntimeSiteConfig().auth?.defaultIsolation !== false;
  let isolationEnabled = defaultIso;
  let userDisabled = false;
  let userEmojiSlots = null;
  let dbPasswordCount = 0;
  if (!env?.DB || !payload.uid) return null;
  const batchStmts = [
    env.DB.prepare('SELECT value FROM app_config WHERE key = ?1').bind(`user_tv:${payload.uid}`),
    env.DB.prepare(
      `SELECT id, username, display_name, password_hash, color, role, created_at
       FROM users
       WHERE id = ?1`
    ).bind(payload.uid),
    env.DB.prepare('SELECT value FROM app_config WHERE key = ?1').bind(
      `user_isolation:${payload.uid}`
    ),
    env.DB.prepare('SELECT value FROM app_config WHERE key = ?1').bind(
      `user_disabled:${payload.uid}`
    ),
    env.DB.prepare('SELECT value FROM app_config WHERE key = ?1').bind(
      `user_emojis:${payload.uid}`
    ),
  ];
  if (includeMultiUser) {
    batchStmts.push(
      env.DB.prepare(
        "SELECT COUNT(*) AS cnt FROM users WHERE password_hash IS NOT NULL AND password_hash != ''"
      )
    );
  }
  batchStmts.push(env.DB.prepare('SELECT value FROM app_config WHERE key = ?1')
    .bind(`revoked_session:${sessionId}`));
  const batchRes = await env.DB.batch(batchStmts);
  if (batchRes.at(-1)?.results?.length) return null;
  const tvRow = batchRes[0]?.results?.[0];
  const parsedTv = Number.parseInt(String(tvRow?.value ?? '0'), 10);
  currentTv = Number.isFinite(parsedTv) && parsedTv > 0 ? parsedTv : 0;

  const r = batchRes[1]?.results?.[0];
  if (r) {
    dbUser = {
      id: r.id,
      username: r.username,
      displayName: r.display_name,
      passwordHash: r.password_hash || '',
      color: normalizeAuthorColor(r.color),
      role: r.role === 'admin' ? 'admin' : 'author',
      createdAt: Number(r.created_at || 0),
    };
  }

  const rawIso = batchRes[2]?.results?.[0]?.value;
  if (rawIso !== undefined && rawIso !== null) {
    const v = String(rawIso).trim().toLowerCase();
    isolationEnabled = v !== '0' && v !== 'off' && v !== 'false';
  }

  const rawDisabled = batchRes[3]?.results?.[0]?.value;
  userDisabled = Boolean(rawDisabled && rawDisabled !== '0');

  const rawEmojis = batchRes[4]?.results?.[0]?.value;
  if (rawEmojis) {
    try {
      const parsed = JSON.parse(rawEmojis);
      if (Array.isArray(parsed) && parsed.length) {
        userEmojiSlots = normalizeEmojiSlots(parsed);
      }
    } catch {
      // ignore
    }
  }

  if (includeMultiUser) {
    dbPasswordCount = Number(batchRes[5]?.results?.[0]?.cnt || 0);
  }

  if (userDisabled) {
    return null;
  }

  // Reject tokens issued prior to a password change (tokenVersion stored in app_config)
  const payloadTv = Number.isFinite(Number(payload.tv)) ? Number(payload.tv) : 0;
  if (payloadTv !== currentTv) {
    return null;
  }

  // Prefer live D1 user record so nickname/color edits reflect immediately
  let user = null;
  if (dbUser) {
    user = {
      id: dbUser.id,
      username: dbUser.username,
      displayName: dbUser.displayName,
      color: dbUser.color,
      role: dbUser.role,
      emojiSlots: userEmojiSlots,
    };
  } else {
    const envUser = getConfiguredUsers(env).find((u) => u.id === payload.uid);
    if (envUser) {
      user = {
        id: envUser.id,
        username: envUser.username,
        displayName: envUser.displayName,
        color: envUser.color,
        role: envUser.role,
        emojiSlots: userEmojiSlots,
      };
    }
  }

  if (!user) return null;

  const now = Date.now();
  const shouldRefresh = !payload.sid || now - (payload.iat || 0) > REFRESH_THRESHOLD_MS;
  const otpExp = Number(payload.otpExp || 0);
  const viaEmailOtp = Number.isFinite(otpExp) && otpExp > now;
  const result = {
    user,
    token,
    sessionId,
    tokenVersion: currentTv,
    shouldRefresh,
    viaEmailOtp,
    otpResetUntil: viaEmailOtp ? otpExp : 0,
    isolationEnabled,
  };
  if (includeMultiUser) {
    const envUsers = getConfiguredUsers(env);
    result.multiUser = Math.max(dbPasswordCount, envUsers.length) > 1;
  }
  if (request && typeof request === 'object') {
    requestAuthCache.set(request, result);
  }
  return result;
}

export async function syncUserToDb(db, user, passwordHash = null) {
  if (!db) return;
  const now = Date.now();
  if (passwordHash) {
    await db
      .prepare(
        `INSERT INTO users (id, username, display_name, password_hash, color, role, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
         ON CONFLICT(id) DO UPDATE SET
           username = excluded.username,
           display_name = excluded.display_name,
           password_hash = excluded.password_hash,
           color = excluded.color,
           role = excluded.role
         WHERE COALESCE(users.password_hash, '') = ''`
      )
      .bind(user.id, user.username, user.displayName, passwordHash, user.color, user.role, now)
      .run();
  } else {
    await db
      .prepare(
        `INSERT INTO users (id, username, display_name, color, role, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT(id) DO NOTHING`
      )
      .bind(user.id, user.username, user.displayName, user.color, user.role, now)
      .run();
  }
}

export function toPublicUser(u) {
  return {
    id: u.id,
    username: u.username,
    displayName: u.displayName,
    color: normalizeAuthorColor(u.color),
    role: u.role === 'admin' ? 'admin' : 'author',
  };
}

export async function getUserIsolationEnabled(db, userId, defaultOverride = null) {
  const fallback =
    typeof defaultOverride === 'boolean'
      ? defaultOverride
      : getCachedRuntimeSiteConfig().auth?.defaultIsolation !== false;
  if (!db || !userId) return fallback;
  try {
    const row = await db
      .prepare('SELECT value FROM app_config WHERE key = ?1')
      .bind(`user_isolation:${userId}`)
      .first();
    if (!row || row.value == null) return fallback;
    const v = String(row.value).trim().toLowerCase();
    return v !== '0' && v !== 'off' && v !== 'false';
  } catch {
    return fallback;
  }
}

export async function setUserIsolationEnabled(db, userId, enabled) {
  if (!db || !userId) return;
  await db
    .prepare(
      `INSERT INTO app_config (key, value) VALUES (?1, ?2)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`
    )
    .bind(`user_isolation:${userId}`, enabled ? '1' : '0')
    .run();
}

/**
 * Resolves the full viewer access scope for a request:
 * - Unauthenticated visitor -> `{ authenticated: false, user: null, authorId: null, publicOnly: true }`
 *   (sees ONLY public plaza tags `is_public = 1` and notes in public tags).
 * - Authenticated author -> `{ authenticated: true, user, authorId: isolation ? user.id : null, publicOnly: false }`
 *   (sees hidden-from-plaza tags too; scoped to own notes when isolation is ON).
 */
export async function resolveViewerScope(request, env, { includeMultiUser = false } = {}) {
  if (!env?.DB) {
    return {
      authenticated: false,
      user: null,
      authorId: null,
      publicOnly: true,
      isolationEnabled: false,
      multiUser: false,
      shouldRefresh: false,
    };
  }
  const auth = await authenticateRequest(request, env, { includeMultiUser });
  if (!auth || !auth.user?.id) {
    return {
      authenticated: false,
      user: null,
      authorId: null,
      publicOnly: true,
      isolationEnabled: false,
      multiUser: false,
      shouldRefresh: false,
    };
  }
  const enabled = auth.isolationEnabled !== false;
  return {
    authenticated: true,
    user: auth.user,
    authorId: enabled ? auth.user.id : null,
    publicOnly: false,
    isolationEnabled: enabled,
    multiUser: Boolean(auth.multiUser),
    shouldRefresh: Boolean(auth.shouldRefresh),
  };
}

export function buildBootstrapViewer(scope) {
  if (!scope || !scope.authenticated || !scope.user) {
    return {
      authenticated: false,
      user: null,
      isolationEnabled: false,
      multiUser: Boolean(scope?.multiUser),
      shouldRefresh: false,
    };
  }
  return {
    authenticated: true,
    user: scope.user,
    isolationEnabled: Boolean(scope.isolationEnabled),
    multiUser: Boolean(scope.multiUser),
    shouldRefresh: Boolean(scope.shouldRefresh),
  };
}

export async function resolveIsolationAuthorId(request, env) {
  const scope = await resolveViewerScope(request, env);
  return scope.authorId;
}

export function logServerError(scope, err, extra = {}) {
  try {
    console.error(
      JSON.stringify({
        level: 'error',
        scope: String(scope || 'worker'),
        message: String(err?.message || err || 'unknown error'),
        ...extra,
        ts: Date.now(),
      })
    );
  } catch {
    // ignore logging failures
  }
}

export function getClientIp(request) {
  const cfIp = request.headers.get('CF-Connecting-IP');
  if (cfIp) return cfIp.trim().slice(0, 64);
  const xff = request.headers.get('X-Forwarded-For');
  if (xff) return xff.split(',')[0].trim().slice(0, 64);
  return 'unknown';
}

async function readRateLimitBucket(db, key, now) {
  if (!db || !key) return { count: 0, resetAt: now + LOGIN_WINDOW_MS, raw: null };
  try {
    const row = await db.prepare('SELECT value FROM app_config WHERE key = ?1').bind(key).first();
    if (!row?.value) return { count: 0, resetAt: now + LOGIN_WINDOW_MS, raw: null };
    const parsed = JSON.parse(row.value);
    if (!parsed || typeof parsed.resetAt !== 'number' || now >= parsed.resetAt) {
      return { count: 0, resetAt: now + LOGIN_WINDOW_MS, raw: row.value };
    }
    return { count: Number(parsed.count || 0), resetAt: parsed.resetAt, raw: row.value };
  } catch {
    return { count: 0, resetAt: now + LOGIN_WINDOW_MS, raw: null };
  }
}

export async function checkLoginRateLimit(db, { accountKey = '', ip = '' } = {}) {
  if (!db) return { allowed: true, retryAfterSec: 0 };
  const now = Date.now();
  const checks = [];
  if (accountKey) checks.push({ key: `rl_login_acc:${accountKey}`, max: LOGIN_MAX_ACCOUNT_FAILS });
  if (ip && ip !== 'unknown') checks.push({ key: `rl_login_ip:${ip}`, max: LOGIN_MAX_IP_FAILS });
  for (const item of checks) {
    const bucket = await readRateLimitBucket(db, item.key, now);
    if (bucket.count >= item.max && bucket.resetAt > now) {
      return {
        allowed: false,
        retryAfterSec: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
      };
    }
  }
  return { allowed: true, retryAfterSec: 0 };
}

// Admit password checks only after atomically reserving space in every applicable bucket.
export async function reservePasswordAttempt(db, { accountKey, ip }) {
  const account = `rl_login_acc:${accountKey}`;
  const ipKey = ip && ip !== 'unknown' ? `rl_login_ip:${ip}` : '';
  const now = Date.now();
  const { results } = await db.prepare(`WITH buckets(key, cap) AS (VALUES (?1, ?2), (?3, ?4)),
    available AS MATERIALIZED (
      SELECT b.key, CASE WHEN json_extract(a.value, '$.resetAt') > ?5
        THEN json_extract(a.value, '$.count') ELSE 0 END AS used,
        CASE WHEN json_extract(a.value, '$.resetAt') > ?5
        THEN json_extract(a.value, '$.resetAt') ELSE ?6 END AS deadline, b.cap
      FROM buckets b LEFT JOIN app_config a ON a.key = b.key WHERE b.key != ''
    ) INSERT INTO app_config (key, value)
      SELECT key, json_object('count', used + 1, 'resetAt', deadline) FROM available
      WHERE NOT EXISTS (SELECT 1 FROM available WHERE used >= cap)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value RETURNING key, value`)
    .bind(account, LOGIN_MAX_ACCOUNT_FAILS, ipKey, LOGIN_MAX_IP_FAILS, now, now + LOGIN_WINDOW_MS).all();
  await pruneRateLimitBuckets(db, now);
  if (!results?.length) return { allowed: false, retryAfterSec: Math.ceil(LOGIN_WINDOW_MS / 1000) };
  return { allowed: true, reservations: results };
}

export async function releasePasswordAttempt(db, reservations) {
  await db.batch(reservations.map(({ key, value }) => db.prepare(`UPDATE app_config SET value =
    json_set(value, '$.count', MAX(0, json_extract(value, '$.count') - 1))
    WHERE key = ?1 AND json_extract(value, '$.resetAt') = ?2`)
    .bind(key, JSON.parse(value).resetAt)));
}

async function pruneRateLimitBuckets(db, now) {
  if (Math.random() >= 0.05) return;
  await db.prepare(`DELETE FROM app_config WHERE key IN (
    SELECT key FROM app_config WHERE key GLOB 'rl_login_*'
    AND CASE WHEN json_valid(value) THEN json_extract(value, '$.resetAt') <= ?1 ELSE 1 END
    LIMIT 40
  )`).bind(now).run().catch(() => {});
}

export async function recordLoginFailure(db, { accountKey = '', ip = '' } = {}) {
  if (!db) return;
  const now = Date.now();
  const keys = [];
  if (accountKey) keys.push(`rl_login_acc:${accountKey}`);
  if (ip && ip !== 'unknown') keys.push(`rl_login_ip:${ip}`);
  for (const key of keys) {
    await db.prepare(`INSERT INTO app_config (key, value)
      VALUES (?1, json_object('count', 1, 'resetAt', ?2))
      ON CONFLICT(key) DO UPDATE SET value =
        CASE WHEN json_valid(app_config.value) AND json_extract(app_config.value, '$.resetAt') > ?3
        THEN json_set(app_config.value, '$.count', json_extract(app_config.value, '$.count') + 1)
        ELSE excluded.value END`).bind(key, now + LOGIN_WINDOW_MS, now).run();
  }
  await pruneRateLimitBuckets(db, now);
}

export async function clearLoginFailure(db, { accountKey = '' } = {}) {
  if (!db || !accountKey) return;
  try {
    await db.prepare('DELETE FROM app_config WHERE key = ?1').bind(`rl_login_acc:${accountKey}`).run();
  } catch {
    // non-fatal
  }
}

export function jsonResponse(data, status = 200, extraHeaders = {}) {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  return new Response(JSON.stringify(data), { status, headers });
}

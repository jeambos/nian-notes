import {
  authenticateRequest,
  buildSessionCookie,
  getConfiguredUsers,
  getSessionSecret,
  jsonResponse,
  signSessionToken,
} from '../../_lib/auth.js';
import { normalizeAuthorColor } from '../../_lib/colors.js';
import { isEmailConfigured, maskEmailAddress } from '../../_lib/email.js';
import { getAuthExtensionCapabilities } from '../../_lib/extensions/auth-hooks.js';
import { getRuntimeSiteSettings } from '../../_lib/site-settings.js';

function mapDbUsers(rows) {
  return (rows || []).map((r) => ({
    id: r.id,
    username: r.username,
    displayName: r.display_name,
    passwordHash: r.password_hash || '',
    color: normalizeAuthorColor(r.color),
    role: r.role === 'admin' ? 'admin' : 'author',
    createdAt: Number(r.created_at || 0),
  }));
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const emailEnabled = isEmailConfigured(env);
  const envUsers = getConfiguredUsers(env);
  const authCapabilities = getAuthExtensionCapabilities(env);

  const [auth, siteSnap] = await Promise.all([
    authenticateRequest(request, env),
    getRuntimeSiteSettings(env),
  ]);
  const liveCfg = siteSnap.config;
  const isPrivateSite = liveCfg.privacy.siteVisibility === 'private_site';
  // In private_site mode, hide author picker by default unless admin explicitly enabled it
  const hasExplicitPickerSetting = typeof siteSnap?.overrides?.login?.showAuthorPicker === 'boolean';
  const showAuthorPicker = isPrivateSite
    ? hasExplicitPickerSetting && liveCfg.login.showAuthorPicker === true
    : liveCfg.login.showAuthorPicker !== false;
  const registrationMode = liveCfg.auth.registrationMode;
  const maxUsers = liveCfg.auth.maxUsers;
  const allowColorReuse = liveCfg.auth.allowColorReuse;

  if (!auth) {
    let dbUsers = [];
    const emailMap = new Map();
    const disabledSet = new Set();
    if (env?.DB) {
      const [usersRes, emailsRes, disabledRes] = await env.DB.batch([
        env.DB.prepare(
          `SELECT id, username, display_name, password_hash, color, role, created_at
           FROM users
           ORDER BY created_at ASC, id ASC`
        ),
        env.DB.prepare(
          "SELECT key, value FROM app_config WHERE key >= 'user_email:' AND key < 'user_email;'"
        ),
        env.DB.prepare(
          "SELECT key, value FROM app_config WHERE key >= 'user_disabled:' AND key < 'user_disabled;'"
        ),
      ]);
      dbUsers = mapDbUsers(usersRes?.results);
      for (const r of emailsRes?.results || []) {
        const uid = String(r.key || '').slice('user_email:'.length);
        const val = String(r.value || '').trim().toLowerCase();
        if (uid && val) emailMap.set(uid, val);
      }
      for (const r of disabledRes?.results || []) {
        const uid = String(r.key || '').slice('user_disabled:'.length);
        if (uid && r.value && r.value !== '0') disabledSet.add(uid);
      }
    }

    const dbAllPasswordUsers = dbUsers.filter((u) => Boolean(u.passwordHash));
    const dbActivePasswordUsers = dbAllPasswordUsers.filter((u) => !disabledSet.has(u.id));
    const totalCount = Math.max(dbAllPasswordUsers.length, envUsers.length);
    const needsSetup = dbAllPasswordUsers.length === 0 && envUsers.length === 0;
    const multiUser = totalCount > 1;
    // Align usedColors with register.js (includes disabled non-archived accounts so UI never offers a 409 color)
    const usedColors = Array.from(new Set(dbAllPasswordUsers.map((u) => u.color)));

    const authors = [];
    if (showAuthorPicker) {
      const dbMap = new Map(dbUsers.map((u) => [u.id, u]));
      for (const u of dbActivePasswordUsers) {
        const email = emailMap.get(u.id) || '';
        authors.push({
          id: u.id,
          displayName: u.displayName,
          color: u.color,
          hasEmail: Boolean(email),
          maskedEmail: !isPrivateSite && email ? maskEmailAddress(email) : '',
        });
      }
      for (const eu of envUsers) {
        if (dbMap.has(eu.id) && dbMap.get(eu.id).passwordHash) continue;
        if (disabledSet.has(eu.id)) continue;
        const email = emailMap.get(eu.id) || '';
        authors.push({
          id: eu.id,
          displayName: eu.displayName,
          color: eu.color,
          hasEmail: Boolean(email),
          maskedEmail: !isPrivateSite && email ? maskEmailAddress(email) : '',
        });
      }
    }

    return jsonResponse({
      authenticated: false,
      needsSetup,
      multiUser,
      emailEnabled,
      showAuthorPicker,
      registrationMode,
      maxUsers,
      allowColorReuse,
      activeUserCount: totalCount,
      usedColors: registrationMode !== 'closed' ? usedColors : [],
      authCapabilities,
      authors,
      user: null,
    });
  }

  let dbPasswordCount = 0;
  let onboarded = false;
  let isolationEnabled = liveCfg.auth.defaultIsolation;
  if (env?.DB) {
    const [countRes, onboardRes, isolationRes] = await env.DB.batch([
      env.DB.prepare(
        "SELECT COUNT(*) AS cnt FROM users WHERE password_hash IS NOT NULL AND password_hash != ''"
      ),
      env.DB.prepare('SELECT value FROM app_config WHERE key = ?1').bind(
        `user_onboarded:${auth.user.id}`
      ),
      env.DB.prepare('SELECT value FROM app_config WHERE key = ?1').bind(
        `user_isolation:${auth.user.id}`
      ),
    ]);
    dbPasswordCount = Number(countRes?.results?.[0]?.cnt || 0);
    onboarded = onboardRes?.results?.[0]?.value === '1';
    const rawIso = isolationRes?.results?.[0]?.value;
    if (rawIso !== undefined && rawIso !== null) {
      const v = String(rawIso).trim().toLowerCase();
      isolationEnabled = v !== '0' && v !== 'off' && v !== 'false';
    }
  }

  const multiUser = Math.max(dbPasswordCount, envUsers.length) > 1;
  const headers = {};
  let nextToken = auth.token;
  if (auth.shouldRefresh) {
    const secret = await getSessionSecret(env);
    if (secret) {
      nextToken = await signSessionToken(auth.user, secret, auth.tokenVersion, {
        sessionId: auth.sessionId,
        otpResetUntil: auth.otpResetUntil || 0,
      });
      headers['Set-Cookie'] = buildSessionCookie(nextToken, request.url);
    }
  }

  const needsOnboarding = auth.user.role !== 'admin' && !onboarded;

  return jsonResponse(
    {
      authenticated: true,
      needsSetup: false,
      multiUser,
      emailEnabled,
      showAuthorPicker,
      registrationMode,
      maxUsers,
      allowColorReuse,
      authCapabilities,
      needsOnboarding,
      canSetPasswordDirectly: Boolean(auth.viaEmailOtp),
      isolationEnabled,
      user: { ...auth.user, isolationEnabled },
      token: nextToken,
    },
    200,
    headers
  );
}

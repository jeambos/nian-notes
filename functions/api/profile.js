import { isValidAuthorColor } from '../_lib/colors.js';
import {
  authenticateRequest,
  buildSessionCookie,
  passwordChangeStatements,
  reservePasswordAttempt,
  releasePasswordAttempt,
  getClientIp,
  getDbUserById,
  getSessionSecret,
  getUserEmojiSlots,
  getUserIsolationEnabled,
  hashPassword,
  jsonResponse,
  logServerError,
  signSessionToken,
  toPublicUser,
  verifyStoredPasswordHash,
} from '../_lib/auth.js';
import { normalizeEmojiSlots } from '../_lib/site-config.js';
import { getRuntimeSiteSettings } from '../_lib/site-settings.js';

export async function onRequestPut(context) {
  const { request, env } = context;
  if (!env.DB) {
    return jsonResponse({ error: '尚未绑定 D1 数据库 (DB)' }, 500);
  }

  const auth = await authenticateRequest(request, env);
  if (!auth) {
    return jsonResponse({ error: '未登录或登录已过期' }, 401);
  }

  const dbUser = await getDbUserById(env.DB, auth.user.id);
  if (!dbUser) {
    return jsonResponse({ error: '用户记录不存在' }, 404);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: '请求格式无效' }, 400);
  }

  let nextDisplayName = dbUser.displayName;
  let nextColor = dbUser.color;
  let nextPasswordHash;
  let changedPassword = false;

  if (typeof body?.displayName === 'string') {
    const trimmed = body.displayName.trim();
    if (!trimmed || trimmed.length > 24) {
      return jsonResponse({ error: '落款昵称需为 1-24 个字符' }, 400);
    }
    nextDisplayName = trimmed;
  }

  const siteSnap = await getRuntimeSiteSettings(env);

  if (typeof body?.color === 'string') {
    if (!isValidAuthorColor(body.color)) {
      return jsonResponse({ error: '不支持的颜色选项' }, 400);
    }
    if (body.color !== dbUser.color && !siteSnap.config.auth.allowColorReuse) {
      const colorOwner = await env.DB.prepare(
        "SELECT id FROM users WHERE color = ?1 AND id != ?2 AND password_hash IS NOT NULL AND password_hash != ''"
      )
        .bind(body.color, dbUser.id)
        .first();
      if (colorOwner) {
        return jsonResponse({ error: '该代表颜色已被其他作者使用，请换一个' }, 409);
      }
    }
    nextColor = body.color;
  }

  if (typeof body?.newPassword === 'string' && body.newPassword.length > 0) {
    const currentPassword = typeof body?.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword = body.newPassword;

    if (newPassword.length < 6 || newPassword.length > 128) {
      return jsonResponse({ error: '新密码需为 6-128 位' }, 400);
    }
    // Users who just signed in via one-time email OTP can set a new password directly
    // without needing to know their old/initial password.
    if (dbUser.passwordHash && !auth.viaEmailOtp) {
      const clientIp = getClientIp(request);
      const pwKey = `pw:${dbUser.id}`;
      const rl = await reservePasswordAttempt(env.DB, { accountKey: pwKey, ip: clientIp });
      if (!rl.allowed) {
        return jsonResponse(
          { error: '当前密码错误次数过多，请稍后再试', retryAfterSeconds: rl.retryAfterSec },
          429,
          { 'Retry-After': String(rl.retryAfterSec) }
        );
      }
      const ok = await verifyStoredPasswordHash(currentPassword, dbUser.passwordHash);
      if (!ok) {
        return jsonResponse({ error: '当前密码不正确' }, 400);
      }
      await releasePasswordAttempt(env.DB, rl.reservations);
    }
    nextPasswordHash = await hashPassword(newPassword);
    changedPassword = true;
  }

  let isolationEnabled = null;
  if (typeof body?.isolationEnabled === 'boolean') {
    isolationEnabled = body.isolationEnabled;
  }

  let emojiSlotsInput = undefined;
  if (body?.emojiSlots === null || Array.isArray(body?.emojiSlots)) {
    emojiSlotsInput = body.emojiSlots;
  }

  const versionKey = `user_tv:${dbUser.id}`;
  const newVersion = auth.tokenVersion + (changedPassword ? 1 : 0);
  const db = env.DB;
  const expectedHash = changedPassword ? nextPasswordHash : dbUser.passwordHash;
  const versionMatches = 'COALESCE((SELECT CAST(value AS INTEGER) FROM app_config WHERE key = ?4), 0) = ?5';
  const writes = [
    db.prepare(`UPDATE users SET display_name = COALESCE(?1, display_name), color = COALESCE(?2, color)
      WHERE id = ?3 AND ${versionMatches} AND COALESCE(password_hash, '') = ?6`)
      .bind(typeof body?.displayName === 'string' ? nextDisplayName : null,
        typeof body?.color === 'string' ? nextColor : null, dbUser.id, versionKey, auth.tokenVersion, dbUser.passwordHash),
  ];
  if (changedPassword) {
    writes.push(...passwordChangeStatements(db, dbUser.id, dbUser.passwordHash, nextPasswordHash, auth.tokenVersion));
  }
  const prefs = [];
  if (isolationEnabled !== null) prefs.push([`user_isolation:${dbUser.id}`, isolationEnabled ? '1' : '0']);
  if (emojiSlotsInput !== undefined) {
    prefs.push([`user_emojis:${dbUser.id}`, emojiSlotsInput === null ? null : JSON.stringify(normalizeEmojiSlots(emojiSlotsInput))]);
  }
  for (const [key, value] of prefs) {
    const guard = `EXISTS (SELECT 1 FROM users WHERE id = ?3 AND COALESCE(password_hash, '') = ?6)
      AND ${versionMatches}`;
    // Explicitly retain parameter ?2 in both statements for D1's positional binding.
    const sql = value === null
      ? `DELETE FROM app_config WHERE key = ?1 AND ?2 IS NULL AND ${guard}`
      : `INSERT OR REPLACE INTO app_config (key, value) SELECT ?1, ?2 WHERE ${guard}`;
    writes.push(db.prepare(sql).bind(key, value, dbUser.id, versionKey, newVersion, expectedHash));
  }
  let emojiSlots;
  try {
    const [updated] = await db.batch(writes);
    if (updated.meta.changes !== 1) {
      return jsonResponse({ error: '账号凭证已更新，请重新登录' }, 409);
    }
    [isolationEnabled, emojiSlots] = await Promise.all([
      getUserIsolationEnabled(db, dbUser.id, siteSnap.config.auth.defaultIsolation),
      getUserEmojiSlots(db, dbUser.id),
    ]);
  } catch (err) {
    logServerError('api/profile:PUT', err);
    return jsonResponse({ error: '保存设置失败' }, 500);
  }

  const updatedUser = {
    ...toPublicUser({
      ...dbUser,
      displayName: nextDisplayName,
      color: nextColor,
    }),
    isolationEnabled,
    emojiSlots,
  };

  const token = changedPassword
    ? await signSessionToken(updatedUser, await getSessionSecret(env), newVersion, { sessionId: auth.sessionId })
    : undefined;

  return jsonResponse(
    {
      user: updatedUser,
      isolationEnabled,
      token,
      changedPassword,
    },
    200,
    token ? { 'Set-Cookie': buildSessionCookie(token, request.url) } : {}
  );
}

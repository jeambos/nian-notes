import { isValidAuthorColor } from '../../_lib/colors.js';
import {
  buildSessionCookie,
  checkLoginRateLimit,
  getClientIp,
  getSessionSecret,
  hashPassword,
  jsonResponse,
  logServerError,
  recordLoginFailure,
  setUserEmail,
  signSessionToken,
  toPublicUser,
} from '../../_lib/auth.js';
import { normalizeEmailAddress } from '../../_lib/email.js';
import { afterRegister, beforeRegister } from '../../_lib/extensions/auth-hooks.js';
import { getRuntimeSiteSettings } from '../../_lib/site-settings.js';
import { ensureInviteCodesTable, validateInviteCode } from './invites.js';

export async function onRequestPost(context) {
  const { request, env, ctx } = context;
  if (!env?.DB) {
    return jsonResponse({ error: '尚未绑定 D1 数据库 (DB)' }, 500);
  }

  const siteSnap = await getRuntimeSiteSettings(env);
  const { registrationMode, maxUsers, allowColorReuse } = siteSnap.config.auth;
  if (registrationMode === 'closed') {
    return jsonResponse({ error: '当前站点未开放注册，请联系管理员添加账号' }, 403);
  }

  const clientIp = getClientIp(request);
  const rl = await checkLoginRateLimit(env.DB, { ip: clientIp });
  if (!rl.allowed) {
    return jsonResponse(
      { error: '操作过于频繁，请稍后再试', retryAfterSeconds: rl.retryAfterSec },
      429,
      { 'Retry-After': String(rl.retryAfterSec) }
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: '请求格式无效' }, 400);
  }

  const username = typeof body?.username === 'string' ? body.username.trim() : '';
  const displayName = typeof body?.displayName === 'string' ? body.displayName.trim() : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  const color = typeof body?.color === 'string' ? body.color.trim() : '';
  const rawEmail = typeof body?.email === 'string' ? body.email.trim() : '';
  const email = rawEmail ? normalizeEmailAddress(rawEmail) : '';
  const inviteCode = typeof body?.inviteCode === 'string' ? body.inviteCode.trim().toUpperCase() : '';
  const phone = typeof body?.phone === 'string' ? body.phone.trim() : '';
  const smsCode = typeof body?.smsCode === 'string' ? body.smsCode.trim() : '';

  if (!username || username.length > 32) {
    return jsonResponse({ error: '请填写 1-32 字的登录账号' }, 400);
  }
  if (!displayName || displayName.length > 24) {
    return jsonResponse({ error: '请填写 1-24 字的落款昵称' }, 400);
  }
  if (password.length < 6 || password.length > 128) {
    return jsonResponse({ error: '密码需为 6-128 位' }, 400);
  }
  if (!isValidAuthorColor(color)) {
    return jsonResponse({ error: '请选择有效的代表颜色' }, 400);
  }
  if (rawEmail && !email) {
    return jsonResponse({ error: '预留邮箱格式不正确' }, 400);
  }

  // Enforce maxUsers quota (default 12 for private self-hosted instances)
  const countRow = await env.DB.prepare(
    "SELECT COUNT(*) AS cnt FROM users WHERE password_hash IS NOT NULL AND password_hash != ''"
  ).first();
  if (Number(countRow?.cnt || 0) >= maxUsers) {
    return jsonResponse({ error: `本站作者名额已满（上限 ${maxUsers} 人）` }, 403);
  }

  // Invite mode requires a valid invite code
  if (registrationMode === 'invite') {
    await ensureInviteCodesTable(env.DB);
    const inv = await validateInviteCode(env.DB, inviteCode);
    if (!inv.valid) {
      await recordLoginFailure(env.DB, { ip: clientIp });
      return jsonResponse({ error: inv.reason || '邀请码无效' }, 403);
    }
  }

  // Run site-owner custom beforeRegister hook (SMS / Turnstile / allowlist)
  const hookRes = await beforeRegister({
    username,
    displayName,
    email,
    phone,
    smsCode,
    inviteCode,
    customPayload: body?.customPayload,
    env,
    request,
  });
  if (!hookRes?.ok) {
    return jsonResponse({ error: hookRes?.error || '注册校验未通过' }, 403);
  }

  const existing = await env.DB.prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?1)')
    .bind(username)
    .first();
  if (existing) {
    await recordLoginFailure(env.DB, { ip: clientIp });
    return jsonResponse({ error: '该登录账号已被使用' }, 409);
  }

  if (!allowColorReuse) {
    const colorOwner = await env.DB.prepare(
      "SELECT id FROM users WHERE color = ?1 AND password_hash IS NOT NULL AND password_hash != ''"
    )
      .bind(color)
      .first();
    if (colorOwner) {
      return jsonResponse({ error: '该代表颜色已被其他作者使用，请选择其他颜色' }, 409);
    }
  }

  const secret = await getSessionSecret(env);
  if (!secret) {
    return jsonResponse({ error: '服务端缺少签名密钥配置' }, 500);
  }

  // Compute PBKDF2 hash BEFORE mutating DB so slow hashing never widens TOCTOU windows
  const id = `u_${crypto.randomUUID().slice(0, 8)}`;
  const passwordHash = await hashPassword(password);
  const now = Date.now();

  // Atomically consume invite code slot BEFORE conditional user insert
  let inviteConsumed = false;
  if (registrationMode === 'invite') {
    const consumeRes = await env.DB.prepare(
      `UPDATE invite_codes
       SET used_count = used_count + 1
       WHERE code = ?1
         AND revoked_at IS NULL
         AND (expires_at IS NULL OR expires_at >= ?2)
         AND used_count < max_uses`
    )
      .bind(inviteCode, now)
      .run();
    if (Number(consumeRes?.meta?.changes || 0) !== 1) {
      await recordLoginFailure(env.DB, { ip: clientIp });
      return jsonResponse({ error: '邀请码已失效或已被使用' }, 409);
    }
    inviteConsumed = true;
  }

  const rollbackInvite = async () => {
    if (!inviteConsumed) return;
    await env.DB.prepare(
      'UPDATE invite_codes SET used_count = MAX(0, used_count - 1) WHERE code = ?1'
    )
      .bind(inviteCode)
      .run()
      .catch(() => {});
  };

  try {
    // Conditional atomic insert enforces maxUsers + case-insensitive username uniqueness under concurrency
    const insertRes = await env.DB.prepare(
      `INSERT INTO users (id, username, display_name, password_hash, color, role, created_at)
       SELECT ?1, ?2, ?3, ?4, ?5, 'author', ?6
       WHERE (SELECT COUNT(*) FROM users WHERE password_hash IS NOT NULL AND password_hash != '') < ?7
         AND NOT EXISTS (SELECT 1 FROM users WHERE LOWER(username) = LOWER(?2))`
    )
      .bind(id, username, displayName, passwordHash, color, now, maxUsers)
      .run();

    if (Number(insertRes?.meta?.changes || 0) !== 1) {
      await rollbackInvite();
      await recordLoginFailure(env.DB, { ip: clientIp });
      return jsonResponse({ error: '该账号已被占用或本站作者名额已满' }, 409);
    }
    if (email) {
      await setUserEmail(env.DB, id, email);
    }
    // Count open-mode registrations against IP window to throttle automated spam
    if (registrationMode === 'open') {
      await recordLoginFailure(env.DB, { ip: clientIp });
    }
  } catch (err) {
    await rollbackInvite();
    logServerError('api/auth/register:POST', err);
    return jsonResponse({ error: '注册失败，请稍后再试' }, 500);
  }

  const publicUser = toPublicUser({
    id,
    username,
    displayName,
    color,
    role: 'author',
  });
  const token = await signSessionToken(publicUser, secret, 0);
  const cookie = buildSessionCookie(token, request.url);

  if (ctx?.waitUntil) {
    ctx.waitUntil(Promise.resolve(afterRegister({ user: publicUser, env, request })).catch(() => {}));
  } else {
    await Promise.resolve(afterRegister({ user: publicUser, env, request })).catch(() => {});
  }

  return jsonResponse(
    {
      user: { ...publicUser, isolationEnabled: siteSnap.config.auth.defaultIsolation, emojiSlots: null },
      token,
      multiUser: true,
      needsOnboarding: true,
    },
    201,
    { 'Set-Cookie': cookie }
  );
}

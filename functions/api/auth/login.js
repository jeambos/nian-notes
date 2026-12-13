import {
  buildSessionCookie,
  reservePasswordAttempt,
  releasePasswordAttempt,
  getAuthModeStatus,
  getClientIp,
  getSessionSecret,
  getUserDisabled,
  getUserEmojiSlots,
  getUserOnboarded,
  hashPassword,
  jsonResponse,
  signSessionToken,
  syncUserToDb,
  toPublicUser,
  verifyPassword,
  verifyStoredPasswordHash,
} from '../../_lib/auth.js';

export async function onRequestPost(context) {
  const { request, env } = context;

  const status = await getAuthModeStatus(env);
  if (status.needsSetup) {
    return jsonResponse({ error: '尚未创建作者账号，请先完成初始化设置', needsSetup: true }, 400);
  }

  const secret = await getSessionSecret(env);
  if (!secret) {
    return jsonResponse({ error: '服务端缺少签名密钥配置' }, 500);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: '请求格式无效' }, 400);
  }

  const userId = typeof body?.userId === 'string' ? body.userId.trim() : '';
  const username = typeof body?.username === 'string' ? body.username.trim() : '';
  const password = typeof body?.password === 'string' ? body.password : '';

  if (!password || password.length > 128) {
    return jsonResponse({ error: !password ? '请输入密码' : '密码长度超出限制' }, 400);
  }

  const clientIp = getClientIp(request);
  const accountKey = (userId || username || 'single').toLowerCase().slice(0, 64);
  const rl = await reservePasswordAttempt(env.DB, { accountKey, ip: clientIp });
  if (!rl.allowed) {
    const mins = Math.max(1, Math.ceil(rl.retryAfterSec / 60));
    return jsonResponse(
      { error: `登录尝试过于频繁，请约 ${mins} 分钟后再试`, retryAfterSeconds: rl.retryAfterSec },
      429,
      { 'Retry-After': String(rl.retryAfterSec) }
    );
  }

  // Merge DB users (primary, supports profile/password edits) with env users fallback
  const dbMap = new Map(status.dbUsers.map((u) => [u.id, u]));
  const candidates = [];

  for (const dbUser of status.dbUsers) {
    if (dbUser.passwordHash) {
      candidates.push({ source: 'db', user: dbUser });
    }
  }
  for (const envUser of status.envUsers) {
    const existing = dbMap.get(envUser.id);
    if (existing && existing.passwordHash) continue;
    candidates.push({
      source: 'env',
      user: existing
        ? { ...envUser, displayName: existing.displayName, color: existing.color }
        : envUser,
    });
  }

  let matched = null;

  const checkCandidate = async (entry) => {
    if (entry.source === 'db') {
      return verifyStoredPasswordHash(password, entry.user.passwordHash);
    }
    return verifyPassword(password, entry.user.password, entry.user.passwordHash);
  };

  if (userId) {
    const entry = candidates.find((c) => c.user.id === userId);
    if (entry && (await checkCandidate(entry))) {
      matched = entry;
    }
  } else if (username) {
    const lowerInput = username.toLowerCase();
    // Always prioritize exact username match so a display_name collision can never lock out login
    const byUsername = candidates.find((c) => c.user.username.toLowerCase() === lowerInput);
    if (byUsername) {
      if (await checkCandidate(byUsername)) {
        matched = byUsername;
      }
    } else {
      const byDisplayName = candidates.filter((c) => c.user.displayName.toLowerCase() === lowerInput);
      for (const entry of byDisplayName) {
        if (await checkCandidate(entry)) {
          matched = entry;
          break;
        }
      }
    }
  } else if (candidates.length > 1) {
    // In multi-author mode, require explicit author selection or username to avoid looping PBKDF2
    return jsonResponse({ error: '请先选择你的身份' }, 400);
  } else if (candidates.length === 1) {
    if (await checkCandidate(candidates[0])) {
      matched = candidates[0];
    }
  }

  if (!matched) {
    return jsonResponse({ error: userId ? '密码不正确' : '账号或密码不正确' }, 401);
  }

  const publicUser = toPublicUser(matched.user);

  if (env.DB && (await getUserDisabled(env.DB, publicUser.id))) {
    return jsonResponse({ error: '该账号已被管理员停用' }, 403);
  }

  await releasePasswordAttempt(env.DB, rl.reservations);

  // If authenticated via env secret for the first time, materialize salted PBKDF2 hash into D1
  // so user can freely change nickname/color/password in the Profile Settings page
  let verifiedHash = matched.user.passwordHash;
  if (matched.source === 'env') {
    verifiedHash = await hashPassword(password);
    await syncUserToDb(env.DB, publicUser, verifiedHash);
  }

  const live = await env.DB.prepare(`SELECT COALESCE(
    (SELECT CAST(value AS INTEGER) FROM app_config WHERE key = ?1), 0) AS version
    FROM users WHERE id = ?2 AND password_hash = ?3`)
    .bind(`user_tv:${publicUser.id}`, publicUser.id, verifiedHash).first();
  if (!live) return jsonResponse({ error: '账号凭证已更新，请重新登录' }, 401);
  const tokenVersion = Number(live.version);
  const token = await signSessionToken(publicUser, secret, tokenVersion);
  const cookie = buildSessionCookie(token, request.url);
  const [onboarded, emojiSlots] = await Promise.all([
    getUserOnboarded(env.DB, publicUser.id),
    getUserEmojiSlots(env.DB, publicUser.id),
  ]);
  const needsOnboarding = publicUser.role !== 'admin' && !onboarded;

  return jsonResponse(
    {
      user: { ...publicUser, emojiSlots },
      token,
      multiUser: status.multiUser,
      needsOnboarding,
    },
    200,
    { 'Set-Cookie': cookie }
  );
}

import {
  buildSessionCookie,
  getAuthModeStatus,
  getDbUserById,
  getSessionSecret,
  getUserDisabled,
  getUserEmojiSlots,
  getUserOnboarded,
  jsonResponse,
  signSessionToken,
  toPublicUser,
} from '../../../_lib/auth.js';

const MAX_ATTEMPTS = 5;
const encoder = new TextEncoder();

function toHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function timingSafeEqualStr(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function hashOtpCode(secret, userId, code) {
  const buf = await crypto.subtle.digest(
    'SHA-256',
    encoder.encode(`nian-otp:${secret}:${userId}:${code}`)
  );
  return toHex(new Uint8Array(buf));
}

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!env.DB) {
    return jsonResponse({ error: '尚未绑定 D1 数据库 (DB)' }, 500);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: '请求格式无效' }, 400);
  }

  const userId = typeof body?.userId === 'string' ? body.userId.trim() : '';
  const code = typeof body?.code === 'string' ? body.code.replace(/\s+/g, '') : '';

  if (!userId) {
    return jsonResponse({ error: '请先选择作者身份' }, 400);
  }
  if (!/^\d{6}$/.test(code)) {
    return jsonResponse({ error: '请输入 6 位数字验证码' }, 400);
  }

  const user = await getDbUserById(env.DB, userId);
  if (!user || !user.passwordHash) {
    return jsonResponse({ error: '验证码无效或已过期' }, 401);
  }
  if (await getUserDisabled(env.DB, user.id)) {
    return jsonResponse({ error: '该账号已被管理员停用' }, 403);
  }

  const secret = await getSessionSecret(env);
  if (!secret) {
    return jsonResponse({ error: '服务端缺少签名密钥配置' }, 500);
  }

  const otpKey = `login_otp:${user.id}`;
  const now = Date.now();
  // Reserve one attempt before evaluating the submitted code. Every admitted check costs one.
  const reserved = await env.DB.prepare(`UPDATE app_config SET value = json_set(value, '$.attempts',
    json_extract(value, '$.attempts') + 1) WHERE key = ?1
    AND json_extract(value, '$.attempts') < ?2 AND json_extract(value, '$.expiresAt') > ?3
    AND json_extract(value, '$.hash') != ''
    AND json_extract(value, '$.email') = (SELECT value FROM app_config WHERE key = ?4)
    AND json_extract(value, '$.tokenVersion') =
      COALESCE((SELECT CAST(value AS INTEGER) FROM app_config WHERE key = ?5), 0)
    RETURNING value`)
    .bind(otpKey, MAX_ATTEMPTS, now, `user_email:${user.id}`, `user_tv:${user.id}`).first();
  if (!reserved) return jsonResponse({ error: '验证码已失效或次数已用完，请重新发送' }, 401);
  const record = JSON.parse(reserved.value);
  const actualHash = await hashOtpCode(secret, user.id, code);
  if (!timingSafeEqualStr(actualHash, record.hash)) {
    const remaining = MAX_ATTEMPTS - record.attempts;
    return jsonResponse({ error: remaining
      ? `验证码不正确（还可尝试 ${remaining} 次）`
      : '验证码错误次数过多，请重新发送新验证码' }, 401);
  }

  // Compare the challenge identity, independent of other reserved attempts.
  const consumed = await env.DB.prepare(`UPDATE app_config SET value =
    json_set(value, '$.hash', '', '$.expiresAt', 0)
    WHERE key = ?1 AND json_extract(value, '$.hash') = ?2
    AND json_extract(value, '$.sentAt') = ?3 AND json_extract(value, '$.expiresAt') > ?4`)
    .bind(otpKey, record.hash, record.sentAt, Date.now()).run();
  if (consumed.meta.changes !== 1) {
    return jsonResponse({ error: '验证码已被使用或已过期，请重新发送' }, 401);
  }

  const status = await getAuthModeStatus(env);
  const publicUser = toPublicUser(user);
  const tokenVersion = record.tokenVersion;
  const token = await signSessionToken(publicUser, secret, tokenVersion, { via: 'email_otp' });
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
      canSetPasswordDirectly: true,
    },
    200,
    { 'Set-Cookie': cookie }
  );
}

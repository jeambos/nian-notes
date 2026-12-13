import { normalizeAuthorColor } from '../../_lib/colors.js';
import {
  buildSessionCookie,
  getAuthModeStatus,
  getSessionSecret,
  hashPassword,
  jsonResponse,
  logServerError,
  signSessionToken,
  toPublicUser,
} from '../../_lib/auth.js';
import { ensureExtendedSchema } from '../../_lib/db.js';

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!env.DB) {
    return jsonResponse({ error: '尚未绑定 D1 数据库 (DB)' }, 500);
  }
  await ensureExtendedSchema(env.DB);

  const status = await getAuthModeStatus(env);
  if (!status.needsSetup) {
    return jsonResponse({ error: '站点已完成初始化，请直接登录' }, 403);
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
  const color = normalizeAuthorColor(body?.color, 'orange');

  if (!username || username.length > 32) {
    return jsonResponse({ error: '请填写 1-32 字的登录账号' }, 400);
  }
  if (!displayName || displayName.length > 24) {
    return jsonResponse({ error: '请填写 1-24 字的落款昵称' }, 400);
  }
  if (password.length < 6 || password.length > 128) {
    return jsonResponse({ error: '密码需为 6-128 位' }, 400);
  }

  const secret = await getSessionSecret(env);
  if (!secret) {
    return jsonResponse({ error: '服务端缺少签名密钥配置' }, 500);
  }

  const passwordHash = await hashPassword(password);
  const now = Date.now();
  const user = {
    id: 'u1',
    username,
    displayName,
    color,
    role: 'admin',
  };

  try {
    await env.DB.prepare(
      `INSERT INTO users (id, username, display_name, password_hash, color, role, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`
    )
      .bind(user.id, user.username, user.displayName, passwordHash, user.color, user.role, now)
      .run();
  } catch (err) {
    logServerError('api/auth/setup', err);
    return jsonResponse({ error: '初始化失败，可能已完成初始化' }, 409);
  }

  const publicUser = toPublicUser(user);
  const token = await signSessionToken(publicUser, secret);
  const cookie = buildSessionCookie(token, request.url);

  return jsonResponse(
    {
      user: publicUser,
      token,
      multiUser: false,
    },
    201,
    { 'Set-Cookie': cookie }
  );
}

import { isValidAuthorColor } from '../_lib/colors.js';
import {
  authenticateRequest,
  bumpUserTokenVersion,
  changePassword,
  getUserTokenVersion,
  getAllDisabledUsers,
  getAllUserEmails,
  getDbUserById,
  hashPassword,
  jsonResponse,
  listDbUsers,
  logServerError,
  setUserDisabled,
  setUserEmail,
  toPublicUser,
} from '../_lib/auth.js';
import { pruneOrphanTags } from '../_lib/db.js';
import { isEmailConfigured, normalizeEmailAddress } from '../_lib/email.js';
import { getRuntimeSiteSettings } from '../_lib/site-settings.js';

function generateTempPassword(len = 10) {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < len; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

export async function onRequestGet(context) {
  const { request, env } = context;
  if (!env.DB) {
    return jsonResponse({ error: '尚未绑定 D1 数据库 (DB)' }, 500);
  }

  const auth = await authenticateRequest(request, env);
  if (!auth) {
    return jsonResponse({ error: '未登录或登录已过期' }, 401);
  }

  const [users, siteSnap] = await Promise.all([listDbUsers(env.DB), getRuntimeSiteSettings(env)]);
  const isAdmin = auth.user.role === 'admin';
  const [emailMap, disabledSet] = isAdmin
    ? await Promise.all([getAllUserEmails(env.DB), getAllDisabledUsers(env.DB)])
    : [new Map(), new Set()];

  const activeUsers = users.filter((u) => Boolean(u.passwordHash));

  return jsonResponse({
    emailEnabled: isAdmin ? isEmailConfigured(env) : undefined,
    maxUsers: siteSnap.config.auth.maxUsers,
    allowColorReuse: siteSnap.config.auth.allowColorReuse,
    activeCount: activeUsers.length,
    users: activeUsers.map((u) => {
      const pub = toPublicUser(u);
      if (isAdmin) {
        pub.email = emailMap.get(u.id) || '';
        pub.disabled = disabledSet.has(u.id);
      }
      return pub;
    }),
  });
}

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!env.DB) {
    return jsonResponse({ error: '尚未绑定 D1 数据库 (DB)' }, 500);
  }

  const auth = await authenticateRequest(request, env);
  if (!auth) {
    return jsonResponse({ error: '未登录或登录已过期' }, 401);
  }
  if (auth.user.role !== 'admin') {
    return jsonResponse({ error: '只有管理员可以添加作者' }, 403);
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
  const color = typeof body?.color === 'string' ? body.color : '';
  const rawEmail = typeof body?.email === 'string' ? body.email.trim() : '';
  const email = rawEmail ? normalizeEmailAddress(rawEmail) : '';

  if (!username || username.length > 32) {
    return jsonResponse({ error: '请填写 1-32 字的登录账号' }, 400);
  }
  if (!displayName || displayName.length > 24) {
    return jsonResponse({ error: '请填写 1-24 字的落款昵称' }, 400);
  }
  if (password.length < 6 || password.length > 128) {
    return jsonResponse({ error: '初始密码需为 6-128 位' }, 400);
  }
  if (!isValidAuthorColor(color)) {
    return jsonResponse({ error: '请选择有效的代表颜色' }, 400);
  }
  if (rawEmail && !email) {
    return jsonResponse({ error: '预留邮箱格式不正确' }, 400);
  }

  const siteSnap = await getRuntimeSiteSettings(env);
  const { maxUsers, allowColorReuse } = siteSnap.config.auth;

  const activeCountRow = await env.DB.prepare(
    "SELECT COUNT(*) AS cnt FROM users WHERE password_hash IS NOT NULL AND password_hash != ''"
  ).first();
  if (Number(activeCountRow?.cnt || 0) >= maxUsers) {
    return jsonResponse({ error: `作者人数已达上限（${maxUsers} 人）` }, 409);
  }

  const existing = await env.DB.prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?1)')
    .bind(username)
    .first();
  if (existing) {
    return jsonResponse({ error: '该登录账号已存在' }, 409);
  }

  if (!allowColorReuse) {
    const colorOwner = await env.DB.prepare(
      "SELECT id FROM users WHERE color = ?1 AND password_hash IS NOT NULL AND password_hash != ''"
    )
      .bind(color)
      .first();
    if (colorOwner) {
      return jsonResponse({ error: '该代表颜色已被使用，请选择其他颜色' }, 409);
    }
  }

  const id = `u_${crypto.randomUUID().slice(0, 8)}`;
  const passwordHash = await hashPassword(password);
  const now = Date.now();

  try {
    await env.DB.prepare(
      `INSERT INTO users (id, username, display_name, password_hash, color, role, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, 'author', ?6)`
    )
      .bind(id, username, displayName, passwordHash, color, now)
      .run();
    if (email) {
      await setUserEmail(env.DB, id, email);
    }
  } catch (err) {
    logServerError('api/users:POST', err);
    return jsonResponse({ error: '创建作者失败' }, 500);
  }

  return jsonResponse(
    {
      user: {
        id,
        username,
        displayName,
        color,
        role: 'author',
        email,
        disabled: false,
      },
    },
    201
  );
}

export async function onRequestPut(context) {
  const { request, env } = context;
  if (!env.DB) {
    return jsonResponse({ error: '尚未绑定 D1 数据库 (DB)' }, 500);
  }

  const auth = await authenticateRequest(request, env);
  if (!auth) {
    return jsonResponse({ error: '未登录或登录已过期' }, 401);
  }
  if (auth.user.role !== 'admin') {
    return jsonResponse({ error: '只有管理员可以管理作者预留邮箱' }, 403);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: '请求格式无效' }, 400);
  }

  const userId = typeof body?.userId === 'string' ? body.userId.trim() : '';
  const rawEmail = typeof body?.email === 'string' ? body.email.trim() : '';
  const email = rawEmail ? normalizeEmailAddress(rawEmail) : '';

  if (!userId) {
    return jsonResponse({ error: '缺少目标作者参数' }, 400);
  }
  if (rawEmail && !email) {
    return jsonResponse({ error: '邮箱格式不正确' }, 400);
  }

  const target = await getDbUserById(env.DB, userId);
  if (!target) {
    return jsonResponse({ error: '未找到该作者' }, 404);
  }

  await setUserEmail(env.DB, target.id, email, { revokeExisting: true });
  return jsonResponse({ ok: true, userId: target.id, email });
}

export async function onRequestPatch(context) {
  const { request, env } = context;
  if (!env.DB) return jsonResponse({ error: '尚未绑定 D1 数据库 (DB)' }, 500);

  const auth = await authenticateRequest(request, env);
  if (!auth) return jsonResponse({ error: '未登录或登录已过期' }, 401);
  if (auth.user.role !== 'admin') return jsonResponse({ error: '只有管理员可管理作者状态' }, 403);

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: '请求格式无效' }, 400);
  }

  const userId = typeof body?.userId === 'string' ? body.userId.trim() : '';
  const action = typeof body?.action === 'string' ? body.action.trim() : '';
  if (!userId) return jsonResponse({ error: '缺少目标作者参数' }, 400);

  const target = await getDbUserById(env.DB, userId);
  if (!target) return jsonResponse({ error: '未找到该作者' }, 404);
  if (!target.passwordHash) {
    return jsonResponse({ error: '该作者账号已归档，无法执行此操作' }, 400);
  }

  if (action === 'reset_password') {
    if (target.id === auth.user.id) {
      return jsonResponse({ error: '请在个人设置中修改自己的密码' }, 400);
    }
    let nextPassword;
    if (typeof body?.newPassword === 'string' && body.newPassword.length > 0) {
      if (body.newPassword.length < 6 || body.newPassword.length > 128) {
        return jsonResponse({ error: '新密码需为 6-128 位' }, 400);
      }
      nextPassword = body.newPassword;
    } else {
      nextPassword = generateTempPassword(10);
    }
    const passwordHash = await hashPassword(nextPassword);
    const version = await getUserTokenVersion(env.DB, target.id);
    if (!await changePassword(env.DB, target.id, target.passwordHash, passwordHash, version)) {
      return jsonResponse({ error: '账号凭证已更新，请刷新后重试' }, 409);
    }
    return jsonResponse({
      ok: true,
      userId: target.id,
      tempPassword: nextPassword,
    });
  }

  if (action === 'set_disabled') {
    if (target.id === auth.user.id || target.role === 'admin') {
      return jsonResponse({ error: '不能停用管理员或当前登录账号' }, 400);
    }
    const disabled = Boolean(body?.disabled);
    await setUserDisabled(env.DB, target.id, disabled);
    if (disabled) {
      await env.DB.prepare('DELETE FROM app_config WHERE key = ?1')
        .bind(`login_otp:${target.id}`)
        .run()
        .catch(() => {});
    }
    await bumpUserTokenVersion(env.DB, target.id);
    return jsonResponse({ ok: true, userId: target.id, disabled });
  }

  return jsonResponse({ error: '不支持的操作类型' }, 400);
}

export async function onRequestDelete(context) {
  const { request, env } = context;
  if (!env.DB) return jsonResponse({ error: '尚未绑定 D1 数据库 (DB)' }, 500);

  const auth = await authenticateRequest(request, env);
  if (!auth) return jsonResponse({ error: '未登录或登录已过期' }, 401);
  if (auth.user.role !== 'admin') return jsonResponse({ error: '只有管理员可移除作者' }, 403);

  const url = new URL(request.url);
  const userId = String(url.searchParams.get('userId') || '').trim();
  const deleteNotes = url.searchParams.get('deleteNotes') === '1';

  if (!userId) return jsonResponse({ error: '缺少目标作者参数' }, 400);
  const target = await getDbUserById(env.DB, userId);
  if (!target) return jsonResponse({ error: '未找到该作者' }, 404);
  if (target.id === auth.user.id || target.role === 'admin') {
    return jsonResponse({ error: '不能移除管理员或当前登录账号' }, 400);
  }

  try {
    await bumpUserTokenVersion(env.DB, target.id);
    if (deleteNotes) {
      await env.DB.batch([
        env.DB.prepare(
          'UPDATE notes SET reply_to_note_id = NULL WHERE reply_to_note_id IN (SELECT id FROM notes WHERE author_id = ?1)'
        ).bind(target.id),
        env.DB.prepare(
          'UPDATE drafts SET reply_to_note_id = NULL WHERE reply_to_note_id IN (SELECT id FROM notes WHERE author_id = ?1)'
        ).bind(target.id),
        env.DB.prepare('UPDATE tags SET creator_id = NULL WHERE creator_id = ?1').bind(target.id),
        env.DB.prepare('DELETE FROM users WHERE id = ?1').bind(target.id),
        env.DB.prepare(
          'DELETE FROM app_config WHERE key IN (?1, ?2, ?3, ?4, ?5, ?6, ?7)'
        ).bind(
          `user_tv:${target.id}`,
          `user_email:${target.id}`,
          `user_isolation:${target.id}`,
          `user_onboarded:${target.id}`,
          `user_disabled:${target.id}`,
          `user_emojis:${target.id}`,
          `login_otp:${target.id}`
        ),
      ]);
      await pruneOrphanTags(env.DB);
    } else {
      // Preserve historical notes & attribution: clear credentials and archive user record
      await env.DB.batch([
        env.DB.prepare('UPDATE users SET password_hash = NULL WHERE id = ?1').bind(target.id),
        env.DB.prepare('DELETE FROM drafts WHERE author_id = ?1').bind(target.id),
        env.DB.prepare('DELETE FROM app_config WHERE key IN (?1, ?2)').bind(
          `user_email:${target.id}`,
          `login_otp:${target.id}`
        ),
      ]);
      await setUserDisabled(env.DB, target.id, true);
    }
    return jsonResponse({ ok: true, userId: target.id, deletedNotes: deleteNotes });
  } catch (err) {
    logServerError('api/users:DELETE', err);
    return jsonResponse({ error: '移除作者失败' }, 500);
  }
}

import {
  authenticateRequest,
  checkLoginRateLimit,
  getClientIp,
  jsonResponse,
  logServerError,
  recordLoginFailure,
} from '../../_lib/auth.js';
import { getRuntimeSiteSettings } from '../../_lib/site-settings.js';

let inviteTableEnsured = false;

export async function ensureInviteCodesTable(db) {
  if (!db || inviteTableEnsured) return;
  try {
    await db.batch([
      db.prepare(
        `CREATE TABLE IF NOT EXISTS invite_codes (
          code TEXT PRIMARY KEY,
          created_by TEXT NOT NULL,
          max_uses INTEGER NOT NULL DEFAULT 1,
          used_count INTEGER NOT NULL DEFAULT 0,
          expires_at INTEGER,
          revoked_at INTEGER,
          note TEXT,
          created_at INTEGER NOT NULL
        )`
      ),
      db.prepare('CREATE INDEX IF NOT EXISTS idx_invite_codes_created ON invite_codes(created_at DESC)'),
    ]);
    inviteTableEnsured = true;
  } catch {
    // non-fatal
  }
}

function generateInviteCode(len = 10) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < len; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

export async function validateInviteCode(db, rawCode) {
  const code = String(rawCode || '').trim().toUpperCase();
  if (!code || code.length < 4 || code.length > 32) {
    return { valid: false, reason: '邀请码格式无效' };
  }
  try {
    const row = await db
      .prepare(
        'SELECT code, max_uses, used_count, expires_at, revoked_at, note FROM invite_codes WHERE code = ?1'
      )
      .bind(code)
      .first();
    if (!row) return { valid: false, reason: '邀请码不存在' };
    if (row.revoked_at) return { valid: false, reason: '该邀请码已作废' };
    if (row.expires_at && Number(row.expires_at) < Date.now()) {
      return { valid: false, reason: '该邀请码已过期' };
    }
    if (Number(row.used_count || 0) >= Number(row.max_uses || 1)) {
      return { valid: false, reason: '该邀请码已用完' };
    }
    return {
      valid: true,
      code: row.code,
      remainingUses: Math.max(0, Number(row.max_uses || 1) - Number(row.used_count || 0)),
      expiresAt: row.expires_at ? Number(row.expires_at) : null,
      note: row.note || '',
    };
  } catch {
    return { valid: false, reason: '邀请码校验失败' };
  }
}

export async function onRequestGet(context) {
  const { request, env } = context;
  if (!env?.DB) return jsonResponse({ error: '尚未绑定 D1 数据库 (DB)' }, 500);

  const url = new URL(request.url);
  const checkCode = url.searchParams.get('code');
  if (checkCode !== null) {
    const clientIp = getClientIp(request);
    const rl = await checkLoginRateLimit(env.DB, { ip: clientIp });
    if (!rl.allowed) {
      return jsonResponse(
        { valid: false, reason: '操作过于频繁，请稍后再试', retryAfterSeconds: rl.retryAfterSec },
        429,
        { 'Retry-After': String(rl.retryAfterSec) }
      );
    }
    const siteSnap = await getRuntimeSiteSettings(env);
    if (siteSnap.config.auth.registrationMode !== 'invite') {
      return jsonResponse({ valid: false, reason: '当前站点未开启邀请码注册' });
    }
    await ensureInviteCodesTable(env.DB);
    const result = await validateInviteCode(env.DB, checkCode);
    if (!result.valid) {
      await recordLoginFailure(env.DB, { ip: clientIp });
      return jsonResponse({ valid: false, reason: '邀请码无效或已过期' });
    }
    return jsonResponse({
      valid: true,
      code: result.code,
      remainingUses: result.remainingUses,
      expiresAt: result.expiresAt,
    });
  }

  const auth = await authenticateRequest(request, env);
  if (!auth) return jsonResponse({ error: '未登录或登录已过期' }, 401);
  if (auth.user.role !== 'admin') return jsonResponse({ error: '仅管理员可管理邀请码' }, 403);

  try {
    await ensureInviteCodesTable(env.DB);
    const { results } = await env.DB.prepare(
      `SELECT code, created_by, max_uses, used_count, expires_at, revoked_at, note, created_at
       FROM invite_codes
       ORDER BY created_at DESC
       LIMIT 30`
    ).all();

    return jsonResponse({
      invites: (results || []).map((r) => ({
        code: r.code,
        maxUses: Number(r.max_uses || 1),
        usedCount: Number(r.used_count || 0),
        expiresAt: r.expires_at ? Number(r.expires_at) : null,
        revokedAt: r.revoked_at ? Number(r.revoked_at) : null,
        note: r.note || '',
        createdAt: Number(r.created_at || 0),
      })),
    });
  } catch (err) {
    logServerError('api/auth/invites:GET', err);
    return jsonResponse({ error: '读取邀请码列表失败' }, 500);
  }
}

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!env?.DB) return jsonResponse({ error: '尚未绑定 D1 数据库 (DB)' }, 500);

  const auth = await authenticateRequest(request, env);
  if (!auth) return jsonResponse({ error: '未登录或登录已过期' }, 401);
  if (auth.user.role !== 'admin') return jsonResponse({ error: '仅管理员可生成邀请码' }, 403);

  let body = {};
  try {
    body = (await request.json()) || {};
  } catch {
    body = {};
  }

  const maxUsesRaw = Number.parseInt(String(body?.maxUses ?? 1), 10);
  const maxUses = Number.isFinite(maxUsesRaw) && maxUsesRaw >= 1 ? Math.min(maxUsesRaw, 20) : 1;
  const expiresHoursRaw = Number(body?.expiresInHours ?? 72);
  const expiresAt =
    Number.isFinite(expiresHoursRaw) && expiresHoursRaw > 0
      ? Date.now() + Math.min(expiresHoursRaw, 24 * 30) * 3600 * 1000
      : null;
  const note = typeof body?.note === 'string' ? body.note.trim().slice(0, 60) : '';

  try {
    await ensureInviteCodesTable(env.DB);
    const code = generateInviteCode(10);
    const now = Date.now();
    await env.DB.prepare(
      `INSERT INTO invite_codes (code, created_by, max_uses, used_count, expires_at, revoked_at, note, created_at)
       VALUES (?1, ?2, ?3, 0, ?4, NULL, ?5, ?6)`
    )
      .bind(code, auth.user.id, maxUses, expiresAt, note || null, now)
      .run();

    return jsonResponse(
      {
        invite: {
          code,
          maxUses,
          usedCount: 0,
          expiresAt,
          revokedAt: null,
          note,
          createdAt: now,
        },
      },
      201
    );
  } catch (err) {
    logServerError('api/auth/invites:POST', err);
    return jsonResponse({ error: '生成邀请码失败' }, 500);
  }
}

export async function onRequestDelete(context) {
  const { request, env } = context;
  if (!env?.DB) return jsonResponse({ error: '尚未绑定 D1 数据库 (DB)' }, 500);

  const auth = await authenticateRequest(request, env);
  if (!auth) return jsonResponse({ error: '未登录或登录已过期' }, 401);
  if (auth.user.role !== 'admin') return jsonResponse({ error: '仅管理员可作废邀请码' }, 403);

  const url = new URL(request.url);
  const code = String(url.searchParams.get('code') || '').trim().toUpperCase();
  if (!code) return jsonResponse({ error: '缺少邀请码参数' }, 400);

  try {
    await ensureInviteCodesTable(env.DB);
    await env.DB.prepare('UPDATE invite_codes SET revoked_at = ?1 WHERE code = ?2')
      .bind(Date.now(), code)
      .run();
    return jsonResponse({ ok: true, code });
  } catch (err) {
    logServerError('api/auth/invites:DELETE', err);
    return jsonResponse({ error: '作废邀请码失败' }, 500);
  }
}

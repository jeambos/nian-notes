import {
  getDbUserById,
  getSessionSecret,
  getUserDisabled,
  getUserEmail,
  getUserTokenVersion,
  jsonResponse,
} from '../../../_lib/auth.js';
import { isEmailConfigured, sendEmailViaResend } from '../../../_lib/email.js';
import {
  formatSiteTemplate,
  getSiteDomainDisplay,
  getSiteHostDisplay,
  getSiteName,
  getTimezoneOffsetMs,
} from '../../../_lib/site-config.js';
import { getRuntimeSiteSettings } from '../../../_lib/site-settings.js';

const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const OTP_COOLDOWN_MS = 60 * 1000; // 60 seconds between sends
const OTP_DAILY_LIMIT = 6; // Max 6 codes per day per user

const encoder = new TextEncoder();

function toHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function hashOtpCode(secret, userId, code) {
  const buf = await crypto.subtle.digest(
    'SHA-256',
    encoder.encode(`nian-otp:${secret}:${userId}:${code}`)
  );
  return toHex(new Uint8Array(buf));
}

function generateSixDigitCode() {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return String(arr[0] % 1000000).padStart(6, '0');
}

function getSiteDayKey(ms, offsetMs) {
  const d = new Date(ms + offsetMs);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!env.DB) {
    return jsonResponse({ error: '尚未绑定 D1 数据库 (DB)' }, 500);
  }
  if (!isEmailConfigured(env)) {
    return jsonResponse({ error: '邮箱验证码服务尚未启用' }, 503);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: '请求格式无效' }, 400);
  }

  const userId = typeof body?.userId === 'string' ? body.userId.trim() : '';
  if (!userId || userId.length > 64) {
    return jsonResponse({ error: '请先选择作者身份' }, 400);
  }

  const user = await getDbUserById(env.DB, userId);
  if (!user || !user.passwordHash) {
    return jsonResponse({ error: '未找到对应作者' }, 404);
  }
  if (await getUserDisabled(env.DB, user.id)) {
    return jsonResponse({ error: '该账号已被管理员停用' }, 403);
  }

  const [email, siteSnap, tokenVersion] = await Promise.all([
    getUserEmail(env.DB, user.id),
    getRuntimeSiteSettings(env),
    getUserTokenVersion(env.DB, user.id),
  ]);
  const liveCfg = siteSnap.config;
  if (!email) {
    return jsonResponse({ error: '该账号尚未绑定预留邮箱，请使用密码登录' }, 400);
  }

  const secret = await getSessionSecret(env);
  if (!secret) {
    return jsonResponse({ error: '服务端缺少签名密钥配置' }, 500);
  }

  const now = Date.now();
  const today = getSiteDayKey(now, getTimezoneOffsetMs(liveCfg));
  const otpKey = `login_otp:${user.id}`;

  let prevRaw = null;
  let prev = null;
  try {
    const row = await env.DB.prepare('SELECT value FROM app_config WHERE key = ?1')
      .bind(otpKey)
      .first();
    if (row?.value) {
      prevRaw = String(row.value);
      prev = JSON.parse(prevRaw);
    }
  } catch {
    prevRaw = null;
    prev = null;
  }

  if (prev && typeof prev.sentAt === 'number') {
    const elapsed = now - prev.sentAt;
    if (elapsed < OTP_COOLDOWN_MS) {
      const waitSec = Math.max(1, Math.ceil((OTP_COOLDOWN_MS - elapsed) / 1000));
      return jsonResponse({ error: `发送太频繁，请 ${waitSec} 秒后再试`, waitSeconds: waitSec }, 429);
    }
  }

  const prevDayCount = prev && prev.dayKey === today ? Number(prev.dayCount || 0) : 0;
  if (prevDayCount >= OTP_DAILY_LIMIT) {
    return jsonResponse({ error: '今日验证码发送次数已达上限，请明日再试或使用密码登录' }, 429);
  }

  const code = generateSixDigitCode();
  const codeHash = await hashOtpCode(secret, user.id, code);

  // Atomically claim the send slot & increment daily counter BEFORE calling external mail API
  // so concurrent requests cannot race past cooldown or daily limits.
  const record = {
    tokenVersion,
    email,
    hash: codeHash,
    expiresAt: now + OTP_TTL_MS,
    sentAt: now,
    attempts: 0,
    dayKey: today,
    dayCount: prevDayCount + 1,
  };
  const nextRaw = JSON.stringify(record);

  const claimRes = prevRaw !== null
    ? await env.DB.prepare(
        'UPDATE app_config SET value = ?2 WHERE key = ?1 AND value = ?3'
      )
        .bind(otpKey, nextRaw, prevRaw)
        .run()
    : await env.DB.prepare(
        'INSERT OR IGNORE INTO app_config (key, value) VALUES (?1, ?2)'
      )
        .bind(otpKey, nextRaw)
        .run();

  if (Number(claimRes?.meta?.changes || 0) !== 1) {
    return jsonResponse(
      { error: '请求处理中，请稍后再试', waitSeconds: Math.round(OTP_COOLDOWN_MS / 1000) },
      429
    );
  }

  const siteName = getSiteName(env, liveCfg);
  const hostDisplay = getSiteHostDisplay(env, request, liveCfg);
  const domainDisplay = getSiteDomainDisplay(env, request, liveCfg) || hostDisplay;
  const tplVars = { siteName, hostDisplay, domainDisplay, code };
  const mailSubject = formatSiteTemplate(liveCfg.email.otpSubject, tplVars);
  const ignoreNotice = formatSiteTemplate(liveCfg.email.otpIgnoreNotice, tplVars);
  const mailSignature = formatSiteTemplate(liveCfg.email.signature, tplVars);

  const mailRes = await sendEmailViaResend(env, {
    to: email,
    subject: mailSubject,
    text: [
      `你好，${user.displayName}：`,
      '',
      `你在「${siteName}」请求了一次性登录验证码：`,
      '',
      `    ${code}`,
      '',
      '验证码 10 分钟内有效，仅限本人使用。',
      '登录后可在右上角「个人设置」中设置自己的专属密码与代表颜色。',
      '',
      ignoreNotice,
      '',
      mailSignature,
    ].join('\n'),
  });

  if (!mailRes.ok) {
    // Roll back daily count & clear unusable OTP hash (keep short 10s cooldown to avoid retry storms)
    const rollback = {
      hash: '',
      expiresAt: 0,
      sentAt: now - OTP_COOLDOWN_MS + 10_000,
      attempts: 0,
      dayKey: today,
      dayCount: prevDayCount,
    };
    await env.DB.prepare(
      'UPDATE app_config SET value = ?2 WHERE key = ?1 AND value = ?3'
    )
      .bind(otpKey, JSON.stringify(rollback), nextRaw)
      .run()
      .catch(() => {});
    return jsonResponse({ error: '验证码发送失败，请稍后重试' }, 502);
  }

  return jsonResponse({
    ok: true,
    cooldownSeconds: Math.round(OTP_COOLDOWN_MS / 1000),
  });
}

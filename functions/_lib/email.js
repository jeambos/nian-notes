import { getDefaultEmailFrom, getSiteName } from './site-config.js';

const RESEND_ENDPOINT = 'https://api.resend.com/emails';

export function isEmailConfigured(env) {
  return Boolean(env?.RESEND_API_KEY && String(env.RESEND_API_KEY).trim());
}

export function normalizeEmailAddress(raw) {
  const clean = String(raw || '').trim().toLowerCase();
  if (!clean) return '';
  if (clean.length > 120) return '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean)) return '';
  return clean;
}

/**
 * Masks an email address keeping only the first character of the local part
 * and the full domain, e.g. `1234567890@qq.com` -> `1*********@qq.com`.
 */
export function maskEmailAddress(raw) {
  const clean = normalizeEmailAddress(raw);
  if (!clean) return '';
  const atIdx = clean.indexOf('@');
  if (atIdx <= 0) return '';
  const local = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx + 1);
  const stars = '*'.repeat(Math.max(3, Math.min(local.length - 1, 10)));
  return `${local[0]}${stars}@${domain}`;
}

export async function sendEmailViaResend(env, { to, subject, text, html }) {
  const apiKey = env?.RESEND_API_KEY ? String(env.RESEND_API_KEY).trim() : '';
  if (!apiKey) {
    return { ok: false, error: '服务端尚未配置 RESEND_API_KEY' };
  }

  const recipient = normalizeEmailAddress(to);
  if (!recipient) {
    return { ok: false, error: '收件人邮箱格式无效' };
  }

  const from = getDefaultEmailFrom(env);

  const payload = {
    from,
    to: [recipient],
    subject: String(subject || '').trim() || getSiteName(env),
    text: String(text || ''),
  };
  if (typeof html === 'string' && html.trim()) {
    payload.html = html;
  }

  try {
    const res = await fetch(RESEND_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const rawText = await res.text();
    let data = null;
    try {
      data = rawText ? JSON.parse(rawText) : null;
    } catch {
      data = { raw: rawText };
    }

    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: data?.message || data?.error || `发信失败 (${res.status})`,
      };
    }

    return {
      ok: true,
      id: data?.id || '',
    };
  } catch (err) {
    return {
      ok: false,
      error: `网络异常：${String(err?.message || err)}`,
    };
  }
}

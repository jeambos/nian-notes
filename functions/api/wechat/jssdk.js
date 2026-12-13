import { jsonResponse, logServerError } from '../../_lib/auth.js';

const WX_FETCH_TIMEOUT_MS = 8000;
const WX_INVALID_TOKEN_CODES = new Set([40001, 40014, 42001]);

const encoder = new TextEncoder();

async function sha1Hex(input) {
  const buf = await crypto.subtle.digest('SHA-1', encoder.encode(String(input)));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

function randomNonce(len = 16) {
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < len; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

async function readCachedConfig(db, key) {
  if (!db) return null;
  try {
    const row = await db.prepare('SELECT value FROM app_config WHERE key = ?1').bind(key).first();
    if (!row?.value) return null;
    const parsed = JSON.parse(row.value);
    if (parsed && typeof parsed.expiresAt === 'number' && parsed.expiresAt > Date.now() + 120_000) {
      return parsed.token || null;
    }
  } catch {
    // ignore malformed cache
  }
  return null;
}

async function writeCachedConfig(db, key, token, expiresInSec) {
  if (!db || !token) return;
  try {
    const payload = JSON.stringify({
      token,
      expiresAt: Date.now() + Math.max(300, Number(expiresInSec || 7200)) * 1000,
    });
    await db
      .prepare(
        `INSERT INTO app_config (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`
      )
      .bind(key, payload)
      .run();
  } catch {
    // non-fatal
  }
}

async function clearCachedConfig(db, key) {
  if (!db || !key) return;
  try {
    await db.prepare('DELETE FROM app_config WHERE key = ?1').bind(key).run();
  } catch {
    // non-fatal
  }
}

async function fetchFreshWeChatAccessToken(env) {
  const tokenUrl =
    `https://api.weixin.qq.com/cgi-bin/token?grant_type=client_credential` +
    `&appid=${encodeURIComponent(env.WX_APPID)}` +
    `&secret=${encodeURIComponent(env.WX_APPSECRET)}`;
  const tokenRes = await fetch(tokenUrl, { signal: AbortSignal.timeout(WX_FETCH_TIMEOUT_MS) });
  const tokenData = await tokenRes.json();
  if (!tokenData?.access_token) {
    throw new Error(tokenData?.errmsg || '获取微信 access_token 失败');
  }
  await writeCachedConfig(env.DB, 'wx_access_token', tokenData.access_token, tokenData.expires_in);
  return tokenData.access_token;
}

async function getWeChatJsApiTicket(env) {
  const cachedTicket = await readCachedConfig(env.DB, 'wx_jsapi_ticket');
  if (cachedTicket) return cachedTicket;

  let usedCachedToken = false;
  let accessToken = await readCachedConfig(env.DB, 'wx_access_token');
  if (accessToken) {
    usedCachedToken = true;
  } else {
    accessToken = await fetchFreshWeChatAccessToken(env);
  }

  const fetchTicket = async (token) => {
    const ticketUrl =
      `https://api.weixin.qq.com/cgi-bin/ticket/getticket?type=jsapi` +
      `&access_token=${encodeURIComponent(token)}`;
    const ticketRes = await fetch(ticketUrl, { signal: AbortSignal.timeout(WX_FETCH_TIMEOUT_MS) });
    return ticketRes.json();
  };

  let ticketData = await fetchTicket(accessToken);
  // Auto-recover if WeChat prematurely invalidated our cached access_token
  if (!ticketData?.ticket && usedCachedToken && WX_INVALID_TOKEN_CODES.has(Number(ticketData?.errcode))) {
    await clearCachedConfig(env.DB, 'wx_access_token');
    accessToken = await fetchFreshWeChatAccessToken(env);
    ticketData = await fetchTicket(accessToken);
  }

  if (!ticketData?.ticket) {
    throw new Error(ticketData?.errmsg || '获取微信 jsapi_ticket 失败');
  }
  await writeCachedConfig(env.DB, 'wx_jsapi_ticket', ticketData.ticket, ticketData.expires_in);
  return ticketData.ticket;
}

/**
 * Optional WeChat Official Account JS-SDK signature endpoint.
 * - When WX_APPID & WX_APPSECRET are not configured, returns { enabled: false } cleanly.
 * - When configured (verified WeChat Service Account), signs JS-SDK share APIs for same-origin URLs.
 */
export async function onRequestGet(context) {
  const { request, env } = context;

  if (!env?.WX_APPID || !env?.WX_APPSECRET) {
    return jsonResponse({ enabled: false });
  }

  const reqUrl = new URL(request.url);
  const rawTarget = (reqUrl.searchParams.get('url') || '').split('#')[0].trim();
  if (!rawTarget) {
    return jsonResponse({ enabled: false, error: '缺少 url 参数' }, 400);
  }

  // Only sign URLs belonging to our own origin
  let parsedTarget;
  try {
    parsedTarget = new URL(rawTarget);
  } catch {
    return jsonResponse({ enabled: false, error: '无效的 url' }, 400);
  }
  if (parsedTarget.origin !== reqUrl.origin) {
    return jsonResponse({ enabled: false, error: '非本站域名' }, 403);
  }

  try {
    const ticket = await getWeChatJsApiTicket(env);
    const nonceStr = randomNonce(16);
    const timestamp = Math.floor(Date.now() / 1000);
    const signStr = `jsapi_ticket=${ticket}&noncestr=${nonceStr}&timestamp=${timestamp}&url=${rawTarget}`;
    const signature = await sha1Hex(signStr);

    return jsonResponse({
      enabled: true,
      appId: env.WX_APPID,
      timestamp,
      nonceStr,
      signature,
    });
  } catch (err) {
    logServerError('api/wechat/jssdk', err);
    return jsonResponse({ enabled: false, error: '签名获取失败' });
  }
}

import {
  checkLoginRateLimit,
  getClientIp,
  jsonResponse,
  recordLoginFailure,
} from '../../../_lib/auth.js';
import { getAuthExtensionCapabilities, sendSmsCode } from '../../../_lib/extensions/auth-hooks.js';

export async function onRequestPost(context) {
  const { request, env } = context;
  const caps = getAuthExtensionCapabilities(env);
  if (!caps.sms) {
    return jsonResponse(
      { error: '当前站点未启用短信验证码扩展（预留给站长自行接入）', code: 'NOT_IMPLEMENTED' },
      501
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: '请求格式无效' }, 400);
  }

  const phone = typeof body?.phone === 'string' ? body.phone.trim() : '';
  const purpose = body?.purpose === 'login' ? 'login' : 'register';
  if (!phone || phone.length < 6 || phone.length > 24) {
    return jsonResponse({ error: '请输入有效的手机号码' }, 400);
  }

  if (env?.DB) {
    const clientIp = getClientIp(request);
    const rl = await checkLoginRateLimit(env.DB, { accountKey: `sms:${phone}`, ip: clientIp });
    if (!rl.allowed) {
      return jsonResponse(
        { error: '短信发送过于频繁，请稍后再试', retryAfterSeconds: rl.retryAfterSec },
        429,
        { 'Retry-After': String(rl.retryAfterSec) }
      );
    }
    await recordLoginFailure(env.DB, { accountKey: `sms:${phone}`, ip: clientIp });
  }

  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  const code = String(arr[0] % 1000000).padStart(6, '0');

  const res = await sendSmsCode({ phone, code, purpose, env, request });
  if (res?.notImplemented) {
    return jsonResponse({ error: res.error || '短信接口未实现', code: 'NOT_IMPLEMENTED' }, 501);
  }
  if (!res?.ok) {
    return jsonResponse({ error: res?.error || '短信发送失败' }, 400);
  }
  return jsonResponse({ ok: true, cooldownSeconds: res.cooldownSeconds || 60 });
}

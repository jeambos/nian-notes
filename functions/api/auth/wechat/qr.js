import { authenticateRequest, jsonResponse } from '../../../_lib/auth.js';
import {
  createWeChatQrSession,
  getAuthExtensionCapabilities,
} from '../../../_lib/extensions/auth-hooks.js';

export async function onRequestPost(context) {
  const { request, env } = context;
  const caps = getAuthExtensionCapabilities(env);
  if (!caps.wechatQr) {
    return jsonResponse(
      { error: '当前站点未启用微信扫码注册/登录扩展（预留给站长自行接入）', code: 'NOT_IMPLEMENTED' },
      501
    );
  }

  let body = {};
  try {
    body = (await request.json()) || {};
  } catch {
    body = {};
  }

  const intent = ['login', 'register', 'bind'].includes(body?.intent) ? body.intent : 'login';
  if (intent === 'bind') {
    const auth = await authenticateRequest(request, env);
    if (!auth) {
      return jsonResponse({ error: '请先登录后再绑定微信账号' }, 401);
    }
  }
  const inviteCode = typeof body?.inviteCode === 'string' ? body.inviteCode.trim() : '';

  const res = await createWeChatQrSession({ intent, inviteCode, env, request });
  if (res?.notImplemented) {
    return jsonResponse({ error: res.error || '微信扫码接口未实现', code: 'NOT_IMPLEMENTED' }, 501);
  }
  if (!res?.ok) {
    return jsonResponse({ error: res?.error || '创建微信扫码会话失败' }, 400);
  }
  return jsonResponse({
    ok: true,
    ticket: res.ticket,
    qrUrl: res.qrUrl,
    expiresAt: res.expiresAt,
  });
}

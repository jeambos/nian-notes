import { jsonResponse } from '../../../_lib/auth.js';
import {
  getAuthExtensionCapabilities,
  pollWeChatQrSession,
} from '../../../_lib/extensions/auth-hooks.js';

export async function onRequestGet(context) {
  const { request, env } = context;
  const caps = getAuthExtensionCapabilities(env);
  if (!caps.wechatQr) {
    return jsonResponse(
      { error: '当前站点未启用微信扫码注册/登录扩展', code: 'NOT_IMPLEMENTED' },
      501
    );
  }

  const url = new URL(request.url);
  const ticket = String(url.searchParams.get('ticket') || '').trim();
  if (!ticket) {
    return jsonResponse({ error: '缺少扫码票据参数' }, 400);
  }

  const res = await pollWeChatQrSession({ ticket, env, request });
  if (res?.notImplemented) {
    return jsonResponse({ error: res.error || '微信扫码轮询未实现', code: 'NOT_IMPLEMENTED' }, 501);
  }
  if (!res?.ok) {
    return jsonResponse({ error: res?.error || '查询扫码状态失败' }, 400);
  }
  return jsonResponse({
    ok: true,
    status: res.status || 'pending',
    profile: res.profile || undefined,
  });
}

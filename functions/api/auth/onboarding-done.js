import { authenticateRequest, jsonResponse, setUserOnboarded } from '../../_lib/auth.js';

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!env.DB) {
    return jsonResponse({ error: '尚未绑定 D1 数据库 (DB)' }, 500);
  }
  const auth = await authenticateRequest(request, env);
  if (!auth) {
    return jsonResponse({ error: '未登录或登录已过期' }, 401);
  }
  await setUserOnboarded(env.DB, auth.user.id);
  return jsonResponse({ ok: true });
}

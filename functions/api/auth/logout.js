import { buildClearSessionCookie, jsonResponse, revokeRequestSessions } from '../../_lib/auth.js';

export async function onRequestPost(context) {
  const { request, env } = context;
  await revokeRequestSessions(request, env);
  return jsonResponse(
    { ok: true },
    200,
    { 'Set-Cookie': buildClearSessionCookie(request.url) }
  );
}

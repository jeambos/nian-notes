import { handleWeChatQrCallback } from '../../../_lib/extensions/auth-hooks.js';

export async function onRequestGet(context) {
  return handleWeChatQrCallback(context);
}

export async function onRequestPost(context) {
  return handleWeChatQrCallback(context);
}

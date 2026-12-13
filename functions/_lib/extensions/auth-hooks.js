/**
 * 「念」身份认证与注册二开扩展接口（Extension Hooks）
 *
 * 官方默认版本为克制的私人/亲友小圈子软件，不内置商业短信或微信开放平台密钥依赖。
 * 开源部署的站长如需接入：
 *   1. 手机短信验证码注册/登录（阿里云短信 / 腾讯云短信 / Twilio 等）
 *   2. 微信扫码注册/登录（微信开放平台网站应用 OAuth2 或 公众号带参二维码）
 *   3. 人机验证（Cloudflare Turnstile）、白名单、卡密校验等自定义注册规则
 *
 * 只需按下方函数签名实现对应钩子，并将 `getAuthExtensionCapabilities(env)` 中对应能力改为 true，
 * 无需改动核心登录与注册路由代码。
 */

/**
 * 声明当前站点已实现的扩展认证能力。
 * 前端 `/write/` 登录与注册页会自动读取该声明，未启用时保持界面零噪音。
 */
export function getAuthExtensionCapabilities(_env) {
  return {
    sms: false,
    wechatQr: false,
  };
}

/**
 * [预留接口] 发送短信验证码
 * @param {{ phone: string, code: string, purpose: 'register'|'login', env: object, request: Request }} ctx
 * @returns {Promise<{ ok: boolean, error?: string, cooldownSeconds?: number }>}
 */
export async function sendSmsCode(_ctx) {
  return {
    ok: false,
    notImplemented: true,
    error: '当前站点未启用短信验证码扩展（可在 functions/_lib/extensions/auth-hooks.js 中自行接入）',
  };
}

/**
 * [预留接口] 校验短信验证码
 * @param {{ phone: string, code: string, purpose: 'register'|'login', env: object, request: Request }} ctx
 * @returns {Promise<{ ok: boolean, error?: string }>}
 */
export async function verifySmsCode(_ctx) {
  return {
    ok: false,
    notImplemented: true,
    error: '当前站点未启用短信验证码扩展',
  };
}

/**
 * [预留接口] 创建微信扫码会话（登录 / 注册 / 绑定）
 * @param {{ intent: 'login'|'register'|'bind', inviteCode?: string, env: object, request: Request }} ctx
 * @returns {Promise<{ ok: boolean, ticket?: string, qrUrl?: string, expiresAt?: number, error?: string }>}
 */
export async function createWeChatQrSession(_ctx) {
  return {
    ok: false,
    notImplemented: true,
    error: '当前站点未启用微信扫码注册/登录扩展（可在 functions/_lib/extensions/auth-hooks.js 中自行接入）',
  };
}

/**
 * [预留接口] 轮询微信扫码状态
 * @param {{ ticket: string, env: object, request: Request }} ctx
 * @returns {Promise<{ ok: boolean, status?: 'pending'|'scanned'|'confirmed'|'expired', openid?: string, profile?: { nickname?: string }, error?: string }>}
 */
export async function pollWeChatQrSession(_ctx) {
  return {
    ok: false,
    notImplemented: true,
    error: '当前站点未启用微信扫码扩展',
  };
}

/**
 * [预留接口] 处理微信开放平台 OAuth2 或公众号扫码回调
 * @param {{ request: Request, env: object }} ctx
 * @returns {Promise<Response>}
 */
export async function handleWeChatQrCallback(_ctx) {
  return new Response(
    JSON.stringify({
      error: '当前站点未启用微信扫码回调扩展（可在 functions/_lib/extensions/auth-hooks.js 中自行实现）',
    }),
    {
      status: 501,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
    }
  );
}

/**
 * [预留接口] 注册前置校验钩子（可接入短信核验、Turnstile 人机校验、白名单等）
 * @param {{ username: string, displayName: string, email?: string, phone?: string, smsCode?: string, inviteCode?: string, customPayload?: object, env: object, request: Request }} ctx
 * @returns {Promise<{ ok: boolean, error?: string }>}
 */
export async function beforeRegister(_ctx) {
  return { ok: true };
}

/**
 * [预留接口] 注册成功后的异步钩子（可发送 Webhook 通知或初始化欢迎内容）
 * @param {{ user: object, env: object, request: Request }} ctx
 */
export async function afterRegister(_ctx) {
  // Default no-op
}

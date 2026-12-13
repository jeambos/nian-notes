import { authenticateRequest, jsonResponse } from '../../_lib/auth.js';
import { isEmailConfigured, normalizeEmailAddress, sendEmailViaResend } from '../../_lib/email.js';
import {
  formatSiteTemplate,
  getSiteDomainDisplay,
  getSiteHostDisplay,
  getSiteName,
  getTimezoneLabel,
  getTimezoneOffsetMs,
} from '../../_lib/site-config.js';
import { getRuntimeSiteSettings } from '../../_lib/site-settings.js';

export async function onRequestPost(context) {
  const { request, env } = context;
  const auth = await authenticateRequest(request, env);
  if (!auth) {
    return jsonResponse({ error: '未登录或登录已过期' }, 401);
  }
  if (auth.user.role !== 'admin') {
    return jsonResponse({ error: '仅管理员可发送测试邮件' }, 403);
  }
  if (!isEmailConfigured(env)) {
    return jsonResponse({ error: '尚未配置 RESEND_API_KEY 密钥' }, 400);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: '请求格式无效' }, 400);
  }

  let rawList = [];
  if (Array.isArray(body?.recipients)) {
    rawList = body.recipients;
  } else if (typeof body?.to === 'string') {
    rawList = body.to.split(/[,;\s]+/);
  }

  const recipients = Array.from(
    new Set(rawList.map((r) => normalizeEmailAddress(r)).filter(Boolean))
  ).slice(0, 5);

  if (!recipients.length) {
    return jsonResponse({ error: '请输入至少一个有效的测试邮箱地址' }, 400);
  }

  const siteSnap = await getRuntimeSiteSettings(env);
  const liveCfg = siteSnap.config;
  const nowStr = new Date(Date.now() + getTimezoneOffsetMs(liveCfg))
    .toISOString()
    .replace('T', ' ')
    .slice(0, 19);
  const siteName = getSiteName(env, liveCfg);
  const hostDisplay = getSiteHostDisplay(env, request, liveCfg);
  const domainDisplay = getSiteDomainDisplay(env, request, liveCfg);
  const tzLabel = getTimezoneLabel(liveCfg);
  const signature = formatSiteTemplate(liveCfg.email.signature, {
    siteName,
    hostDisplay,
    domainDisplay: domainDisplay || hostDisplay,
  });
  const introSource = domainDisplay ? `「${siteName}」（${domainDisplay}）` : `「${siteName}」`;

  const results = [];
  for (const to of recipients) {
    const res = await sendEmailViaResend(env, {
      to,
      subject: `「${siteName}」邮件发信测试成功`,
      text: [
        '你好：',
        '',
        `这是一封来自${introSource}的发信连通性测试邮件。`,
        '如果你在收件箱里正常看到这封信，说明域名验证与 Resend 发信已畅通，一次性登录验证码将能稳定送达。',
        '',
        `测试时间（${tzLabel}）：${nowStr}`,
        '',
        signature,
      ].join('\n'),
    });
    results.push({
      to,
      ok: Boolean(res.ok),
      id: res.id || '',
      error: res.error || '',
    });
  }

  const allOk = results.every((r) => r.ok);
  return jsonResponse({ ok: allOk, results }, allOk ? 200 : 207);
}

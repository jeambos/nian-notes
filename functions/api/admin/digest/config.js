import { authenticateRequest, jsonResponse } from '../../../_lib/auth.js';
import {
  computeNextScheduledPreview,
  getDigestConfig,
  listWeeklyReportHistory,
  resolveConfigRecipients,
  saveDigestConfig,
} from '../../../_lib/digest.js';
import { isEmailConfigured } from '../../../_lib/email.js';

export async function onRequestGet(context) {
  const { request, env } = context;
  const auth = await authenticateRequest(request, env);
  if (!auth) {
    return jsonResponse({ error: '未登录或登录已过期' }, 401);
  }
  if (auth.user.role !== 'admin') {
    return jsonResponse({ error: '仅管理员可管理内容周报' }, 403);
  }

  const [{ config, users }, history] = await Promise.all([
    getDigestConfig(env.DB),
    listWeeklyReportHistory(env.DB, 12),
  ]);

  return jsonResponse({
    config,
    resolvedRecipients: resolveConfigRecipients(config, users),
    authors: users,
    emailEnabled: isEmailConfigured(env),
    nextScheduled: computeNextScheduledPreview(Date.now(), {
      weekday: config.scheduleWeekday,
      hour: config.scheduleHour,
    }),
    history,
  });
}

export async function onRequestPut(context) {
  const { request, env } = context;
  const auth = await authenticateRequest(request, env);
  if (!auth) {
    return jsonResponse({ error: '未登录或登录已过期' }, 401);
  }
  if (auth.user.role !== 'admin') {
    return jsonResponse({ error: '仅管理员可修改内容周报设置' }, 403);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: '请求格式无效' }, 400);
  }

  try {
    const { config, users } = await saveDigestConfig(env.DB, {
      enabled: typeof body?.enabled === 'boolean' ? body.enabled : undefined,
      scope: body?.scope,
      scheduleWeekday: body?.scheduleWeekday,
      scheduleHour: body?.scheduleHour,
      recipientUserIds: Array.isArray(body?.recipientUserIds) ? body.recipientUserIds : undefined,
      extraRecipients: body?.extraRecipients !== undefined ? body.extraRecipients : undefined,
    });

    return jsonResponse({
      ok: true,
      config,
      resolvedRecipients: resolveConfigRecipients(config, users),
      nextScheduled: computeNextScheduledPreview(Date.now(), {
        weekday: config.scheduleWeekday,
        hour: config.scheduleHour,
      }),
    });
  } catch (err) {
    return jsonResponse({ error: err?.message || '保存周报设置失败' }, 400);
  }
}

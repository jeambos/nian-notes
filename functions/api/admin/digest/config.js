import { authenticateRequest, jsonResponse } from '../../../_lib/auth.js';
import {
  computeNextDailyScheduledPreview,
  computeNextScheduledPreview,
  getDigestConfig,
  listWeeklyReportHistory,
  normalizeDigestType,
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
    return jsonResponse({ error: '仅管理员可管理周报与日报' }, 403);
  }

  const [{ config, users }, { config: dailyConfig }, history] = await Promise.all([
    getDigestConfig(env.DB, 'weekly'),
    getDigestConfig(env.DB, 'daily'),
    listWeeklyReportHistory(env.DB, 20),
  ]);

  const now = Date.now();
  return jsonResponse({
    config,
    resolvedRecipients: resolveConfigRecipients(config, users),
    nextScheduled: computeNextScheduledPreview(now, {
      weekday: config.scheduleWeekday,
      hour: config.scheduleHour,
    }),
    dailyConfig,
    dailyResolvedRecipients: resolveConfigRecipients(dailyConfig, users),
    dailyNextScheduled: computeNextDailyScheduledPreview(now, {
      hour: dailyConfig.scheduleHour,
    }),
    authors: users,
    emailEnabled: isEmailConfigured(env),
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
    return jsonResponse({ error: '仅管理员可修改周报与日报设置' }, 403);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: '请求格式无效' }, 400);
  }

  const digestType = normalizeDigestType(body?.type);
  const label = digestType === 'daily' ? '日报' : '周报';

  try {
    const { config, users } = await saveDigestConfig(
      env.DB,
      {
        enabled: typeof body?.enabled === 'boolean' ? body.enabled : undefined,
        scope: body?.scope,
        scheduleWeekday: body?.scheduleWeekday,
        scheduleHour: body?.scheduleHour,
        recipientUserIds: Array.isArray(body?.recipientUserIds) ? body.recipientUserIds : undefined,
        extraRecipients: body?.extraRecipients !== undefined ? body.extraRecipients : undefined,
      },
      digestType
    );

    if (digestType === 'daily') {
      return jsonResponse({
        ok: true,
        type: 'daily',
        dailyConfig: config,
        dailyResolvedRecipients: resolveConfigRecipients(config, users),
        dailyNextScheduled: computeNextDailyScheduledPreview(Date.now(), {
          hour: config.scheduleHour,
        }),
      });
    }

    return jsonResponse({
      ok: true,
      type: 'weekly',
      config,
      resolvedRecipients: resolveConfigRecipients(config, users),
      nextScheduled: computeNextScheduledPreview(Date.now(), {
        weekday: config.scheduleWeekday,
        hour: config.scheduleHour,
      }),
    });
  } catch (err) {
    return jsonResponse({ error: err?.message || `保存${label}设置失败` }, 400);
  }
}

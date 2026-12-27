import { getAllUserEmails } from './auth.js';
import { PUBLIC_NOTE_PREDICATE } from './queries.js';
import { AUTHOR_COLORS } from './colors.js';
import { isEmailConfigured, normalizeEmailAddress, sendEmailViaResend } from './email.js';
import {
  formatSiteTemplate,
  getDigestBrandHost,
  getSiteName,
  getSiteOrigin,
  getTimezoneOffsetMs,
  resolveSiteAssetUrl,
  SITE_CONFIG,
} from './site-config.js';
import {
  getCachedRuntimeSiteConfig,
  getRuntimeSiteSettings,
} from './site-settings.js';
import { isTableDelimiterLineServer, parseNoteBlocksServer } from './ssr-render.js';

export const DIGEST_CONFIG_KEY = 'weekly_digest_config';
export const DAILY_DIGEST_CONFIG_KEY = 'daily_digest_config';
export const DEFAULT_SITE_ORIGIN = getSiteOrigin();

export function normalizeDigestType(val) {
  return val === 'daily' ? 'daily' : 'weekly';
}

function getDigestConfigKey(type = 'weekly') {
  return normalizeDigestType(type) === 'daily' ? DAILY_DIGEST_CONFIG_KEY : DIGEST_CONFIG_KEY;
}

function getLiveTzOffsetMs() {
  return getTimezoneOffsetMs(getCachedRuntimeSiteConfig());
}
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAYS_ZH = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

// Warm, restrained default epigraphs rotated deterministically by startDate
const DEFAULT_EPIGRAPHS =
  SITE_CONFIG.digest.epigraphs.length > 0
    ? SITE_CONFIG.digest.epigraphs
    : [
        '这七天里落下的字句，我都替你轻轻收好了。忙完手边的事，泡杯热茶，慢慢翻看吧。',
        '日子走得很快，好在有些念头留在了纸上。愿这一周的片刻，给你一点安静的陪伴。',
        '你没来的这几天，纸页又悄悄长厚了一点。风停的时候，坐下来读一读吧。',
        '有些话当时记下，过几天再看会有新的温度。这一周的笔迹，都在这里等你。',
        '把这一周散落的念头折进一封信里寄给你，愿你读到时，心里也亮起一点暖意。',
      ];

const DEFAULT_DAILY_EPIGRAPHS =
  Array.isArray(SITE_CONFIG.digest.dailyEpigraphs) && SITE_CONFIG.digest.dailyEpigraphs.length > 0
    ? SITE_CONFIG.digest.dailyEpigraphs
    : [
        '这一天落下的字句，我都替你轻轻收好了。闲下来的时候，慢慢翻看吧。',
        '日子一页页翻过，好在今天的念头留在了纸上。愿这几行字，给你一点安静的陪伴。',
        '把这一日散落的思绪折进信里寄给你，愿你读到时，心里也亮起一点暖意。',
        '有些话写下时还带着温度，隔日再看，或许会生出新的回响。',
        '窗外夜色沉静，纸页又添了新墨。坐下来，读一读这一天的笔迹吧。',
      ];

const COLOR_MAP = new Map(AUTHOR_COLORS.map((c) => [c.id, c]));

function getAuthorPalette(colorId) {
  return COLOR_MAP.get(colorId) || AUTHOR_COLORS[0];
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function parseDateKey(raw) {
  const s = String(raw || '').trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() + 1 !== month ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day, key: s, utcMs: dt.getTime(), dow: dt.getUTCDay() };
}

export function getBeijingDateKey(ms = Date.now()) {
  const d = new Date(Number(ms) + getLiveTzOffsetMs());
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export function getBeijingClock(ms = Date.now()) {
  const d = new Date(Number(ms) + getLiveTzOffsetMs());
  const pad = (n) => String(n).padStart(2, '0');
  return {
    dateKey: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`,
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
    dow: d.getUTCDay(),
  };
}

export function shiftDateKey(dateKey, deltaDays) {
  const parsed = parseDateKey(dateKey);
  if (!parsed) return '';
  const dt = new Date(parsed.utcMs + Number(deltaDays || 0) * DAY_MS);
  const pad = (n) => String(n).padStart(2, '0');
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

export function formatDateDots(dateKey) {
  return String(dateKey || '').replace(/-/g, '.');
}

export function formatShortDateRange(startDate, endDate) {
  const s = parseDateKey(startDate);
  const e = parseDateKey(endDate);
  if (!s || !e) return `${startDate} — ${endDate}`;
  if (startDate === endDate) return formatDateDots(startDate);
  if (s.year === e.year) {
    const pad = (n) => String(n).padStart(2, '0');
    return `${s.year}.${pad(s.month)}.${pad(s.day)} — ${pad(e.month)}.${pad(e.day)}`;
  }
  return `${formatDateDots(startDate)} — ${formatDateDots(endDate)}`;
}

function formatTimeHmBeijing(ms) {
  const d = new Date(Number(ms) + getLiveTzOffsetMs());
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

export function pickDefaultEpigraph(startDate) {
  const parsed = parseDateKey(startDate);
  const idx = parsed
    ? Math.abs(Math.floor(parsed.utcMs / (7 * DAY_MS))) % DEFAULT_EPIGRAPHS.length
    : 0;
  return DEFAULT_EPIGRAPHS[idx];
}

export function getDateRangeBoundsUtc(startDate, endDate) {
  const s = parseDateKey(startDate);
  const e = parseDateKey(endDate);
  if (!s || !e) {
    return { error: '日期格式无效，请使用 YYYY-MM-DD' };
  }
  if (s.utcMs > e.utcMs) {
    return { error: '开始日期不能晚于结束日期' };
  }
  const dayCount = Math.round((e.utcMs - s.utcMs) / DAY_MS) + 1;
  if (dayCount > 366) {
    return { error: '单次汇总范围最多支持 366 天' };
  }

  const tzOffsetMs = getLiveTzOffsetMs();
  const startMs = s.utcMs - tzOffsetMs;
  const endMs = e.utcMs + DAY_MS - tzOffsetMs - 1;
  const dayKeys = [];
  for (let i = 0; i < dayCount; i++) {
    const dt = new Date(s.utcMs + i * DAY_MS);
    const pad = (n) => String(n).padStart(2, '0');
    const key = `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
    dayKeys.push({
      date: key,
      label: `${pad(dt.getUTCMonth() + 1)}.${pad(dt.getUTCDate())}`,
      weekday: WEEKDAYS_ZH[dt.getUTCDay()] || '',
    });
  }

  return { startDate: s.key, endDate: e.key, startMs, endMs, dayCount, dayKeys };
}

export const DEFAULT_SCHEDULE_WEEKDAY = 3; // 3 = Wednesday (0=Sun..6=Sat)
export const DEFAULT_SCHEDULE_HOUR = 10; // 10:00 Beijing Time (UTC+8)
export const DEFAULT_DAILY_SCHEDULE_HOUR = 9; // 09:00 Beijing Time (UTC+8)

export function normalizeScheduleWeekday(val, fallback = DEFAULT_SCHEDULE_WEEKDAY) {
  const n = Number(val);
  return Number.isInteger(n) && n >= 0 && n <= 6 ? n : fallback;
}

export function normalizeScheduleHour(val, fallback = DEFAULT_SCHEDULE_HOUR) {
  const n = Number(val);
  return Number.isInteger(n) && n >= 0 && n <= 23 ? n : fallback;
}

export function formatHourLabel(hour) {
  return `${String(normalizeScheduleHour(hour)).padStart(2, '0')}:00`;
}

export function getWeekdayName(dow) {
  return WEEKDAYS_ZH[normalizeScheduleWeekday(dow)] || '周三';
}

/**
 * Computes the scheduled digest window for an hourly Cron execution at `nowMs`.
 * Fires ONLY when Beijing weekday & hour match the configured schedule.
 * Always reads the preceding 7 full Beijing calendar days: [today - 7, today - 1].
 */
export function computeScheduledWindow(
  nowMs = Date.now(),
  { weekday = DEFAULT_SCHEDULE_WEEKDAY, hour = DEFAULT_SCHEDULE_HOUR } = {}
) {
  const targetDow = normalizeScheduleWeekday(weekday);
  const targetHour = normalizeScheduleHour(hour);
  const clock = getBeijingClock(nowMs);
  if (clock.dow !== targetDow || clock.hour !== targetHour) {
    return {
      shouldRun: false,
      reason: 'not_scheduled_slot',
      sendDate: clock.dateKey,
      startDate: shiftDateKey(clock.dateKey, -7),
      endDate: shiftDateKey(clock.dateKey, -1),
      dayCount: 7,
    };
  }
  return {
    shouldRun: true,
    sendDate: clock.dateKey,
    startDate: shiftDateKey(clock.dateKey, -7),
    endDate: shiftDateKey(clock.dateKey, -1),
    dayCount: 7,
  };
}

/**
 * Computes the upcoming configured Beijing (weekday, hour) automatic send date
 * and its exact 7-day reading window.
 */
export function computeNextScheduledPreview(
  nowMs = Date.now(),
  { weekday = DEFAULT_SCHEDULE_WEEKDAY, hour = DEFAULT_SCHEDULE_HOUR } = {}
) {
  const targetDow = normalizeScheduleWeekday(weekday);
  const targetHour = normalizeScheduleHour(hour);
  const clock = getBeijingClock(nowMs);
  let delta = (targetDow - clock.dow + 7) % 7;
  if (delta === 0 && clock.hour >= targetHour) {
    delta = 7;
  }
  const sendDate = shiftDateKey(clock.dateKey, delta);
  return {
    sendDate,
    sendTime: formatHourLabel(targetHour),
    weekday: getWeekdayName(targetDow),
    weekdayNum: targetDow,
    hour: targetHour,
    startDate: shiftDateKey(sendDate, -7),
    endDate: shiftDateKey(sendDate, -1),
    dayCount: 7,
  };
}

/**
 * Computes the scheduled daily digest window for an hourly Cron execution at `nowMs`.
 * Fires ONLY when Beijing hour matches the configured daily scheduleHour.
 * Always reads the preceding full Beijing calendar day: [today - 1, today - 1].
 */
export function computeDailyScheduledWindow(
  nowMs = Date.now(),
  { hour = DEFAULT_DAILY_SCHEDULE_HOUR } = {}
) {
  const targetHour = normalizeScheduleHour(hour, DEFAULT_DAILY_SCHEDULE_HOUR);
  const clock = getBeijingClock(nowMs);
  const targetDate = shiftDateKey(clock.dateKey, -1);
  if (clock.hour !== targetHour) {
    return {
      shouldRun: false,
      reason: 'not_scheduled_slot',
      sendDate: clock.dateKey,
      startDate: targetDate,
      endDate: targetDate,
      dayCount: 1,
    };
  }
  return {
    shouldRun: true,
    sendDate: clock.dateKey,
    startDate: targetDate,
    endDate: targetDate,
    dayCount: 1,
  };
}

/**
 * Computes the upcoming configured Beijing daily automatic send date
 * and its 1-day reading window (previous calendar day).
 */
export function computeNextDailyScheduledPreview(
  nowMs = Date.now(),
  { hour = DEFAULT_DAILY_SCHEDULE_HOUR } = {}
) {
  const targetHour = normalizeScheduleHour(hour, DEFAULT_DAILY_SCHEDULE_HOUR);
  const clock = getBeijingClock(nowMs);
  const delta = clock.hour >= targetHour ? 1 : 0;
  const sendDate = shiftDateKey(clock.dateKey, delta);
  const sendParsed = parseDateKey(sendDate);
  const targetDate = shiftDateKey(sendDate, -1);
  return {
    sendDate,
    sendTime: formatHourLabel(targetHour),
    weekday: getWeekdayName(sendParsed ? sendParsed.dow : clock.dow),
    hour: targetHour,
    startDate: targetDate,
    endDate: targetDate,
    dayCount: 1,
  };
}

export function stripInlineMarkdown(raw) {
  return String(raw || '')
    .replace(/\r\n?/g, '\n')
    .replace(/`([^`\n]+?)`/g, '$1')
    .replace(/\*\*\*([^*\n]+?)\*\*\*/g, '$1')
    .replace(/\*\*([^*\n]+?)\*\*/g, '$1')
    .replace(/(^|[^*])\*([^*\n]+?)\*(?!\*)/g, '$1$2');
}

function toFirstLineSnippet(raw, maxLen = 44) {
  const firstLine =
    String(raw || '')
      .replace(/\r\n?/g, '\n')
      .split(/\n+/)
      .map((l) => l.trim())
      .filter((l) => Boolean(l) && !isTableDelimiterLineServer(l))
      .map((l) =>
        stripInlineMarkdown(
          l
            .replace(/^#{1,6}[ \t]+/, '')
            .replace(/[ \t]+#+$/, '')
            .replace(/^-[ \t]+/, '')
            .replace(/\\\|/g, '|')
            .replace(/^\|+|\|+$/g, '')
            .replace(/\|/g, ' ')
        )
          .replace(/\s+/g, ' ')
          .trim()
      )
      .find(Boolean) || '';
  const chars = Array.from(firstLine);
  return chars.length > maxLen ? `${chars.slice(0, maxLen).join('')}…` : firstLine;
}

function renderInlineMarkdownEmailHtml(raw) {
  const escaped = escapeHtml(raw || '');
  // 1. Protect inline quotes (`...`) first so asterisks inside quotes stay literal
  const quotes = [];
  let html = escaped.replace(/`([^`\n]+?)`/g, (_, inner) => {
    const idx = quotes.length;
    quotes.push(
      `<span style="background:#f1ece2;border-bottom:1px solid #d7cdbe;border-radius:3px;padding:0 4px;color:#3a3631;">${inner}</span>`
    );
    return `\u0000Q${idx}\u0000`;
  });
  // 2. Bold + Italic (***...***)
  html = html.replace(
    /\*\*\*([^*\n]+?)\*\*\*/g,
    '<strong style="font-weight:600;color:#1f1d1a;"><em>$1</em></strong>'
  );
  // 3. Bold (**...**)
  html = html.replace(
    /\*\*([^*\n]+?)\*\*/g,
    '<strong style="font-weight:600;color:#1f1d1a;">$1</strong>'
  );
  // 4. Italic (*...*)
  html = html.replace(/(^|[^*])\*([^*\n]+?)\*(?!\*)/g, '$1<em>$2</em>');
  // 5. Restore inline quotes
  html = html.replace(/\u0000Q(\d+)\u0000/g, (_, idx) => quotes[Number(idx)] || '');
  return html;
}

const MAX_DIGEST_NOTE_CHARS = 260;

function renderEmailBlockHtml(block, isFirst) {
  const mt = isFirst ? '0' : '9px';
  if (block.type === 'heading') {
    return `<p style="margin:${mt} 0 0;padding:0;"><strong style="font-weight:600;color:#1f1d1a;">${renderInlineMarkdownEmailHtml(block.text)}</strong></p>`;
  }
  if (block.type === 'list') {
    const itemsHtml = block.items
      .map((item) => `<li style="margin:2px 0;padding:0;">${renderInlineMarkdownEmailHtml(item.text)}</li>`)
      .join('');
    return `<ul style="margin:${mt} 0 0;padding:0 0 0 20px;">${itemsHtml}</ul>`;
  }
  if (block.type === 'table') {
    const alignCss = (idx) => (block.alignments?.[idx] ? `text-align:${block.alignments[idx]};` : 'text-align:left;');
    const headCells = block.headers
      .map(
        (cell, idx) =>
          `<th style="padding:6px 8px;border-top:1px solid #e4ddd2;border-bottom:1px solid #cfc6b8;background:#f5f2eb;font-weight:600;color:#1f1d1a;${alignCss(idx)}">${renderInlineMarkdownEmailHtml(cell)}</th>`
      )
      .join('');
    const bodyRows = block.rows
      .map(
        (row) =>
          `<tr>${row
            .map(
              (cell, idx) =>
                `<td style="padding:6px 8px;border-bottom:1px solid #ebe5db;vertical-align:top;${alignCss(idx)}">${renderInlineMarkdownEmailHtml(cell)}</td>`
            )
            .join('')}</tr>`
      )
      .join('');
    return `<table role="presentation" style="margin:${mt} 0 0;width:100%;border-collapse:collapse;font-size:14px;line-height:1.6;"><thead><tr>${headCells}</tr></thead>${bodyRows ? `<tbody>${bodyRows}</tbody>` : ''}</table>`;
  }
  return `<p style="margin:${mt} 0 0;padding:0;">${renderInlineMarkdownEmailHtml(block.text)}</p>`;
}

function blockToEmailPlain(block) {
  if (block.type === 'heading') return stripInlineMarkdown(block.text);
  if (block.type === 'list') {
    return block.items.map((item) => `- ${stripInlineMarkdown(item.text)}`).join('\n');
  }
  if (block.type === 'table') {
    const head = block.headers.map((c) => stripInlineMarkdown(c)).join(' | ');
    const rows = block.rows.map((r) => r.map((c) => stripInlineMarkdown(c)).join(' | '));
    return [head, ...rows].join('\n');
  }
  return stripInlineMarkdown(block.text);
}

function renderNoteContentEmail(rawContent, maxChars = MAX_DIGEST_NOTE_CHARS) {
  const blocks = parseNoteBlocksServer(rawContent);
  const plainBlocks = blocks.map((b) => blockToEmailPlain(b));
  const totalLen = plainBlocks.reduce((sum, p) => sum + Array.from(p).length, 0);

  if (totalLen <= maxChars) {
    return {
      html: blocks.map((b, idx) => renderEmailBlockHtml(b, idx === 0)).join(''),
      plain: plainBlocks.join('\n\n'),
      truncated: false,
    };
  }

  // Keep full formatting for blocks that fit cleanly, and cleanly trim the boundary block
  const htmlParts = [];
  const plainParts = [];
  let used = 0;

  for (let i = 0; i < blocks.length; i++) {
    const pPlain = plainBlocks[i];
    const pChars = Array.from(pPlain);
    const remaining = maxChars - used;

    if (pChars.length <= remaining) {
      htmlParts.push(renderEmailBlockHtml(blocks[i], i === 0));
      plainParts.push(pPlain);
      used += pChars.length;
      if (used >= maxChars && i < blocks.length - 1) {
        if (/<\/p>$/.test(htmlParts[htmlParts.length - 1])) {
          htmlParts[htmlParts.length - 1] = htmlParts[htmlParts.length - 1].replace(
            /<\/p>$/,
            '……</p>'
          );
        } else {
          htmlParts.push(`<p style="margin:9px 0 0;padding:0;">……</p>`);
        }
        plainParts[plainParts.length - 1] = `${plainParts[plainParts.length - 1]}……`;
        break;
      }
    } else {
      const cut = pChars
        .slice(0, Math.max(1, remaining))
        .join('')
        .replace(/[，,、；;：:\s]+$/, '');
      const trimmed = `${cut}……`;
      htmlParts.push(
        `<p style="margin:${i === 0 ? '0' : '9px 0 0'};padding:0;">${escapeHtml(trimmed)}</p>`
      );
      plainParts.push(trimmed);
      break;
    }
  }

  return {
    html: htmlParts.join(''),
    plain: plainParts.join('\n\n'),
    truncated: true,
  };
}

function countNonWhitespaceChars(text) {
  return String(text || '').replace(/\s+/g, '').length;
}

export function normalizeEmailList(input) {
  let items = [];
  if (Array.isArray(input)) {
    items = input;
  } else if (typeof input === 'string') {
    items = input.split(/[,，;\n\r\s]+/);
  }
  const seen = new Set();
  const valid = [];
  const invalid = [];

  for (const raw of items) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) continue;
    const clean = normalizeEmailAddress(trimmed);
    if (!clean) {
      invalid.push(trimmed);
      continue;
    }
    if (seen.has(clean)) continue;
    seen.add(clean);
    valid.push(clean);
  }
  return { valid, invalid };
}

export async function getDigestConfig(db, type = 'weekly') {
  const digestType = normalizeDigestType(type);
  const configKey = getDigestConfigKey(digestType);
  const [configRow, usersRes, emailMap] = await Promise.all([
    db.prepare('SELECT value FROM app_config WHERE key = ?1').bind(configKey).first(),
    db
      .prepare(
        'SELECT id, username, display_name, color, role FROM users ORDER BY created_at ASC, id ASC'
      )
      .all(),
    getAllUserEmails(db),
  ]);

  const users = (usersRes?.results || []).map((u) => ({
    id: u.id,
    username: u.username,
    displayName: u.display_name,
    color: u.color || 'orange',
    role: u.role || 'author',
    email: normalizeEmailAddress(emailMap.get(u.id) || ''),
  }));

  let parsed = null;
  const rawVal = configRow?.value;
  if (rawVal) {
    try {
      parsed = JSON.parse(rawVal);
    } catch {
      parsed = null;
    }
  }

  const validUserIdSet = new Set(users.filter((u) => u.email).map((u) => u.id));
  const recipientsConfigured = Boolean(parsed && parsed.recipientsConfigured);
  let recipientUserIds = [];
  if (recipientsConfigured && Array.isArray(parsed.recipientUserIds)) {
    recipientUserIds = parsed.recipientUserIds.filter((id) => validUserIdSet.has(id));
  } else {
    recipientUserIds = users.filter((u) => u.email).map((u) => u.id);
  }

  const { valid: extraRecipients } = normalizeEmailList(parsed?.extraRecipients || []);

  if (digestType === 'daily') {
    const config = {
      enabled: parsed && typeof parsed.enabled === 'boolean' ? parsed.enabled : false,
      scope: parsed?.scope === 'public' ? 'public' : 'all',
      scheduleHour: normalizeScheduleHour(parsed?.scheduleHour, DEFAULT_DAILY_SCHEDULE_HOUR),
      recipientsConfigured,
      recipientUserIds,
      extraRecipients,
    };
    return { config, users };
  }

  const config = {
    enabled: parsed && typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
    scope: parsed?.scope === 'public' ? 'public' : 'all',
    scheduleWeekday: normalizeScheduleWeekday(parsed?.scheduleWeekday, DEFAULT_SCHEDULE_WEEKDAY),
    scheduleHour: normalizeScheduleHour(parsed?.scheduleHour, DEFAULT_SCHEDULE_HOUR),
    recipientsConfigured,
    recipientUserIds,
    extraRecipients,
  };

  return { config, users };
}

export function resolveConfigRecipients(config, users) {
  const userMap = new Map((users || []).map((u) => [u.id, u]));
  const combined = [];
  for (const uid of config.recipientUserIds || []) {
    const u = userMap.get(uid);
    if (u?.email) combined.push(u.email);
  }
  for (const addr of config.extraRecipients || []) {
    combined.push(addr);
  }
  return normalizeEmailList(combined).valid;
}

export async function saveDigestConfig(db, nextPartial, type = 'weekly') {
  const digestType = normalizeDigestType(type);
  const configKey = getDigestConfigKey(digestType);
  const { config: current, users } = await getDigestConfig(db, digestType);
  const validUserIdSet = new Set(users.filter((u) => u.email).map((u) => u.id));

  const enabled =
    typeof nextPartial?.enabled === 'boolean' ? nextPartial.enabled : current.enabled;
  const scope =
    nextPartial?.scope === 'public'
      ? 'public'
      : nextPartial?.scope === 'all'
        ? 'all'
        : current.scope;
  const scheduleHour =
    nextPartial?.scheduleHour !== undefined
      ? normalizeScheduleHour(nextPartial.scheduleHour, current.scheduleHour)
      : current.scheduleHour;

  let recipientUserIds = current.recipientUserIds;
  let recipientsConfigured = current.recipientsConfigured;
  if (Array.isArray(nextPartial?.recipientUserIds)) {
    recipientUserIds = Array.from(
      new Set(nextPartial.recipientUserIds.filter((id) => validUserIdSet.has(id)))
    );
    recipientsConfigured = true;
  }

  let extraRecipients = current.extraRecipients;
  if (nextPartial?.extraRecipients !== undefined) {
    const { valid, invalid } = normalizeEmailList(nextPartial.extraRecipients);
    if (invalid.length) {
      throw new Error(`以下收件人邮箱格式无效：${invalid.join('、')}`);
    }
    extraRecipients = valid;
    recipientsConfigured = true;
  }

  const saved =
    digestType === 'daily'
      ? {
          enabled,
          scope,
          scheduleHour,
          recipientsConfigured,
          recipientUserIds,
          extraRecipients,
          updatedAt: Date.now(),
        }
      : {
          enabled,
          scope,
          scheduleWeekday:
            nextPartial?.scheduleWeekday !== undefined
              ? normalizeScheduleWeekday(nextPartial.scheduleWeekday, current.scheduleWeekday)
              : current.scheduleWeekday,
          scheduleHour,
          recipientsConfigured,
          recipientUserIds,
          extraRecipients,
          updatedAt: Date.now(),
        };

  await db
    .prepare(
      `INSERT INTO app_config (key, value) VALUES (?1, ?2)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`
    )
    .bind(configKey, JSON.stringify(saved))
    .run();

  return { config: saved, users };
}

export async function listWeeklyReportHistory(db, limit = 20) {
  const safeLimit = Math.max(1, Math.min(30, Number(limit) || 20));
  const { results } = await db
    .prepare(
      `SELECT id, mode, start_date, end_date, scope, subject, note_count, char_count,
              recipients_json, status, error_message, created_at
       FROM weekly_reports
       ORDER BY created_at DESC, id DESC
       LIMIT ?1`
    )
    .bind(safeLimit)
    .all();

  return (results || []).map((row) => {
    let recipients = [];
    try {
      const parsed = JSON.parse(row.recipients_json || '[]');
      if (Array.isArray(parsed)) recipients = parsed;
    } catch {
      recipients = [];
    }
    const rawMode = String(row.mode || 'manual');
    const type = rawMode === 'daily_auto' || rawMode === 'daily_manual' ? 'daily' : 'weekly';
    const mode = rawMode === 'auto' || rawMode === 'daily_auto' ? 'auto' : 'manual';
    return {
      id: row.id,
      type,
      mode,
      rawMode,
      startDate: row.start_date,
      endDate: row.end_date,
      scope: row.scope || 'all',
      subject: row.subject,
      noteCount: Number(row.note_count || 0),
      charCount: Number(row.char_count || 0),
      recipients,
      status: row.status,
      errorMessage: row.error_message || '',
      createdAt: Number(row.created_at || 0),
    };
  });
}

export async function buildWeeklyDigest(
  db,
  {
    type = 'weekly',
    startDate,
    endDate,
    scope = 'all',
    customNote = '',
    origin = DEFAULT_SITE_ORIGIN,
    siteName = '',
    brandHost = '',
    iconUrl = '',
    subjectTemplate = '',
    epigraphs = null,
  } = {}
) {
  const digestType = normalizeDigestType(type);
  const isDaily = digestType === 'daily';
  const range = getDateRangeBoundsUtc(startDate, endDate);
  if (range.error) {
    throw new Error(range.error);
  }

  const publicOnly = scope === 'public';
  const publicPredicate = publicOnly ? `AND ${PUBLIC_NOTE_PREDICATE}` : '';

  const notesQuery = db
    .prepare(
      `SELECT n.id, n.content, n.created_at, n.reply_to_note_id,
              u.id AS author_id, u.display_name AS author_name, u.color AS author_color,
              (SELECT t.name
               FROM note_tags nt
               JOIN tags t ON t.id = nt.tag_id
               WHERE nt.note_id = n.id
               ORDER BY t.id ASC
               LIMIT 1) AS primary_tag,
              (SELECT t.is_public
               FROM note_tags nt
               JOIN tags t ON t.id = nt.tag_id
               WHERE nt.note_id = n.id
               ORDER BY t.id ASC
               LIMIT 1) AS tag_is_public
       FROM notes n
       JOIN users u ON u.id = n.author_id
       WHERE n.created_at >= ?1 AND n.created_at <= ?2
       ${publicPredicate}
       ORDER BY n.created_at ASC, n.batch_order ASC, n.id ASC`
    )
    .bind(range.startMs, range.endMs);

  const { results: rawNotes } = await notesQuery.all();
  const rows = rawNotes || [];

  // Load quoted parent notes if any replies exist in this period
  const parentIds = Array.from(
    new Set(
      rows
        .map((r) => Number(r.reply_to_note_id))
        .filter((id) => Number.isInteger(id) && id > 0)
    )
  );
  const parentMap = new Map();
  if (parentIds.length) {
    const CHUNK_SIZE = 60; // Stay safely under D1's 100 bound-parameter limit
    const parentStmts = [];
    for (let offset = 0; offset < parentIds.length; offset += CHUNK_SIZE) {
      const chunk = parentIds.slice(offset, offset + CHUNK_SIZE);
      const placeholders = chunk.map((_, i) => `?${i + 1}`).join(', ');
      parentStmts.push(
        db
          .prepare(
            `SELECT n.id, n.content, n.created_at,
                    u.display_name AS author_name,
                    (SELECT t.name
                     FROM note_tags nt
                     JOIN tags t ON t.id = nt.tag_id
                     WHERE nt.note_id = n.id
                     ORDER BY t.id ASC
                     LIMIT 1) AS primary_tag
             FROM notes n
             JOIN users u ON u.id = n.author_id
             WHERE n.id IN (${placeholders})
             ${publicPredicate}`
          )
          .bind(...chunk)
      );
    }

    const batchRes = await db.batch(parentStmts);
    for (const part of batchRes || []) {
      for (const p of part?.results || []) {
        parentMap.set(p.id, {
          id: p.id,
          tag: p.primary_tag || '',
          snippet: toFirstLineSnippet(p.content, 40),
          authorName: p.author_name || '',
          createdAt: Number(p.created_at || 0),
        });
      }
    }
  }

  const cleanOrigin = String(origin || DEFAULT_SITE_ORIGIN).replace(/\/+$/, '');
  const dailyMap = new Map(
    range.dayKeys.map((d) => [
      d.date,
      {
        ...d,
        count: 0,
        charCount: 0,
        url: `${cleanOrigin}/nian/dates/${d.date}`,
        notes: [],
      },
    ])
  );
  const authorMap = new Map();
  const tagNameSet = new Set();

  let totalChars = 0;
  let replyCount = 0;

  for (const row of rows) {
    const charCount = countNonWhitespaceChars(row.content);
    totalChars += charCount;
    const dateKey = getBeijingDateKey(row.created_at);
    const dayEntry = dailyMap.get(dateKey);

    const palette = getAuthorPalette(row.author_color);
    let authorEntry = authorMap.get(row.author_id);
    if (!authorEntry) {
      authorEntry = {
        id: row.author_id,
        name: row.author_name,
        color: row.author_color || 'orange',
        dot: palette.dot,
        text: palette.text,
        noteCount: 0,
        charCount: 0,
        activeDateSet: new Set(),
        url: `${cleanOrigin}/nian/authors/${encodeURIComponent(row.author_id)}`,
      };
      authorMap.set(row.author_id, authorEntry);
    }
    authorEntry.noteCount += 1;
    authorEntry.charCount += charCount;
    authorEntry.activeDateSet.add(dateKey);

    const tagName = row.primary_tag || '';
    const tagIsPublic = row.tag_is_public === 0 ? false : true;
    if (tagName) tagNameSet.add(tagName);

    const noteUrl = tagName
      ? `${cleanOrigin}/nian/${encodeURIComponent(tagName)}#note-${row.id}`
      : `${cleanOrigin}/nian/dates/${dateKey}#note-${row.id}`;
    const tagUrl = tagName
      ? `${cleanOrigin}/nian/${encodeURIComponent(tagName)}`
      : `${cleanOrigin}/nian`;

    let replyTo = null;
    const parentId = row.reply_to_note_id ? Number(row.reply_to_note_id) : null;
    if (parentId && parentMap.has(parentId)) {
      const parent = parentMap.get(parentId);
      const parentUrl = parent.tag
        ? `${cleanOrigin}/nian/${encodeURIComponent(parent.tag)}#note-${parent.id}`
        : `${cleanOrigin}/nian/dates/${getBeijingDateKey(parent.createdAt)}#note-${parent.id}`;
      replyTo = {
        id: parent.id,
        snippet: parent.snippet,
        authorName: parent.authorName,
        url: parentUrl,
      };
      replyCount += 1;
    }

    const rendered = renderNoteContentEmail(row.content);
    const noteObj = {
      id: row.id,
      charCount,
      createdAt: Number(row.created_at || 0),
      timeHm: formatTimeHmBeijing(row.created_at),
      dateKey,
      tag: tagName,
      tagIsPublic,
      tagUrl,
      url: noteUrl,
      html: rendered.html,
      plain: rendered.plain,
      truncated: rendered.truncated,
      replyTo,
      author: {
        id: row.author_id,
        name: row.author_name,
        dot: palette.dot,
        text: palette.text,
      },
    };

    if (dayEntry) {
      dayEntry.count += 1;
      dayEntry.charCount += charCount;
      dayEntry.notes.push(noteObj);
    }
  }

  const dailyAll = Array.from(dailyMap.values());
  const activeDays = dailyAll.filter((d) => d.count > 0).length;
  const maxDailyChars = dailyAll.reduce((m, d) => Math.max(m, d.charCount), 0);

  const singleDaySummary = isDaily || range.dayCount === 1;
  const authors = Array.from(authorMap.values())
    .map((a) => ({
      id: a.id,
      name: a.name,
      color: a.color,
      dot: a.dot,
      text: a.text,
      activeDays: a.activeDateSet.size,
      noteCount: a.noteCount,
      charCount: a.charCount,
      url: a.url,
      summaryLine: singleDaySummary
        ? `${a.name}写下了${a.noteCount}条笔记，共${a.charCount}字。`
        : `${a.name}写了${a.activeDateSet.size}天，贡献了${a.noteCount}条笔记，共${a.charCount}字。`,
    }))
    .sort((a, b) => b.charCount - a.charCount || b.noteCount - a.noteCount);

  const activeDayGroups = dailyAll.filter((d) => d.notes.length > 0);

  const summary = {
    type: digestType,
    startDate: range.startDate,
    endDate: range.endDate,
    rangeLabel: formatShortDateRange(range.startDate, range.endDate),
    dayCount: range.dayCount,
    scope: publicOnly ? 'public' : 'all',
    noteCount: rows.length,
    charCount: totalChars,
    activeDays,
    tagCount: tagNameSet.size,
    authorCount: authors.length,
    replyCount,
  };

  const siteSnap = await getRuntimeSiteSettings({ DB: db }, { skipCacheWrite: true });
  const liveCfg = siteSnap.config;
  const activeEpigraphs =
    Array.isArray(epigraphs) && epigraphs.length
      ? epigraphs
      : isDaily
        ? liveCfg.digest.dailyEpigraphs?.length
          ? liveCfg.digest.dailyEpigraphs
          : DEFAULT_DAILY_EPIGRAPHS
        : liveCfg.digest.epigraphs.length
          ? liveCfg.digest.epigraphs
          : DEFAULT_EPIGRAPHS;
  const pickEpigraph = (dateStr) => {
    const parsed = parseDateKey(dateStr);
    const stepMs = isDaily ? DAY_MS : 7 * DAY_MS;
    const idx = parsed
      ? Math.abs(Math.floor(parsed.utcMs / stepMs)) % activeEpigraphs.length
      : 0;
    return activeEpigraphs[idx];
  };

  const cleanCustomNote = String(customNote || '').trim().slice(0, 400);
  const epigraph = cleanCustomNote || pickEpigraph(range.startDate);
  const effectiveSiteName = String(siteName || liveCfg.site.name || getSiteName()).trim() || '念';
  const effectiveBrandHost =
    String(brandHost || '').trim() ||
    liveCfg.digest.brandHost ||
    (cleanOrigin
      ? (() => {
          try {
            return new URL(cleanOrigin).host;
          } catch {
            return '';
          }
        })()
      : '');
  const rawIcon = liveCfg.site.icons.icon192 || '/nian/assets/icons/nian-icon-192.png';
  const effectiveIconUrl =
    String(iconUrl || '').trim() ||
    (/^https?:\/\//i.test(rawIcon)
      ? rawIcon
      : cleanOrigin
        ? `${cleanOrigin}${rawIcon.startsWith('/') ? '' : '/'}${rawIcon}`
        : resolveSiteAssetUrl(rawIcon));
  const rawSubjectTpl =
    String(
      subjectTemplate ||
        (isDaily ? liveCfg.digest.dailySubjectTemplate : liveCfg.digest.subjectTemplate) ||
        ''
    ).trim() ||
    (isDaily
      ? '{rangeLabel}，有{noteCount}条，共{charCount}字笔记在「{siteName}」等着你'
      : '你没来的这一周，有{noteCount}条，共{charCount}字笔记在「{siteName}」等着你');
  const subject = formatSiteTemplate(rawSubjectTpl, {
    siteName: effectiveSiteName,
    noteCount: summary.noteCount,
    charCount: summary.charCount,
    rangeLabel: summary.rangeLabel,
    startDate: summary.startDate,
    endDate: summary.endDate,
  });

  const dailyMeta = dailyAll.map((d) => ({
    date: d.date,
    label: d.label,
    weekday: d.weekday,
    count: d.count,
    charCount: d.charCount,
    url: d.url,
  }));

  const text = renderDigestPlainText({
    summary,
    authors,
    daily: dailyMeta,
    dayGroups: activeDayGroups,
    epigraph,
    origin: cleanOrigin,
  });

  const html = renderDigestEmailHtml({
    summary,
    authors,
    daily: dailyMeta,
    maxDailyChars,
    dayGroups: activeDayGroups,
    epigraph,
    origin: cleanOrigin,
    siteName: effectiveSiteName,
    brandHost: effectiveBrandHost,
    iconUrl: effectiveIconUrl,
    subject,
  });

  return {
    summary,
    authors,
    daily: dailyMeta,
    days: activeDayGroups,
    epigraph,
    subject,
    text,
    html,
  };
}

function renderDigestPlainText({ summary, authors, daily, dayGroups, epigraph, origin }) {
  const isDaily = summary.type === 'daily';
  const lines = [];

  // Keep author summary line(s) at the very top so email clients show it in inbox preview
  if (authors.length) {
    for (const a of authors) {
      lines.push(a.summaryLine);
    }
  } else {
    lines.push(
      summary.dayCount === 1
        ? `${summary.rangeLabel}暂未留下新的笔记。`
        : `${summary.rangeLabel}（共 ${summary.dayCount} 天）暂未留下新的笔记。`
    );
  }

  lines.push('');
  lines.push(epigraph);
  lines.push(`—— ${summary.rangeLabel}`);

  if (summary.noteCount === 0) {
    lines.push('');
    lines.push(`首页：${origin}/nian`);
    lines.push(`撰写：${origin}/nian/write/`);
    return lines.join('\n');
  }

  const activeDaily = daily.filter((d) => d.charCount > 0);
  if (daily.length > 1 && activeDaily.length) {
    lines.push('');
    lines.push('【每日笔迹节奏（字数）】');
    for (const d of activeDaily) {
      lines.push(`- ${d.label} ${d.weekday}：${d.charCount}字（${d.count}条）  ${d.url}`);
    }
  }

  lines.push('');
  lines.push(isDaily ? '【本日笔记】' : '【本周笔记】');
  for (const day of dayGroups) {
    lines.push('');
    lines.push(`=== ${formatDateDots(day.date)} ${day.weekday}（${day.count}条 · ${day.charCount}字） ===`);
    for (const n of day.notes) {
      lines.push('');
      lines.push(n.plain);
      const tagPart = n.tag ? ` #${n.tag}` : '';
      const readMorePart = n.truncated ? `（全文共${n.charCount}字，点击链接查看）` : '';
      lines.push(`— ${n.author.name} · ${n.timeHm}${tagPart}${readMorePart}  ${n.url}`);
      if (n.replyTo) {
        lines.push(`  ↳ 引自 ${n.replyTo.authorName}：「${n.replyTo.snippet}」 ${n.replyTo.url}`);
      }
    }
  }

  lines.push('');
  lines.push('—');
  lines.push(`首页：${origin}/nian`);
  lines.push(`撰写：${origin}/nian/write/`);
  return lines.join('\n');
}

function formatCompactCharNum(n) {
  const num = Number(n || 0);
  if (num <= 0) return '·';
  if (num >= 10000) return `${(num / 1000).toFixed(1)}k`;
  return String(num);
}

function renderDigestEmailHtml({
  summary,
  authors,
  daily,
  maxDailyChars,
  dayGroups,
  epigraph,
  origin,
  siteName = getSiteName(),
  brandHost = '',
  iconUrl = '',
  subject = '',
}) {
  const isDaily = summary.type === 'daily';
  const digestBadgeLabel = isDaily ? '日报' : '周报';
  const mastheadDateLabel =
    summary.dayCount === 1 && daily[0]?.weekday
      ? `${summary.rangeLabel} · ${daily[0].weekday}`
      : summary.rangeLabel;
  const summaryLines = authors.length
    ? authors.map((a) => a.summaryLine)
    : [
        summary.dayCount === 1
          ? `${summary.rangeLabel}暂未留下新的笔记。`
          : `${summary.rangeLabel}（共 ${summary.dayCount} 天）暂未留下新的笔记。`,
      ];

  const preheaderText = summaryLines.join(' ');
  const preheaderPad = '&zwnj;&nbsp;'.repeat(48);

  // Top visible single-line(s) author summary (appears first in HTML body for Gmail & QQ Mail)
  const authorSummaryRowsHtml = authors.length
    ? authors
        .map(
          (a, idx) => `
            <div style="${idx > 0 ? 'margin-top:6px;' : ''}font-size:14.5px;line-height:1.75;color:#2a2825;font-weight:500;">
              <span style="display:inline-block;width:6px;height:6px;border-radius:50%;background:${escapeHtml(a.dot)};vertical-align:middle;margin-right:7px;"></span>${escapeHtml(a.summaryLine)}
            </div>
          `
        )
        .join('')
    : `<div style="font-size:14.5px;line-height:1.75;color:#6c665d;">${escapeHtml(summaryLines[0])}</div>`;

  // Daily rhythm chart by character count (字数) — shown only for multi-day ranges
  let dailyHtml = '';
  if (daily.length > 1 && summary.noteCount > 0) {
    if (daily.length <= 14) {
      const cells = daily
        .map((d) => {
          const ratio = maxDailyChars > 0 ? d.charCount / maxDailyChars : 0;
          const barHeight = d.charCount > 0 ? Math.max(6, Math.round(ratio * 38)) : 3;
          const barColor =
            d.charCount === 0
              ? '#ebe6dc'
              : ratio >= 0.75
                ? '#b47047'
                : ratio >= 0.35
                  ? '#d39c76'
                  : '#e5c6ab';
          const numColor = d.charCount > 0 ? '#2a2825' : '#b7b0a6';
          return `
            <td align="center" valign="bottom" style="padding:0 2px;vertical-align:bottom;">
              <div style="font-size:10.5px;color:${numColor};margin-bottom:4px;font-variant-numeric:tabular-nums;white-space:nowrap;">${formatCompactCharNum(d.charCount)}</div>
              <a href="${escapeHtml(d.url)}" style="display:block;text-decoration:none;">
                <div style="width:16px;height:${barHeight}px;margin:0 auto;border-radius:4px 4px 2px 2px;background:${barColor};"></div>
              </a>
              <div style="font-size:10px;color:#8e887f;margin-top:5px;white-space:nowrap;">${escapeHtml(d.label.slice(3))}</div>
              <div style="font-size:9.5px;color:#aba49a;">${escapeHtml(d.weekday.replace('周', ''))}</div>
            </td>
          `;
        })
        .join('');

      dailyHtml = `
        <tr>
          <td style="padding:0 0 22px 0;">
            <div style="padding:16px 18px;background:#fdfcf9;border:1px solid #eae5da;border-radius:12px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:12px;">
                <tr>
                  <td style="font-size:11.5px;letter-spacing:0.06em;color:#8e887f;">每日笔迹节奏（字数）</td>
                  <td align="right" style="font-size:11px;color:#aba49a;">${escapeHtml(summary.rangeLabel)}</td>
                </tr>
              </table>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>${cells}</tr>
              </table>
            </div>
          </td>
        </tr>
      `;
    } else {
      const topDays = [...daily]
        .filter((d) => d.charCount > 0)
        .sort((a, b) => b.charCount - a.charCount || b.count - a.count)
        .slice(0, 6);
      if (topDays.length) {
        dailyHtml = `
          <tr>
            <td style="padding:0 0 22px 0;">
              <div style="padding:16px 18px;background:#fdfcf9;border:1px solid #eae5da;border-radius:12px;">
                <div style="font-size:11.5px;letter-spacing:0.06em;color:#8e887f;margin-bottom:10px;">字数最多的日子</div>
                <div style="font-size:13px;line-height:2;color:#5a554e;">
                  ${topDays
                    .map(
                      (d) =>
                        `<a href="${escapeHtml(d.url)}" style="display:inline-block;margin-right:14px;color:#2a2825;text-decoration:none;border-bottom:1px dotted #cfc7ba;">${escapeHtml(d.label)} ${escapeHtml(d.weekday)} · ${d.charCount}字</a>`
                    )
                    .join('')}
                </div>
              </div>
            </td>
          </tr>
        `;
      }
    }
  }

  // All notes grouped chronologically by date
  const daysHtml = dayGroups
    .map((day) => {
      const notesHtml = day.notes
        .map((n, idx) => {
          const tagBadgeHtml = n.tag
            ? `<a href="${escapeHtml(n.tagUrl)}" style="display:inline-block;padding:1px 8px;border-radius:999px;background:#f4efe6;color:#7a6f63;font-size:11.5px;text-decoration:none;"># ${escapeHtml(n.tag)}</a>`
            : '';

          const replyHtml = n.replyTo
            ? `
              <div style="margin-top:8px;padding:5px 9px;border-left:2px solid #d7c7b5;background:#f7f4ec;border-radius:0 6px 6px 0;font-size:12px;line-height:1.55;color:#7e776d;">
                <a href="${escapeHtml(n.replyTo.url)}" style="color:#7e776d;text-decoration:none;">引自 ${escapeHtml(n.replyTo.authorName)}：「${escapeHtml(n.replyTo.snippet)}」</a>
              </div>
            `
            : '';

          return `
            <div style="${idx > 0 ? 'margin-top:16px;padding-top:16px;border-top:1px dashed #ebe5d9;' : ''}">
              <div style="font-size:15px;line-height:1.9;color:#2a2825;font-family:'Songti SC','Noto Serif SC',Georgia,serif;word-break:break-word;">
                ${n.html}
              </div>
              ${
                n.truncated
                  ? `<div style="margin-top:8px;font-size:12.5px;line-height:1.5;">
                       <a href="${escapeHtml(n.url)}" style="color:#b47047;text-decoration:none;border-bottom:1px solid #dec3af;padding-bottom:1px;">阅读全文（共 ${n.charCount} 字）→</a>
                     </div>`
                  : ''
              }
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:10px;">
                <tr>
                  <td align="left" valign="middle" style="padding:0;">
                    ${tagBadgeHtml}
                  </td>
                  <td align="right" valign="middle" style="padding:0;font-size:12px;color:#8e887f;white-space:nowrap;">
                    <span style="display:inline-block;width:5px;height:5px;border-radius:50%;background:${escapeHtml(n.author.dot)};vertical-align:middle;margin-right:5px;"></span>
                    <span style="color:${escapeHtml(n.author.text)};">${escapeHtml(n.author.name)}</span>
                    <span style="margin:0 5px;color:#cfc7ba;">·</span>
                    <a href="${escapeHtml(n.url)}" style="color:#8e887f;text-decoration:none;">${escapeHtml(n.timeHm)}</a>
                  </td>
                </tr>
              </table>
              ${replyHtml}
            </div>
          `;
        })
        .join('');

      return `
        <tr>
          <td style="padding:0 0 16px 0;">
            <div style="padding:18px 20px;background:#fdfcf9;border:1px solid #eae5da;border-radius:12px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:14px;padding-bottom:10px;border-bottom:1px solid #f0ebe0;">
                <tr>
                  <td style="font-size:15.5px;font-weight:600;color:#2a2825;font-family:'Songti SC','Noto Serif SC',Georgia,serif;font-variant-numeric:tabular-nums;">
                    <a href="${escapeHtml(day.url)}" style="color:#2a2825;text-decoration:none;">${escapeHtml(formatDateDots(day.date))} <span style="font-size:12.5px;font-weight:400;color:#8e887f;margin-left:4px;">${escapeHtml(day.weekday)}</span></a>
                  </td>
                  <td align="right" style="font-size:12px;color:#8e887f;white-space:nowrap;font-variant-numeric:tabular-nums;">
                    ${day.count} 条 · ${day.charCount} 字
                  </td>
                </tr>
              </table>
              ${notesHtml}
            </div>
          </td>
        </tr>
      `;
    })
    .join('');

  const emptyHtml =
    summary.noteCount === 0
      ? `
        <tr>
          <td style="padding:4px 0 22px 0;">
            <div style="padding:28px 20px;text-align:center;background:#fdfcf9;border:1px solid #eae5da;border-radius:12px;font-size:14.5px;color:#8e887f;">
              ${isDaily ? '这一天暂未留下新的笔记。' : '这一周期内暂未留下新的笔记。'}
            </div>
          </td>
        </tr>
      `
      : '';

  return `<!DOCTYPE html>
<html lang="${escapeHtml(getCachedRuntimeSiteConfig().site.lang || 'zh-CN')}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(subject || `你没来的这一周，有${summary.noteCount}条，共${summary.charCount}字笔记在「${siteName}」等着你`)}</title>
</head>
<body style="margin:0;padding:0;background:#faf9f5;color:#2a2825;font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Hiragino Sans GB','Microsoft YaHei',sans-serif;-webkit-font-smoothing:antialiased;">
  <!-- Inbox preheader summary for Gmail / QQ Mail / Apple Mail -->
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;font-size:1px;line-height:1px;mso-hide:all;">${escapeHtml(preheaderText)}${preheaderPad}</div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#faf9f5;padding:28px 14px 40px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;text-align:left;">
          <!-- Masthead / Title Bar with Site Logo -->
          <tr>
            <td style="padding:0 4px 18px 4px;border-bottom:1px solid #e7e2d7;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td width="46" valign="middle" style="padding:0 12px 0 0;">
                    <a href="${escapeHtml(origin)}/nian" style="display:block;text-decoration:none;">
                      <img
                        src="${escapeHtml(iconUrl || `${origin}${SITE_CONFIG.site.icons.icon192}`)}"
                        alt=""
                        width="42"
                        height="42"
                        style="display:block;width:42px;height:42px;border:0;border-radius:12px;"
                      />
                    </a>
                  </td>
                  <td valign="middle" style="padding:0;">
                    <div style="font-family:'Songti SC','Noto Serif SC',Georgia,serif;font-size:19px;font-weight:600;line-height:1.25;color:#2a2825;letter-spacing:0.04em;">
                      <a href="${escapeHtml(origin)}/nian" style="color:#2a2825;text-decoration:none;">${escapeHtml(siteName)}</a><span style="font-size:12.5px;font-weight:400;color:#b47047;margin-left:8px;letter-spacing:0.1em;">${escapeHtml(digestBadgeLabel)}</span>
                    </div>
                    <div style="margin-top:3px;font-size:12px;line-height:1.4;color:#8e887f;font-variant-numeric:tabular-nums;">
                      ${escapeHtml(mastheadDateLabel)}
                    </div>
                  </td>
                  <td align="right" valign="middle" style="padding:0;font-size:11.5px;color:#aba49a;white-space:nowrap;">
                    ${escapeHtml(brandHost)}
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <tr><td style="height:18px;"></td></tr>

          <!-- Top Author Summary -->
          <tr>
            <td style="padding:0 0 18px 0;">
              <div style="padding:16px 18px;background:#fdfcf9;border:1px solid #eae5da;border-radius:12px;">
                ${authorSummaryRowsHtml}
              </div>
            </td>
          </tr>

          <!-- Warm Epigraph Divider between summary and body -->
          <tr>
            <td style="padding:0 4px 24px 4px;">
              <div style="padding:14px 16px;background:#f5f1e8;border-left:3px solid #b47047;border-radius:0 10px 10px 0;font-family:'Songti SC','Noto Serif SC',Georgia,serif;font-size:14.5px;line-height:1.85;color:#4a453e;">
                ${escapeHtml(epigraph).replace(/\n/g, '<br />')}
              </div>
            </td>
          </tr>

          <!-- Daily Rhythm (Characters) -->
          ${dailyHtml}

          <!-- Notes Chronologically by Date -->
          ${emptyHtml}
          ${daysHtml}

          <!-- Minimal Footer: Home & Write only -->
          <tr>
            <td style="padding:20px 4px 0 4px;border-top:1px solid #e7e2d7;text-align:center;">
              <div style="font-size:13px;color:#8e887f;line-height:1.8;">
                <a href="${escapeHtml(origin)}/nian" style="color:#2a2825;text-decoration:none;border-bottom:1px solid #cfc7ba;padding-bottom:1px;">首页</a>
                <span style="margin:0 14px;color:#d6cfc2;">·</span>
                <a href="${escapeHtml(origin)}/nian/write/" style="color:#2a2825;text-decoration:none;border-bottom:1px solid #cfc7ba;padding-bottom:1px;">撰写</a>
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function sleepMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function insertWeeklyReportLog(
  db,
  { mode, startDate, endDate, scope, subject, noteCount, charCount, recipients, status, errorMessage }
) {
  const now = Date.now();
  const res = await db
    .prepare(
      `INSERT INTO weekly_reports
        (mode, start_date, end_date, scope, subject, note_count, char_count, recipients_json, status, error_message, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)`
    )
    .bind(
      mode,
      startDate,
      endDate,
      scope,
      subject,
      Number(noteCount || 0),
      Number(charCount || 0),
      JSON.stringify(recipients || []),
      status,
      errorMessage || null,
      now
    )
    .run();

  const rawMode = String(mode || 'manual');
  const type = rawMode === 'daily_auto' || rawMode === 'daily_manual' ? 'daily' : 'weekly';
  const normalizedMode = rawMode === 'auto' || rawMode === 'daily_auto' ? 'auto' : 'manual';

  return {
    id: res?.meta?.last_row_id || null,
    type,
    mode: normalizedMode,
    rawMode,
    startDate,
    endDate,
    scope,
    subject,
    noteCount: Number(noteCount || 0),
    charCount: Number(charCount || 0),
    recipients: recipients || [],
    status,
    errorMessage: errorMessage || '',
    createdAt: now,
  };
}

export async function dispatchWeeklyDigest(
  env,
  {
    type = 'weekly',
    startDate,
    endDate,
    scope = 'all',
    recipients = [],
    mode = 'manual',
    customNote = '',
    origin = '',
    siteName = '',
    brandHost = '',
  }
) {
  const digestType = normalizeDigestType(type);
  const isDaily = digestType === 'daily';
  const dbMode = isDaily
    ? mode === 'auto'
      ? 'daily_auto'
      : 'daily_manual'
    : mode === 'auto'
      ? 'auto'
      : 'manual';

  const siteSnap = await getRuntimeSiteSettings(env);
  const liveCfg = siteSnap.config;
  origin = origin || getSiteOrigin(env, null, liveCfg);
  siteName = siteName || getSiteName(env, liveCfg);
  brandHost = brandHost || getDigestBrandHost(env, null, liveCfg);
  const digest = await buildWeeklyDigest(env.DB, {
    type: digestType,
    startDate,
    endDate,
    scope,
    customNote,
    origin,
    siteName,
    brandHost,
  });

  if (digest.summary.noteCount === 0) {
    if (mode === 'auto') {
      const report = await insertWeeklyReportLog(env.DB, {
        mode: dbMode,
        startDate: digest.summary.startDate,
        endDate: digest.summary.endDate,
        scope: digest.summary.scope,
        subject: digest.subject,
        noteCount: 0,
        charCount: 0,
        recipients: [],
        status: 'skipped',
        errorMessage: isDaily ? '本日无新增笔记，已自动跳过发信' : '本周期无新增笔记，已自动跳过发信',
      });
      return { ok: true, skipped: true, reason: 'empty', digest, results: [], report };
    }
    throw new Error('该日期范围内暂未找到可汇总的笔记');
  }

  const { valid: validRecipients, invalid } = normalizeEmailList(recipients);
  if (invalid.length && mode === 'manual') {
    throw new Error(`以下收件人邮箱格式无效：${invalid.join('、')}`);
  }
  if (!validRecipients.length) {
    if (mode === 'auto') {
      const report = await insertWeeklyReportLog(env.DB, {
        mode: dbMode,
        startDate: digest.summary.startDate,
        endDate: digest.summary.endDate,
        scope: digest.summary.scope,
        subject: digest.subject,
        noteCount: digest.summary.noteCount,
        charCount: digest.summary.charCount,
        recipients: [],
        status: 'skipped',
        errorMessage: '未配置任何收件邮箱，已跳过自动发信',
      });
      return { ok: true, skipped: true, reason: 'no_recipients', digest, results: [], report };
    }
    throw new Error('请至少选择或填写一个有效的收件邮箱');
  }

  if (!isEmailConfigured(env)) {
    throw new Error('服务端尚未配置 RESEND_API_KEY，无法发信');
  }

  const results = [];
  for (let i = 0; i < validRecipients.length; i++) {
    if (i > 0) await sleepMs(180);
    const to = validRecipients[i];
    const sent = await sendEmailViaResend(env, {
      to,
      subject: digest.subject,
      text: digest.text,
      html: digest.html,
    });
    results.push({
      to,
      ok: Boolean(sent.ok),
      id: sent.id || '',
      error: sent.error || '',
    });
  }

  const okCount = results.filter((r) => r.ok).length;
  const status =
    okCount === results.length ? 'sent' : okCount > 0 ? 'partial' : 'failed';
  const failedSummary = results
    .filter((r) => !r.ok)
    .map((r) => `${r.to}: ${r.error || '失败'}`)
    .join('; ');

  const report = await insertWeeklyReportLog(env.DB, {
    mode: dbMode,
    startDate: digest.summary.startDate,
    endDate: digest.summary.endDate,
    scope: digest.summary.scope,
    subject: digest.subject,
    noteCount: digest.summary.noteCount,
    charCount: digest.summary.charCount,
    recipients: validRecipients,
    status,
    errorMessage: failedSummary || null,
  });

  return {
    ok: okCount === results.length,
    skipped: false,
    digest,
    results,
    report,
  };
}

export const buildDigest = buildWeeklyDigest;
export const dispatchDigest = dispatchWeeklyDigest;

export async function runScheduledWeeklyDigest(env, { scheduledTime = Date.now() } = {}) {
  if (!env?.DB) return { ok: false, reason: 'missing_db' };

  // Warm runtime site settings first so timezone & branding reflect latest admin edits
  await getRuntimeSiteSettings(env);

  const { config, users } = await getDigestConfig(env.DB, 'weekly');
  if (!config.enabled) {
    return { ok: true, skipped: true, reason: 'disabled' };
  }

  const win = computeScheduledWindow(scheduledTime, {
    weekday: config.scheduleWeekday,
    hour: config.scheduleHour,
  });
  if (!win.shouldRun) {
    return { ok: true, skipped: true, reason: win.reason, window: win };
  }

  // Idempotency guard: never auto-send the same scheduled period twice
  const existing = await env.DB.prepare(
    `SELECT id FROM weekly_reports
     WHERE mode = 'auto'
       AND start_date = ?1
       AND end_date = ?2
       AND status IN ('sent', 'partial', 'skipped')
     LIMIT 1`
  )
    .bind(win.startDate, win.endDate)
    .first();

  if (existing?.id) {
    return { ok: true, skipped: true, reason: 'already_processed', window: win };
  }

  const recipients = resolveConfigRecipients(config, users);
  return dispatchWeeklyDigest(env, {
    type: 'weekly',
    startDate: win.startDate,
    endDate: win.endDate,
    scope: config.scope,
    recipients,
    mode: 'auto',
  });
}

export async function runScheduledDailyDigest(env, { scheduledTime = Date.now() } = {}) {
  if (!env?.DB) return { ok: false, reason: 'missing_db' };

  // Warm runtime site settings first so timezone & branding reflect latest admin edits
  await getRuntimeSiteSettings(env);

  const { config, users } = await getDigestConfig(env.DB, 'daily');
  if (!config.enabled) {
    return { ok: true, skipped: true, reason: 'disabled' };
  }

  const win = computeDailyScheduledWindow(scheduledTime, {
    hour: config.scheduleHour,
  });
  if (!win.shouldRun) {
    return { ok: true, skipped: true, reason: win.reason, window: win };
  }

  // Idempotency guard: never auto-send the same scheduled daily report twice
  const existing = await env.DB.prepare(
    `SELECT id FROM weekly_reports
     WHERE mode = 'daily_auto'
       AND start_date = ?1
       AND end_date = ?2
       AND status IN ('sent', 'partial', 'skipped')
     LIMIT 1`
  )
    .bind(win.startDate, win.endDate)
    .first();

  if (existing?.id) {
    return { ok: true, skipped: true, reason: 'already_processed', window: win };
  }

  const recipients = resolveConfigRecipients(config, users);
  return dispatchWeeklyDigest(env, {
    type: 'daily',
    startDate: win.startDate,
    endDate: win.endDate,
    scope: config.scope,
    recipients,
    mode: 'auto',
  });
}

export async function runScheduledDigests(env, { scheduledTime = Date.now() } = {}) {
  let weekly = null;
  let daily = null;
  let weeklyError = null;
  let dailyError = null;

  try {
    weekly = await runScheduledWeeklyDigest(env, { scheduledTime });
  } catch (err) {
    weeklyError = err;
  }

  try {
    daily = await runScheduledDailyDigest(env, { scheduledTime });
  } catch (err) {
    dailyError = err;
  }

  return {
    ok: !weeklyError && !dailyError,
    weekly,
    daily,
    weeklyError,
    dailyError,
  };
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb } from './support/d1.mjs';
import worker from '../worker.js';
import { setUserEmail, signSessionToken } from '../functions/_lib/auth.js';
import { parseDateKey } from '../functions/_lib/queries.js';
import { invalidateSiteSettingsCache } from '../functions/_lib/site-settings.js';
import {
  buildWeeklyDigest,
  computeDailyScheduledWindow,
  computeNextDailyScheduledPreview,
  getDigestConfig,
  listWeeklyReportHistory,
  resolveConfigRecipients,
  runScheduledDailyDigest,
  runScheduledDigests,
  saveDigestConfig,
} from '../functions/_lib/digest.js';

const SESSION_SECRET = 'digest-test-secret';
const adminUser = {
  id: 'u_admin',
  username: 'admin',
  displayName: '掌柜',
  color: 'orange',
  role: 'admin',
};
const writerUser = {
  id: 'u_writer',
  username: 'writer',
  displayName: '书生',
  color: 'blue',
  role: 'author',
};

async function createFixture(t) {
  invalidateSiteSettingsCache();
  const { db, sqlite } = await createTestDb();
  t.after(() => sqlite.close());

  sqlite.prepare(
    'INSERT INTO users (id, username, display_name, color, role, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(adminUser.id, adminUser.username, adminUser.displayName, adminUser.color, adminUser.role, 1);
  sqlite.prepare(
    'INSERT INTO users (id, username, display_name, color, role, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(writerUser.id, writerUser.username, writerUser.displayName, writerUser.color, writerUser.role, 2);
  sqlite.prepare('INSERT INTO tags (name, is_public, created_at) VALUES (?, ?, ?)').run('随记', 1, 1);
  sqlite.prepare('INSERT INTO tags (name, is_public, created_at) VALUES (?, ?, ?)').run('私语', 0, 2);

  await setUserEmail(db, adminUser.id, 'admin@example.test');
  await setUserEmail(db, writerUser.id, 'writer@example.test');

  const env = {
    DB: db,
    SESSION_SECRET,
    RESEND_API_KEY: 're_test_key',
  };

  function addNote(date, content, { authorId = adminUser.id, isPublic = true } = {}) {
    const ms = parseDateKey(date).startMs + 60_000;
    const { lastInsertRowid } = sqlite
      .prepare(
        'INSERT INTO notes (author_id, content, created_at, updated_at) VALUES (?, ?, ?, ?)'
      )
      .run(authorId, content, ms, ms);
    sqlite.prepare('INSERT INTO note_tags (note_id, tag_id) VALUES (?, ?)').run(lastInsertRowid, isPublic ? 1 : 2);
    return Number(lastInsertRowid);
  }

  async function api(path, { method = 'GET', body, user = adminUser } = {}) {
    const token = await signSessionToken(user, SESSION_SECRET);
    const req = new Request(new URL(path, 'https://example.test'), {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    return worker.fetch(req, env, {});
  }

  return { db, sqlite, env, addNote, api };
}

test('daily schedule window and next preview follow configured Beijing hour and previous calendar day', () => {
  // 2026-12-27 08:30 Beijing (UTC 00:30)
  const beforeSlot = Date.UTC(2026, 11, 27, 0, 30);
  const wBefore = computeDailyScheduledWindow(beforeSlot, { hour: 9 });
  assert.equal(wBefore.shouldRun, false);
  assert.equal(wBefore.reason, 'not_scheduled_slot');

  const nextBefore = computeNextDailyScheduledPreview(beforeSlot, { hour: 9 });
  assert.equal(nextBefore.sendDate, '2026-12-27');
  assert.equal(nextBefore.sendTime, '09:00');
  assert.equal(nextBefore.startDate, '2026-12-26');
  assert.equal(nextBefore.endDate, '2026-12-26');

  // 2026-12-27 09:00 Beijing (UTC 01:00)
  const exactSlot = Date.UTC(2026, 11, 27, 1, 0);
  const wExact = computeDailyScheduledWindow(exactSlot, { hour: 9 });
  assert.equal(wExact.shouldRun, true);
  assert.equal(wExact.sendDate, '2026-12-27');
  assert.equal(wExact.startDate, '2026-12-26');
  assert.equal(wExact.endDate, '2026-12-26');
  assert.equal(wExact.dayCount, 1);

  const nextAfter = computeNextDailyScheduledPreview(exactSlot, { hour: 9 });
  assert.equal(nextAfter.sendDate, '2026-12-28');
  assert.equal(nextAfter.startDate, '2026-12-27');
  assert.equal(nextAfter.endDate, '2026-12-27');
});

test('daily digest config defaults to disabled and maintains independent subscriber emails from weekly config', async (t) => {
  const { db } = await createFixture(t);

  const initialWeekly = await getDigestConfig(db, 'weekly');
  const initialDaily = await getDigestConfig(db, 'daily');
  assert.equal(initialWeekly.config.enabled, true);
  assert.equal(initialDaily.config.enabled, false);
  assert.equal(initialDaily.config.scheduleHour, 9);

  await saveDigestConfig(
    db,
    {
      enabled: true,
      scope: 'public',
      scheduleHour: 8,
      recipientUserIds: [writerUser.id],
      extraRecipients: 'daily-sub@example.test, second@example.test',
    },
    'daily'
  );

  await saveDigestConfig(
    db,
    {
      enabled: true,
      recipientUserIds: [adminUser.id],
      extraRecipients: 'weekly-only@example.test',
    },
    'weekly'
  );

  const savedDaily = await getDigestConfig(db, 'daily');
  const savedWeekly = await getDigestConfig(db, 'weekly');

  assert.equal(savedDaily.config.enabled, true);
  assert.equal(savedDaily.config.scope, 'public');
  assert.equal(savedDaily.config.scheduleHour, 8);
  assert.deepEqual(resolveConfigRecipients(savedDaily.config, savedDaily.users), [
    'writer@example.test',
    'daily-sub@example.test',
    'second@example.test',
  ]);
  assert.deepEqual(resolveConfigRecipients(savedWeekly.config, savedWeekly.users), [
    'admin@example.test',
    'weekly-only@example.test',
  ]);

  await assert.rejects(
    () => saveDigestConfig(db, { extraRecipients: 'not-an-email' }, 'daily'),
    /邮箱格式无效/
  );
});

test('buildWeeklyDigest with type=daily renders daily masthead, subject, summary, and omits multi-day chart', async (t) => {
  const { db, addNote } = await createFixture(t);
  addNote('2026-12-26', '今日落笔一段，记下窗外小雨。', { authorId: adminUser.id, isPublic: true });
  addNote('2026-12-26', '这是一条仅登录可见的私密记录。', { authorId: writerUser.id, isPublic: false });

  const dailyAll = await buildWeeklyDigest(db, {
    type: 'daily',
    startDate: '2026-12-26',
    endDate: '2026-12-26',
    scope: 'all',
    origin: 'https://example.test',
    siteName: '念',
    brandHost: 'example.test',
  });

  assert.equal(dailyAll.summary.type, 'daily');
  assert.equal(dailyAll.summary.noteCount, 2);
  assert.match(dailyAll.subject, /^2026\.12\.26，有2条，共\d+字笔记在「念」等着你$/);
  assert.match(dailyAll.html, />日报<\/span>/);
  assert.doesNotMatch(dailyAll.html, /每日笔迹节奏（字数）/);
  assert.match(dailyAll.text, /【本日笔记】/);
  assert.doesNotMatch(dailyAll.text, /写了1天/);
  assert.match(dailyAll.authors[0].summaryLine, /写下了1条笔记/);

  const dailyPublic = await buildWeeklyDigest(db, {
    type: 'daily',
    startDate: '2026-12-26',
    endDate: '2026-12-26',
    scope: 'public',
    origin: 'https://example.test',
    siteName: '念',
  });
  assert.equal(dailyPublic.summary.noteCount, 1);
  assert.doesNotMatch(dailyPublic.text, /仅登录可见/);
});

test('scheduled daily and weekly digests run independently on the same slot without colliding and stay idempotent', async (t) => {
  const { db, env, addNote } = await createFixture(t);
  // Wednesday 2026-12-30 10:00 Beijing = UTC 02:00
  const wed10am = Date.UTC(2026, 11, 30, 2, 0);
  addNote('2026-12-29', '周二的思考笔记，既在昨日日报也在本周周报。');

  await saveDigestConfig(
    db,
    {
      enabled: true,
      scheduleWeekday: 3,
      scheduleHour: 10,
      recipientUserIds: [],
      extraRecipients: ['weekly-sub@example.test'],
    },
    'weekly'
  );
  await saveDigestConfig(
    db,
    {
      enabled: true,
      scheduleHour: 10,
      recipientUserIds: [],
      extraRecipients: ['daily-sub@example.test'],
    },
    'daily'
  );

  const sentMails = [];
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    sentMails.push(JSON.parse(options.body));
    return Response.json({ id: `msg_${sentMails.length}` });
  });

  const firstRun = await runScheduledDigests(env, { scheduledTime: wed10am });
  assert.equal(firstRun.ok, true);
  assert.equal(firstRun.weekly.skipped, false);
  assert.equal(firstRun.daily.skipped, false);
  assert.equal(sentMails.length, 2);
  assert.deepEqual(sentMails[0].to, ['weekly-sub@example.test']);
  assert.match(sentMails[0].html, />周报<\/span>/);
  assert.deepEqual(sentMails[1].to, ['daily-sub@example.test']);
  assert.match(sentMails[1].html, />日报<\/span>/);

  // Re-running on the same slot must be idempotent for both weekly and daily
  const secondRun = await runScheduledDigests(env, { scheduledTime: wed10am });
  assert.equal(secondRun.weekly.skipped, true);
  assert.equal(secondRun.weekly.reason, 'already_processed');
  assert.equal(secondRun.daily.skipped, true);
  assert.equal(secondRun.daily.reason, 'already_processed');
  assert.equal(sentMails.length, 2);

  const history = await listWeeklyReportHistory(db, 10);
  assert.equal(history.length, 2);
  assert.deepEqual(
    history.map((h) => [h.type, h.mode, h.startDate, h.endDate]).sort(),
    [
      ['daily', 'auto', '2026-12-29', '2026-12-29'],
      ['weekly', 'auto', '2026-12-23', '2026-12-29'],
    ]
  );
});

test('scheduled daily digest skips gracefully when disabled or when previous day has no notes', async (t) => {
  const { db, env } = await createFixture(t);
  const slot = Date.UTC(2026, 11, 27, 1, 0); // 2026-12-27 09:00 Beijing

  // Default disabled
  const disabledRes = await runScheduledDailyDigest(env, { scheduledTime: slot });
  assert.equal(disabledRes.skipped, true);
  assert.equal(disabledRes.reason, 'disabled');

  // Enable daily with no notes on 2026-12-26
  await saveDigestConfig(
    db,
    { enabled: true, scheduleHour: 9, extraRecipients: ['daily@example.test'] },
    'daily'
  );
  const emptyRes = await runScheduledDailyDigest(env, { scheduledTime: slot });
  assert.equal(emptyRes.ok, true);
  assert.equal(emptyRes.skipped, true);
  assert.equal(emptyRes.reason, 'empty');
  assert.equal(emptyRes.report.type, 'daily');
  assert.equal(emptyRes.report.status, 'skipped');
});

test('admin digest HTTP APIs configure daily subscribers, preview daily digest, and send to daily subscribers', async (t) => {
  const { addNote, api } = await createFixture(t);
  addNote('2026-12-26', '写给昨日日报的一条笔记。');

  // 1. GET config returns both weekly and daily sections
  const getRes1 = await api('/nian/api/admin/digest/config');
  assert.equal(getRes1.status, 200);
  const data1 = await getRes1.json();
  assert.equal(data1.config.enabled, true);
  assert.equal(data1.dailyConfig.enabled, false);
  assert.ok(data1.dailyNextScheduled.sendDate);

  // 2. PUT daily config with custom subscriber emails
  const putRes = await api('/nian/api/admin/digest/config', {
    method: 'PUT',
    body: {
      type: 'daily',
      enabled: true,
      scope: 'all',
      scheduleHour: 21,
      recipientUserIds: [adminUser.id],
      extraRecipients: 'guest@example.test',
    },
  });
  assert.equal(putRes.status, 200);
  const putData = await putRes.json();
  assert.equal(putData.type, 'daily');
  assert.equal(putData.dailyConfig.enabled, true);
  assert.equal(putData.dailyConfig.scheduleHour, 21);
  assert.deepEqual(putData.dailyResolvedRecipients, ['admin@example.test', 'guest@example.test']);

  // 3. POST preview with type=daily
  const prevRes = await api('/nian/api/admin/digest/preview', {
    method: 'POST',
    body: {
      type: 'daily',
      startDate: '2026-12-26',
      endDate: '2026-12-26',
      scope: 'all',
    },
  });
  assert.equal(prevRes.status, 200);
  const prevData = await prevRes.json();
  assert.equal(prevData.type, 'daily');
  assert.equal(prevData.summary.type, 'daily');
  assert.match(prevData.html, />日报<\/span>/);

  // 4. POST send with type=daily and omitted recipients uses daily default subscribers
  const sentTo = [];
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    const payload = JSON.parse(options.body);
    sentTo.push(...payload.to);
    return Response.json({ id: 'ok' });
  });

  const sendRes = await api('/nian/api/admin/digest/send', {
    method: 'POST',
    body: {
      type: 'daily',
      startDate: '2026-12-26',
      endDate: '2026-12-26',
      scope: 'all',
    },
  });
  assert.equal(sendRes.status, 200);
  const sendData = await sendRes.json();
  assert.equal(sendData.ok, true);
  assert.equal(sendData.type, 'daily');
  assert.deepEqual(sentTo, ['admin@example.test', 'guest@example.test']);
  assert.equal(sendData.history[0].type, 'daily');
  assert.equal(sendData.history[0].mode, 'manual');

  // 5. Non-admin author is forbidden
  const forbidden = await api('/nian/api/admin/digest/config', { user: writerUser });
  assert.equal(forbidden.status, 403);
});

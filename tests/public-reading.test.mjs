import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb } from './support/d1.mjs';
import worker from '../worker.js';
import { parseDateKey, queryDateDetail, queryDatePreviews, queryStarredNotes } from '../functions/_lib/queries.js';
import { invalidateSiteSettingsCache } from '../functions/_lib/site-settings.js';
import { runScheduledWeeklyDigest } from '../functions/_lib/digest.js';

async function fixture() {
  invalidateSiteSettingsCache();
  const { db, sqlite } = await createTestDb();
  sqlite.exec(`INSERT INTO users(id, username, display_name, created_at) VALUES ('a', 'a', 'A', 0);
    INSERT INTO tags(name, created_at) VALUES ('demo', 0)`);
  const env = { DB: db };
  function add(date, tagged = true) {
    const ms = parseDateKey(date).startMs + 100;
    const { lastInsertRowid } = sqlite.prepare(
      "INSERT INTO notes(author_id, is_starred, content, created_at, updated_at) VALUES ('a', 1, ?, ?, ?)"
    ).run(date, ms, ms);
    if (tagged) sqlite.prepare('INSERT INTO note_tags VALUES(?, 1)').run(lastInsertRowid);
  }
  return { env, sqlite, add };
}

test('public collections exclude notes without an explicitly public tag', async () => {
  const { env, add } = await fixture();
  add('2026-12-01');
  add('2026-12-02', false);
  const data = await queryStarredNotes(env.DB, 'asc', { publicOnly: true });
  assert.deepEqual(data.notes.map(n => n.content), ['2026-12-01']);
});

test('date footer carries only adjacent and sixteen recent date/count pairs', async () => {
  const { env, add } = await fixture();
  for (let day = 1; day <= 28; day++) add('2026-12-' + String(day).padStart(2, '0'));
  const date = '2026-12-04';
  const data = await queryDateDetail(env.DB, parseDateKey(date), 'asc', { publicOnly: true, includeFooter: true });
  assert.equal(data.footer?.previous, '2026-12-03');
  assert.equal(data.footer.next, '2026-12-05');
  assert.equal(data.footer.recent.length, 16);
  assert.deepEqual(data.footer.recent[0], { date: '2026-12-28', count: 1 });
  assert.equal(data.allDates, undefined);
});

test('footer previews select the latest visible note per requested day and bound the response', async () => {
  const { env, sqlite, add } = await fixture();
  const first = '2026-12-01';
  const second = '2026-12-02';
  add(first);
  add(first);
  sqlite.prepare('UPDATE notes SET content = ? WHERE id = 2').run('**' + '文'.repeat(80) + '**');
  add(first, false);
  add(second, false);
  sqlite.exec("INSERT INTO users(id, username, display_name, created_at) VALUES ('b','b','B',0)");
  add(first);
  sqlite.exec("UPDATE notes SET author_id = 'b', content = 'newest' WHERE id = 5");
  const request = (keys) => worker.fetch(new Request('https://example.test/nian/api/dates?previewDates=' + keys), env, {});
  const res = await request([second, first, first]);
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).previews, { [first]: 'newest' });
  const scoped = await queryDatePreviews(env.DB, [parseDateKey(first)], { authorId: 'a', publicOnly: true });
  assert.deepEqual(scoped, { [first]: '文'.repeat(48) + '…' });
  assert.equal((await request('2026-02-31')).status, 400);
  assert.equal((await request('')).status, 400);
  assert.equal((await request(Array(17).fill(first))).status, 400);
});

test('anonymous edge cache follows authoritative revisions, including privacy changes', async (t) => {
  const { env, sqlite, add } = await fixture();
  add('2026-12-01');
  const store = new Map();
  const originalCache = globalThis.caches;
  globalThis.caches = { default: {
    match: async (key) => store.get(key.url)?.clone(),
    put: async (key, res) => { store.set(key.url, res); },
  }};
  t.after(() => { if (originalCache) globalThis.caches = originalCache; else delete globalThis.caches; });
  const request = () => worker.fetch(new Request('https://example.test/nian/api/tags'), env, { waitUntil() {} });
  assert.equal((await request()).headers.get('X-Nian-Cache'), 'MISS');
  assert.equal((await request()).headers.get('X-Nian-Cache'), 'HIT');
  sqlite.exec('UPDATE tags SET is_public = 0');
  assert.equal((await (await request()).json()).tags.length, 0);
  sqlite.prepare('INSERT INTO app_config(key,value) VALUES(?,?)').run('site_settings', JSON.stringify({privacy:{siteVisibility:'private_site'}}));
  assert.equal((await request()).status, 401);
});

test('a configuration read failure cannot produce a public page', async () => {
  invalidateSiteSettingsCache();
  const broken = { DB: { prepare() { throw Error('offline'); }, async batch() { throw Error('offline'); } } };
  const res = await worker.fetch(new Request('https://example.test/nian/api/tags'), broken, {});
  assert.equal(res.status, 503);
  assert.equal(res.headers.get('Cache-Control'), 'no-store');
});

test('scheduled digest uses the site name, origin and brand from the live configuration', async (t) => {
  const { env, sqlite, add } = await fixture();
  add('2026-12-04');
  const config = sqlite.prepare('INSERT INTO app_config(key, value) VALUES(?, ?)');
  config.run('site_settings', JSON.stringify({
    site: { name: 'Live Garden', origin: 'https://live.example.test' },
    digest: { brandHost: 'Live Station' },
  }));
  config.run('weekly_digest_config', JSON.stringify({ extraRecipients: ['reader@example.test'] }));
  let mail;
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    mail = JSON.parse(options.body);
    return Response.json({ id: 'test' });
  });
  const result = await runScheduledWeeklyDigest({ ...env, RESEND_API_KEY: 'local-test' }, {
    scheduledTime: Date.UTC(2026, 11, 9, 2),
  });
  assert.equal(result.ok, true);
  assert.match(mail.subject, /Live Garden/);
  assert.match(mail.html, /Live Station/);
  assert.ok(mail.text.includes('https://live.example.test/nian'));
});

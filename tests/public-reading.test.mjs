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

test('share URL params, canonical topic links, featured card, and ?note share meta respect publicity', async () => {
  const { applyFeaturedNoteMeta } = await import('../functions/_lib/share-meta.js');
  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  try {
    globalThis.window = {
      location: { origin: 'https://example.test', pathname: '/nian/authors/u1', search: '' },
      addEventListener: () => {},
    };
    globalThis.document = { getElementById: () => null };
    const shared = await import('../assets/garden/reading-shared.js');

    // Default asc page (topic/date detail): omits default asc, encodes desc=1
    assert.equal(shared.buildPageQueryString({ defaultOrder: 'asc', order: 'asc' }), '');
    assert.equal(shared.buildPageQueryString({ defaultOrder: 'asc', order: 'desc', fulltext: true, starred: true }), '?desc=1&fulltext&starred=1');
    // Default desc page (author/stars/dates index): omits default desc, encodes asc=1
    assert.equal(shared.buildPageQueryString({ defaultOrder: 'desc', order: 'desc' }), '');
    assert.equal(shared.buildPageQueryString({ defaultOrder: 'desc', order: 'asc', tag: '复盘' }), '?asc=1&tag=%E5%A4%8D%E7%9B%98');

    // Parsing supports both bare flags and =1
    const parsedAscDefault = shared.readPageQueryParams({ defaultOrder: 'asc' }, '?desc=1&fulltext=1&starred&note=42');
    assert.deepEqual(parsedAscDefault, { fulltext: true, order: 'desc', starred: true, tag: '', view: '', noteId: 42 });
    const parsedDescDefault = shared.readPageQueryParams({ defaultOrder: 'desc' }, '?asc=1&tag=%E5%A4%8D%E7%9B%98&view=list');
    assert.deepEqual(parsedDescDefault, { fulltext: false, order: 'asc', starred: false, tag: '复盘', view: 'list', noteId: null });

    // Canonical single-note URL always points to its topic page with ?note=<id>
    const fromAuthor = shared.buildCanonicalNoteShareUrl(
      { id: 99, tags: ['复盘'] },
      { fallbackPath: '/nian/authors/u1', origin: 'https://example.test' }
    );
    assert.equal(fromAuthor.url, 'https://example.test/nian/%E5%A4%8D%E7%9B%98?note=99');
    assert.equal(fromAuthor.isRedirectedToTopic, true);

    const fromSameTopic = shared.buildCanonicalNoteShareUrl(
      { id: 99, tags: ['复盘'] },
      { fallbackPath: '/nian/%E5%A4%8D%E7%9B%98', origin: 'https://example.test' }
    );
    assert.equal(fromSameTopic.url, 'https://example.test/nian/%E5%A4%8D%E7%9B%98?note=99');
    assert.equal(fromSameTopic.isRedirectedToTopic, false);

    // Private notes / private tags cannot be shared
    assert.equal(shared.canShareNote({ id: 1, isPublic: true }), true);
    assert.equal(shared.canShareNote({ id: 1, isPublic: false }), false);
    assert.equal(shared.canShareNote({ id: 1, isPublic: true }, { tagIsPublic: false }), false);

    // Featured card uses distinct attribute (never duplicates #note-id or fold data-note-id)
    const cardHtml = shared.renderFeaturedNoteCardHtml({
      note: { id: 99, content: '第一段\n\n第二段' },
      hasInList: true,
    });
    assert.match(cardHtml, /data-featured-note-card="99"/);
    assert.match(cardHtml, /data-featured-note-id="99"/);
    assert.doesNotMatch(cardHtml, /id="note-99"/);
    assert.doesNotMatch(cardHtml, /data-note-id="99"/);
    assert.match(cardHtml, /当前查看/);
    assert.match(cardHtml, /定位到原文/);
  } finally {
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
    if (prevDocument === undefined) delete globalThis.document;
    else globalThis.document = prevDocument;
  }

  // Server-side ?note=<id> share metadata rewrites public note and suppresses private note
  const publicMeta = applyFeaturedNoteMeta({
    request: new Request('https://example.test/nian/%E5%A4%8D%E7%9B%98?note=7'),
    notes: [{ id: 7, isPublic: true, content: '这是一条**重要**的公开思考', author: { name: '小狗' } }],
    baseTitle: '复盘 · 念',
    baseDescription: '默认描述',
    baseUrl: 'https://example.test/nian/%E5%A4%8D%E7%9B%98',
  });
  assert.match(publicMeta.title, /这是一条重要的公开思考/);
  assert.match(publicMeta.description, /小狗：这是一条重要的公开思考/);
  assert.equal(publicMeta.url, 'https://example.test/nian/%E5%A4%8D%E7%9B%98?note=7');
  assert.equal(publicMeta.canonicalUrl, 'https://example.test/nian/%E5%A4%8D%E7%9B%98');

  const privateMeta = applyFeaturedNoteMeta({
    request: new Request('https://example.test/nian/%E7%A7%81%E5%AF%86?note=8'),
    notes: [{ id: 8, isPublic: false, content: '不可泄露的私密日记', author: { name: '小狗' } }],
    baseTitle: '私密 · 念',
    baseDescription: '默认描述',
    baseUrl: 'https://example.test/nian/%E7%A7%81%E5%AF%86',
  });
  assert.equal(privateMeta.title, '私密 · 念');
  assert.equal(privateMeta.description, '默认描述');
  assert.equal(privateMeta.url, 'https://example.test/nian/%E7%A7%81%E5%AF%86');
});

test('mobile horizontal swipe switches adjacent browse tabs and respects boundaries and vertical scroll', async () => {
  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  try {
    globalThis.window = {
      location: { origin: 'https://example.test', pathname: '/nian', search: '' },
      addEventListener: () => {},
    };
    globalThis.document = { getElementById: () => null };
    const { resolveSwipeTabTarget, computeSwipeIndicatorGeometry } = await import('../assets/garden/reading-shared.js');

    // Sliding underline indicator geometry: stretches toward target and lands cleanly at progress = 1
    const fromTab = { left: 0, width: 28 };
    const toTab = { left: 48, width: 32 };
    assert.deepEqual(computeSwipeIndicatorGeometry({ from: fromTab, to: toTab, progress: 0 }), { left: 0, width: 28 });
    const midRight = computeSwipeIndicatorGeometry({ from: fromTab, to: toTab, progress: 0.5 });
    assert.ok(midRight.left > 0 && midRight.left < 48);
    assert.ok(midRight.width > 32); // elastic stretch bridging toward destination tab
    assert.deepEqual(computeSwipeIndicatorGeometry({ from: fromTab, to: toTab, progress: 1 }), { left: 48, width: 32 });

    // Reverse direction (e.g. 私藏 on far right sliding back to 星标)
    const favTab = { left: 260, width: 46 };
    const starTab = { left: 150, width: 48 };
    assert.deepEqual(computeSwipeIndicatorGeometry({ from: favTab, to: starTab, progress: 0 }), { left: 260, width: 46 });
    const midLeft = computeSwipeIndicatorGeometry({ from: favTab, to: starTab, progress: 0.5 });
    assert.ok(midLeft.left > 150 && midLeft.left < 260);
    assert.ok(midLeft.width > 48);
    assert.deepEqual(computeSwipeIndicatorGeometry({ from: favTab, to: starTab, progress: 1 }), { left: 150, width: 48 });

    const tabs = [
      { href: '/nian', label: '主题' },
      { href: '/nian/dates', label: '日期' },
      { href: '/nian/authors', label: '作者' },
      { href: '/nian/stars', label: '星标' },
      { href: '/nian/bookmarks', label: '私藏' },
    ];

    // Swipe left on 主题 (index 0) -> 日期 (index 1)
    const next = resolveSwipeTabTarget({ tabs, activeIndex: 0, dx: -90, dy: 12, durationMs: 260, viewportWidth: 390 });
    assert.equal(next?.target?.href, '/nian/dates');
    assert.equal(next?.enterDir, 'from-right');

    // Swipe right on 主题 (index 0) -> boundary, no navigation
    assert.equal(
      resolveSwipeTabTarget({ tabs, activeIndex: 0, dx: 95, dy: 8, durationMs: 240, viewportWidth: 390 }),
      null
    );

    // Swipe left on 私藏 (last index 4) -> boundary, no navigation
    assert.equal(
      resolveSwipeTabTarget({ tabs, activeIndex: 4, dx: -95, dy: 6, durationMs: 240, viewportWidth: 390 }),
      null
    );

    // Quick flick right on 星标 (index 3) -> 作者 (index 2)
    const prev = resolveSwipeTabTarget({ tabs, activeIndex: 3, dx: 52, dy: 10, durationMs: 120, viewportWidth: 390 });
    assert.equal(prev?.target?.href, '/nian/authors');
    assert.equal(prev?.enterDir, 'from-left');

    // Mostly vertical scroll -> ignored
    assert.equal(
      resolveSwipeTabTarget({ tabs, activeIndex: 1, dx: -80, dy: 90, durationMs: 200, viewportWidth: 390 }),
      null
    );

    // Short slow drag below threshold -> ignored
    assert.equal(
      resolveSwipeTabTarget({ tabs, activeIndex: 1, dx: -48, dy: 4, durationMs: 420, viewportWidth: 390 }),
      null
    );
  } finally {
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
    if (prevDocument === undefined) delete globalThis.document;
    else globalThis.document = prevDocument;
  }
});

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import * as notes from '../functions/_lib/db.js';
import * as drafts from '../functions/api/draft.js';
import { createTestDb } from './support/d1.mjs';
import { signSessionToken } from '../functions/_lib/auth.js';
import { onRequestPut as moveTag } from '../functions/api/tags/[tag].js';
import { onRequestPut as editNote } from '../functions/api/notes/[id].js';

const sqliteTest = await import('node:sqlite').then(() => test, () => test.skip);

sqliteTest('paragraph edits splice at the chosen occurrence and preserve note relationships', async t => {
  const { sqlite, db: DB } = await createTestDb();
  t.after(() => sqlite.close());
  sqlite.exec(`INSERT INTO users(id,username,display_name,created_at) VALUES ('a','a','A',1),('b','b','B',1);
    INSERT INTO notes(id,author_id,content,created_at,updated_at,is_starred) VALUES(1,'a','old',1,7,1);
    INSERT INTO tags(id,name,is_public,created_at) VALUES(1,'personal',0,1);
    INSERT INTO note_tags VALUES(1,1);
    INSERT INTO notes(id,author_id,content,created_at,updated_at,reply_to_note_id) VALUES(2,'a','reply',1,1,1)`);
  sqlite.prepare('UPDATE notes SET content=? WHERE id=1').run('same\r\nsame\r\n**last**');
  const secret = 'local-fixture-only';
  const put = async (changes = {}, userId = 'a') => {
    const token = await signSessionToken({ id: userId, username: userId, role: 'author' }, secret);
    const paragraph = { index: 1, original: 'same', updatedAt: 7, text: 'new\n\n\nsecond', ...changes };
    return editNote({ params: { id: '1' }, env: { DB, SESSION_SECRET: secret },
      request: new Request('https://example.test/api/notes/1', { method: 'PUT',
        headers: { Authorization: 'Bearer ' + token }, body: JSON.stringify({ paragraph }) }) });
  };
  assert.equal((await put({}, 'b')).status, 403);
  assert.equal((await put({text:' \n '})).status, 400);
  assert.equal((await put({text:'x'.repeat(20000)})).status, 400);
  assert.equal((await put({index:2})).status, 409);
  const raced = await Promise.all([put(), put()]);
  assert.deepEqual(raced.map(r=>r.status).sort(), [200,409]);
  const { note } = await raced.find(r=>r.ok).json();
  assert.equal(note.content, 'same\n\nnew\n\nsecond\n\n**last**');
  assert.ok(note.updatedAt > 7);
  assert.equal((await put()).status, 409);
  assert.equal(sqlite.prepare('SELECT content FROM notes WHERE id=1').get().content, note.content);
  assert.equal(sqlite.prepare('SELECT tag_id FROM note_tags WHERE note_id=1').get().tag_id, 1);
  assert.equal(sqlite.prepare('SELECT is_starred FROM notes WHERE id=1').get().is_starred, 1);
  assert.equal(sqlite.prepare('SELECT reply_to_note_id FROM notes WHERE id=2').get().reply_to_note_id, 1);
});

test('an interrupted shell installation leaves the active offline notebook available', async () => {
  const listeners = new Map();
  let takeover = false;
  const self = { addEventListener: (k, fn) => listeners.set(k, fn), skipWaiting: () => { takeover = true; } };
  const caches = { open: async () => ({ put: async () => {} }) };
  class OriginRequest extends Request {
    constructor(path, opts) { super(new URL(path, 'https://test.invalid'), opts); }
  }
  let failShell = true;
  const fetch = async req => {
    if (req.url.endsWith('/nian/write/')) {
      if (failShell) throw Error('offline');
      return new Response('<link href="/nian/assets/garden/write.css"><script src="/nian/assets/garden/write.js"></script>',
        { headers: { 'content-type': 'text/html' } });
    }
    const mime = req.url.endsWith('.js') ? 'text/javascript' : req.url.endsWith('.css') ? 'text/css' : 'text/plain';
    return new Response('asset', { headers: { 'content-type': mime } });
  };
  vm.runInNewContext(await readFile(new URL('../sw.js', import.meta.url), 'utf8'),
    { self, caches, fetch, Request: OriginRequest, Headers, Response, URL });
  let installation;
  listeners.get('install')({ waitUntil: work => { installation = work; } });
  await assert.rejects(installation);
  assert.equal(takeover, false);
  failShell = false;
  listeners.get('install')({ waitUntil: work => { installation = work; } });
  await installation;
  assert.equal(takeover, true);
});

sqliteTest('note body and tag roll back together if assignment fails', async t => {
  const { sqlite, db } = await createTestDb();
  t.after(() => sqlite.close());
  sqlite.exec(`INSERT INTO users(id,username,display_name,created_at) VALUES ('a','a','A',1);
    INSERT INTO notes(id,author_id,content,created_at,updated_at) VALUES (1,'a','old',1,1);
    INSERT INTO tags(id,name,is_public,created_at) VALUES (1,'hidden',0,1);
    INSERT INTO note_tags VALUES(1,1);
    CREATE TRIGGER simulate_failure BEFORE INSERT ON note_tags BEGIN SELECT RAISE(ABORT,'interrupted'); END;`);
  assert.equal(typeof notes.saveNoteWithTag, 'function');
  const args = { noteId: 1, authorId: 'a', creatorId: 'a', content: 'new', tag: 'new tag', now: 10, defaultIsPublic: true };
  await assert.rejects(notes.saveNoteWithTag(db, args), /interrupted/);
  assert.equal(sqlite.prepare('select content from notes').get().content, 'old');
  assert.equal(sqlite.prepare('select tag_id from note_tags').get().tag_id, 1);
  sqlite.exec('DROP TRIGGER simulate_failure');
  await notes.saveNoteWithTag(db, args);
  assert.equal(sqlite.prepare('select is_public from tags').get().is_public, 0);
  const created = await notes.saveNoteWithTag(db, { ...args, noteId: null, tag: 'Fresh' });
  assert.equal(created.id, 2);
  assert.equal(sqlite.prepare('select count(*) as n from note_tags').get().n, 2);
});

sqliteTest('stale devices cannot replace, delete or resurrect a newer cloud draft', async t => {
  const { sqlite, db } = await createTestDb();
  t.after(() => sqlite.close());
  sqlite.exec("INSERT INTO users(id,username,display_name,created_at) VALUES ('a','a','A',1)");
  assert.equal(typeof drafts.storeDraftRevision, 'function');
  const payload = {step:'compose', rawText:'first', lines:[]};
  const first = await drafts.storeDraftRevision(db, 'a', payload, 0);
  const second = await drafts.storeDraftRevision(db, 'a', {...payload, rawText:'second'}, first);
  assert.ok(second > first);
  assert.equal(await drafts.storeDraftRevision(db, 'a', payload, first), null);
  assert.equal(await drafts.deleteDraftRevision(db, 'a', first), false);
  assert.equal(sqlite.prepare('select raw_text from drafts').get().raw_text, 'second');
  assert.equal(await drafts.deleteDraftRevision(db, 'a', second), true);
  assert.equal(await drafts.storeDraftRevision(db, 'a', payload, second), null);
  assert.ok(await drafts.storeDraftRevision(db, 'a', payload, 0) > second);
});

sqliteTest('installed clients can upgrade with a saved legacy draft without overwriting a different draft', async t => {
  const { sqlite, db: DB } = await createTestDb();
  t.after(() => sqlite.close());
  sqlite.exec("INSERT INTO users(id,username,display_name,role,created_at) VALUES ('a','a','A','admin',1)");
  const secret = 'local-fixture-only';
  const user = { id: 'a', username: 'a', displayName: 'A', role: 'admin' };
  const token = await signSessionToken(user, secret);
  const put = (body, author = 'a') => drafts.onRequestPut({
    env: { DB, SESSION_SECRET: secret },
    request: new Request('https://example.test/api/draft', { method: 'PUT',
      headers: { Authorization: 'Bearer ' + token, 'X-Draft-Author': author }, body: JSON.stringify(body) }),
  });
  const body = { step: 'compose', rawText: 'draft', lines: [] };
  const revision = (await (await put(body)).json()).updatedAt;
  assert.ok(revision);
  assert.equal((await (await put(body)).json()).updatedAt, revision);
  assert.equal((await put({ ...body, rawText: 'different' })).status, 409);
  assert.equal((await put({ ...body, expectedRevision: revision }, 'b')).status, 401);
  assert.equal(sqlite.prepare('SELECT raw_text FROM drafts').get().raw_text, 'draft');
});

sqliteTest('a newly split or merged topic inherits privacy and public destinations require a separate confirmation', async t => {
  const { sqlite, db: DB } = await createTestDb();
  t.after(() => sqlite.close());
  sqlite.exec(`INSERT INTO users(id,username,display_name,role,created_at) VALUES ('a','a','A','admin',1);
    INSERT INTO notes(id,author_id,content,created_at,updated_at) VALUES (1,'a','one',1,1),(2,'a','two',1,1);
    INSERT INTO tags(id,name,is_public,creator_id,created_at) VALUES(1,'Source',0,'a',1),(2,'Public',1,'a',1);
    INSERT INTO notes(id,author_id,content,created_at,updated_at) VALUES(3,'a','public',1,1);
    INSERT INTO note_tags VALUES(1,1),(2,1),(3,2)`);
  const secret = 'local-fixture-only';
  const token = await signSessionToken({ id: 'a', username: 'a', displayName: 'A', role: 'admin' }, secret);
  const move = (tag, body) => moveTag({
    env: { DB, SESSION_SECRET: secret }, params: { tag },
    request: new Request('https://example.test/api/tags', { method: 'PUT',
      headers: { Authorization: 'Bearer ' + token }, body: JSON.stringify(body) }),
  });
  const lookup = id => sqlite.prepare('SELECT t.name,t.is_public FROM tags t JOIN note_tags nt ON nt.tag_id=t.id WHERE nt.note_id=?').get(id);
  assert.equal((await move('Source', { action: 'split', targetTag: 'Part', noteIds: [1] })).status, 200);
  assert.equal(lookup(1).is_public, 0);
  assert.equal((await move('Source', { action: 'merge', targetTag: 'Rest' })).status, 200);
  assert.equal(lookup(2).is_public, 0);
  assert.equal((await move('Part', { action: 'split', targetTag: 'Public', noteIds: [1] })).status, 409);
  assert.equal(lookup(1).name, 'Part');
  assert.equal((await move('Part', { action: 'split', targetTag: 'Public', noteIds: [1], confirmPublicize: true })).status, 200);
  assert.equal(lookup(1).name, 'Public');
});

test('touch paragraph edit reveals a single icon on tap and clears on scroll, selection, or desktop click', async () => {
  const css = await readFile(new URL('../assets/garden/garden.css', import.meta.url), 'utf8');
  assert.doesNotMatch(css, /@media\s*\(hover:\s*none\),\s*\(pointer:\s*coarse\)\s*\{\s*\.paragraph-pen\s*\{[^}]*opacity:\s*1/s);
  assert.doesNotMatch(css, /\.editable-paragraph\s*\{[^}]*padding-inline-end:\s*32px/s);
  assert.match(css, /\.editable-paragraph\.is-pen-open\s*>\s*\.paragraph-pen/);

  const docListeners = new Map();
  const winListeners = new Map();
  let selectionText = '';
  let scrollY = 0;

  const makeClassList = (initial = []) => {
    const set = new Set(initial);
    return {
      add: (...names) => names.forEach((n) => set.add(n)),
      remove: (...names) => names.forEach((n) => set.delete(n)),
      contains: (n) => set.has(n),
    };
  };

  const makeStyle = () => {
    const props = new Map();
    return {
      setProperty: (k, v) => props.set(k, v),
      removeProperty: (k) => props.delete(k),
      getPropertyValue: (k) => props.get(k) || '',
    };
  };

  const makeParagraph = ({ top = 0, height = 80, hiddenPen = false } = {}) => {
    const pen = {
      hidden: hiddenPen,
      offsetHeight: 28,
      closest: (sel) => (sel.includes('.paragraph-pen') || sel.includes('button') ? pen : null),
    };
    const para = {
      classList: makeClassList(['editable-paragraph']),
      style: makeStyle(),
      isConnected: true,
      getBoundingClientRect: () => ({ top, height, bottom: top + height }),
      querySelector: (sel) => (sel === '.paragraph-pen' ? pen : null),
      closest: (sel) => (sel === '.editable-paragraph' ? para : null),
      pen,
    };
    return para;
  };

  const p1 = makeParagraph({ top: 100, height: 70 });
  const p2 = makeParagraph({ top: 200, height: 240 });
  const pHidden = makeParagraph({ top: 480, height: 80, hiddenPen: true });
  const paragraphs = [p1, p2, pHidden];
  const outside = { closest: () => null };
  const appEl = {
    contains: (node) => paragraphs.includes(node),
    querySelector: () => null,
    querySelectorAll: (sel) =>
      sel === '.editable-paragraph.is-pen-open'
        ? paragraphs.filter((p) => p.classList.contains('is-pen-open'))
        : [],
  };

  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  try {
    globalThis.window = {
      get scrollY() { return scrollY; },
      matchMedia: (q) => ({ matches: q.includes('hover: none') }),
      getSelection: () => ({ isCollapsed: !selectionText, toString: () => selectionText }),
      addEventListener: (type, fn) => {
        if (!winListeners.has(type)) winListeners.set(type, []);
        winListeners.get(type).push(fn);
      },
    };
    globalThis.document = {
      getElementById: () => null,
      addEventListener: (type, fn) => {
        if (!docListeners.has(type)) docListeners.set(type, []);
        docListeners.get(type).push(fn);
      },
    };

    const { createInlineEditController } = await import('../assets/garden/reading-shared.js');
    createInlineEditController({
      appEl,
      state: { user: { id: 'a', role: 'author' }, notes: [] },
      showToast: () => {},
      renderDetail: () => {},
    });

    const fireClick = (event) => {
      for (const fn of docListeners.get('click') || []) fn(event);
    };
    const fireScroll = () => {
      for (const fn of winListeners.get('scroll') || []) fn();
    };
    const fireSelectionChange = () => {
      for (const fn of docListeners.get('selectionchange') || []) fn();
    };

    // Desktop mouse click does not open touch state
    fireClick({ target: p1, pointerType: 'mouse', clientY: 120 });
    assert.equal(p1.classList.contains('is-pen-open'), false);

    // Touch tap opens first paragraph
    fireClick({ target: p1, pointerType: 'touch', clientY: 120 });
    assert.equal(p1.classList.contains('is-pen-open'), true);
    assert.equal(p1.style.getPropertyValue('--pen-top'), '');

    // Touch tap on second tall paragraph closes first and anchors near tap Y
    fireClick({ target: p2, pointerType: 'touch', clientY: 310 });
    assert.equal(p1.classList.contains('is-pen-open'), false);
    assert.equal(p2.classList.contains('is-pen-open'), true);
    assert.equal(p2.style.getPropertyValue('--pen-top'), '96px');

    // Re-tapping active paragraph toggles it closed
    fireClick({ target: p2, pointerType: 'touch', clientY: 310 });
    assert.equal(p2.classList.contains('is-pen-open'), false);

    // Folded/hidden paragraph pen cannot be opened
    fireClick({ target: pHidden, pointerType: 'touch', clientY: 500 });
    assert.equal(pHidden.classList.contains('is-pen-open'), false);

    // Active text selection suppresses tap reveal and closes an open pen
    fireClick({ target: p1, pointerType: 'touch', clientY: 120 });
    assert.equal(p1.classList.contains('is-pen-open'), true);
    selectionText = 'copied phrase';
    fireSelectionChange();
    assert.equal(p1.classList.contains('is-pen-open'), false);
    fireClick({ target: p1, pointerType: 'touch', clientY: 120 });
    assert.equal(p1.classList.contains('is-pen-open'), false);
    selectionText = '';

    // Scrolling past threshold closes open pen
    fireClick({ target: p1, pointerType: 'touch', clientY: 120 });
    assert.equal(p1.classList.contains('is-pen-open'), true);
    scrollY = 20;
    fireScroll();
    assert.equal(p1.classList.contains('is-pen-open'), true);
    scrollY = 60;
    fireScroll();
    assert.equal(p1.classList.contains('is-pen-open'), false);

    // Tapping outside closes open pen
    fireClick({ target: p1, pointerType: 'touch', clientY: 120 });
    assert.equal(p1.classList.contains('is-pen-open'), true);
    fireClick({ target: outside, pointerType: 'touch', clientY: 10 });
    assert.equal(p1.classList.contains('is-pen-open'), false);
  } finally {
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
    if (prevDocument === undefined) delete globalThis.document;
    else globalThis.document = prevDocument;
  }
});

test('write page shows editing note badge beside centered sync pen and switches compose CTA to 确认修改', async () => {
  const html = await readFile(new URL('../write/index.html', import.meta.url), 'utf8');
  const css = await readFile(new URL('../assets/garden/write.css', import.meta.url), 'utf8');
  const js = await readFile(new URL('../assets/garden/write.js', import.meta.url), 'utf8');

  assert.match(html, /class="draft-center-anchor"[\s\S]*id="draft-status-btn"[\s\S]*id="draft-note-badge"[\s\S]*id="draft-undo-btn"/);
  assert.match(css, /\.draft-center-anchor\s*\{[^}]*display:\s*inline-flex;[^}]*gap:\s*4px;/s);
  assert.match(css, /\.draft-note-badge\s*\{/);
  assert.match(js, /toTagBtn\.textContent\s*=\s*state\.activeBatchId\s*\?\s*'确认修改'\s*:\s*'去贴标签'/);
  assert.match(js, /toTagBtn\.textContent\s*=\s*isEditingBatch\s*\?\s*'确认修改'\s*:\s*'去贴标签'/);
  assert.match(js, /function formatEditingBatchNoteLabel\(\)/);
  assert.match(js, /if \(ids\.length === 1\) return `#\$\{ids\[0\]\}`;/);
});

test('auto-merge switches show only when needed and merge non-adjacent paragraphs while honoring --- dividers', async () => {
  const {
    parseStructuredLines,
    detectAutoMergeOptions,
    buildTagDisplayGroups,
  } = await import('../assets/garden/markdown.js');

  // 1. Single paragraph (even with surrounding blank lines): hide both switches
  assert.deepEqual(detectAutoMergeOptions(parseStructuredLines('只有一段')), {
    hasAdjacent: false,
    hasNonAdjacent: false,
  });
  assert.deepEqual(detectAutoMergeOptions(parseStructuredLines('\n\n只有一段\n\n')), {
    hasAdjacent: false,
    hasNonAdjacent: false,
  });

  // 2. Only single newline: show only "自动合并相邻段落"
  const adjacentOnly = parseStructuredLines('第一段\n第二段\n第三段');
  assert.deepEqual(detectAutoMergeOptions(adjacentOnly), {
    hasAdjacent: true,
    hasNonAdjacent: false,
  });
  assert.equal(
    buildTagDisplayGroups(adjacentOnly, { autoMergeAdjacent: true, autoMergeNonAdjacent: false }).length,
    1
  );
  assert.equal(
    buildTagDisplayGroups(adjacentOnly, { autoMergeAdjacent: false, autoMergeNonAdjacent: false }).length,
    3
  );

  // 3. Only 2+ consecutive newlines (Markdown long-form paste): show only "自动合并不相邻段落"
  const nonAdjacentOnly = parseStructuredLines('第一段\n\n第二段\n\n\n第三段\n\n\n\n第四段');
  assert.deepEqual(detectAutoMergeOptions(nonAdjacentOnly), {
    hasAdjacent: false,
    hasNonAdjacent: true,
  });
  assert.equal(
    buildTagDisplayGroups(nonAdjacentOnly, { autoMergeAdjacent: true, autoMergeNonAdjacent: false }).length,
    4
  );
  const mergedLongForm = buildTagDisplayGroups(nonAdjacentOnly, {
    autoMergeAdjacent: true,
    autoMergeNonAdjacent: true,
  });
  assert.equal(mergedLongForm.length, 1);
  assert.deepEqual(
    mergedLongForm[0].items.map((item) => item.content),
    ['第一段', '第二段', '第三段', '第四段']
  );

  // 4. Both single newline and 2+ newlines present: show both switches
  const mixed = parseStructuredLines('段一\n段二\n\n段三\n\n\n段四');
  assert.deepEqual(detectAutoMergeOptions(mixed), {
    hasAdjacent: true,
    hasNonAdjacent: true,
  });
  assert.deepEqual(
    buildTagDisplayGroups(mixed, { autoMergeAdjacent: true, autoMergeNonAdjacent: false }).map(
      (g) => g.items.map((item) => item.content)
    ),
    [['段一', '段二'], ['段三'], ['段四']]
  );
  assert.deepEqual(
    buildTagDisplayGroups(mixed, { autoMergeAdjacent: true, autoMergeNonAdjacent: true }).map(
      (g) => g.items.map((item) => item.content)
    ),
    [['段一', '段二', '段三', '段四']]
  );
  assert.deepEqual(
    buildTagDisplayGroups(mixed, { autoMergeAdjacent: false, autoMergeNonAdjacent: false }).map(
      (g) => g.items.map((item) => item.content)
    ),
    [['段一'], ['段二'], ['段三'], ['段四']]
  );

  // 5. Standalone --- always forces separate entries even when non-adjacent auto-merge is ON
  const onlyDividers = parseStructuredLines('条目一\n\n---\n\n条目二');
  assert.deepEqual(detectAutoMergeOptions(onlyDividers), {
    hasAdjacent: false,
    hasNonAdjacent: false,
  });
  assert.equal(
    buildTagDisplayGroups(onlyDividers, { autoMergeAdjacent: true, autoMergeNonAdjacent: true }).length,
    2
  );

  const dividedLongForm = parseStructuredLines('上篇一\n\n上篇二\n\n---\n\n下篇一\n\n\n下篇二');
  assert.deepEqual(detectAutoMergeOptions(dividedLongForm), {
    hasAdjacent: false,
    hasNonAdjacent: true,
  });
  assert.deepEqual(
    buildTagDisplayGroups(dividedLongForm, {
      autoMergeAdjacent: true,
      autoMergeNonAdjacent: true,
    }).map((g) => g.items.map((item) => item.content)),
    [
      ['上篇一', '上篇二'],
      ['下篇一', '下篇二'],
    ]
  );

  // 6. Markup & defaults verification in write/index.html & write.js
  const html = await readFile(new URL('../write/index.html', import.meta.url), 'utf8');
  const js = await readFile(new URL('../assets/garden/write.js', import.meta.url), 'utf8');
  assert.match(
    html,
    /id="auto-merge-adjacent-row"[\s\S]*自动合并相邻段落[\s\S]*id="auto-merge-switch" type="checkbox" checked[\s\S]*id="auto-merge-non-adjacent-row"[\s\S]*自动合并不相邻段落[\s\S]*id="auto-merge-non-adjacent-switch" type="checkbox"(?!\s+checked)/
  );
  assert.match(js, /autoMergeNonAdjacent:\s*false/);
});

sqliteTest('cloud draft persists and restores autoMergeNonAdjacent option', async t => {
  const { sqlite, db: DB } = await createTestDb();
  t.after(() => sqlite.close());
  sqlite.exec("INSERT INTO users(id,username,display_name,role,created_at) VALUES ('a','a','A','admin',1)");
  const secret = 'local-fixture-only';
  const token = await signSessionToken({ id: 'a', username: 'a', displayName: 'A', role: 'admin' }, secret);
  const putRes = await drafts.onRequestPut({
    env: { DB, SESSION_SECRET: secret },
    request: new Request('https://example.test/api/draft', {
      method: 'PUT',
      headers: { Authorization: 'Bearer ' + token, 'X-Draft-Author': 'a' },
      body: JSON.stringify({
        expectedRevision: 0,
        step: 'tag',
        autoMergeParagraphs: true,
        autoMergeNonAdjacent: true,
        rawText: '一\n\n二',
        lines: [
          { content: '一', tag: '', blockId: 0, sectionId: 0 },
          { content: '二', tag: '', blockId: 1, sectionId: 0 },
        ],
      }),
    }),
  });
  assert.equal(putRes.status, 200);

  const getRes = await drafts.onRequestGet({
    env: { DB, SESSION_SECRET: secret },
    request: new Request('https://example.test/api/draft', {
      method: 'GET',
      headers: { Authorization: 'Bearer ' + token, 'X-Draft-Author': 'a' },
    }),
  });
  assert.equal(getRes.status, 200);
  const { draft } = await getRes.json();
  assert.equal(draft.autoMergeParagraphs, true);
  assert.equal(draft.autoMergeNonAdjacent, true);
});

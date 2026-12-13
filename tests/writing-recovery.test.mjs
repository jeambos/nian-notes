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

import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb } from './support/d1.mjs';
import { signSessionToken } from '../functions/_lib/auth.js';
import { onRequestPost as restore } from '../functions/api/import.js';
import { onRequestGet as backup } from '../functions/api/export.js';
import { onRequestPut as revise } from '../functions/api/batches/[batchId].js';

const sqlite = await import('node:sqlite').catch(() => null);
const dbTest = sqlite ? test : test.skip;

async function fixture() {
  const { sqlite: conn, db: DB } = await createTestDb();
  conn.exec("INSERT INTO users(id,username,display_name,role,created_at) VALUES ('u','tester','Tester','admin',0)");
  const secret = 'synthetic-local-test-only';
  const token = await signSessionToken({id:'u',username:'tester',displayName:'Tester',role:'admin'},secret);
  const context = (body, params = {}) => ({
    env: {DB, SESSION_SECRET:secret}, params,
    request: new Request('https://example.test/api', {
      headers:{Authorization:'Bearer '+token}, method:body ? 'POST' : 'GET',
      body: body ? JSON.stringify(body) : undefined,
    }),
  });
  return {conn,context};
}

dbTest('removing the first batch entry retains the second note, star, incoming reply and bookmark', async () => {
  const {conn, context} = await fixture();
  conn.exec(`INSERT INTO tags(id,name,created_at) VALUES(1,'A',0),(2,'B',0);
    INSERT INTO notes(id,author_id,batch_id,batch_order,content,created_at,updated_at,is_starred)
      VALUES(11,'u','sample',0,'first',1,1,0),(12,'u','sample',1,'second',2,2,1);
    INSERT INTO note_tags VALUES(11,1),(12,2);
    INSERT INTO user_bookmarks VALUES('u',12,1);
    INSERT INTO notes(id,author_id,content,created_at,updated_at,reply_to_note_id) VALUES(13,'u','reply',3,3,12)`);
  const res = await revise(context({lines:[{noteId:12,tag:'B',content:'second revised'}]}, {batchId:'sample'}));
  const out = await res.json();
  assert.equal(res.status, 200, JSON.stringify(out));
  assert.equal(out.entries[0].id, 12);
  assert.equal(conn.prepare('select is_starred from notes where id=12').get().is_starred,1);
  assert.equal(conn.prepare('select note_id from user_bookmarks').get().note_id,12);
  assert.equal(conn.prepare('select reply_to_note_id from notes where id=13').get().reply_to_note_id,12);
});

dbTest('JSON round trip retains tag privacy, distinct same-second notes, long merged text and reply IDs', async () => {
  const source = await fixture(), target = await fixture();
  source.conn.exec(`INSERT INTO tags(id,name,is_public,creator_id,created_at) VALUES (1,'A',0,'u',0),(2,'B',1,'u',0);
    INSERT INTO notes(id,author_id,content,created_at,updated_at,reply_to_note_id)
      VALUES(21,'u','same',1700000000000,1700000000000,NULL),(22,'u','same',1700000000001,1700000000001,21);
    INSERT INTO note_tags VALUES(21,1),(22,2)`);
  const longText = 'a'.repeat(10000)+'\n\n'+'b'.repeat(10000);
  source.conn.prepare('insert into notes(id,author_id,content,created_at,updated_at) values(23,?,?,?,?)').run('u',longText,1700000000002,1700000000002);
  source.conn.exec('insert into note_tags values(23,1)');
  const data = await (await backup(source.context())).json();
  const result = await (await restore(target.context(data))).json();
  assert.equal(result.imported, 3, JSON.stringify(result));
  assert.equal(target.conn.prepare("select is_public from tags where name='A'").get().is_public, 0);
  assert.equal(target.conn.prepare("select is_public from tags where name='B'").get().is_public, 1);
  assert.equal(target.conn.prepare('select count(*) as n from notes child join notes parent on parent.id=child.reply_to_note_id').get().n,1);
  assert.equal((await (await restore(target.context(data))).json()).skipped, 3);
  assert.equal(target.conn.prepare('select count(*) as n from notes').get().n,3);
});

dbTest('older JSON restores new topics privately and reports public-name conflicts without writing the note', async () => {
  const {conn,context} = await fixture();
  conn.exec("INSERT INTO tags(name,is_public,created_at) VALUES('Public',1,0)");
  const data = {notes:[
    {id:17,content:'legacy private',tags:['Unknown'],createdAt:1700000000000},
    {id:18,content:'colliding category',tags:['Public'],createdAt:1700000000001},
  ]};
  const result = await (await restore(context(data))).json();
  assert.deepEqual([result.imported,result.invalid,result.invalidItems[0].index],[1,1,1]);
  assert.equal(conn.prepare("select is_public from tags where name='Unknown'").get().is_public,0);
  assert.equal(conn.prepare("select count(*) AS n from notes").get().n,1);
  assert.equal((await (await restore(context(data))).json()).skipped,1);
});

dbTest('a reply restored before its parent resolves on a later request', async () => {
  const {conn,context} = await fixture();
  const load = async note => (await restore(context({sourceId:'site-fixture',notes:[note]}))).json();
  assert.equal((await load({id:2,content:'reply',tag:'T',replyToNoteId:1})).imported,1);
  assert.equal((await load({id:1,content:'parent',tag:'T'})).imported,1);
  assert.equal(conn.prepare("select p.content from notes c join notes p on p.id=c.reply_to_note_id where c.content='reply'").get().content,'parent');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('backups preserve both original documents across a name swap and stop on corrupt state', async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(),'nian-backup-test-'));
  const original = process.cwd();
  try {
    process.chdir(folder);
    const tag = (id,name) => ({id,name});
    const notes = [1,2].map(id => ({ id, content:'synthetic '+id, author_id:'u', author_name:'U',
      created_at:1700000000000+id, updated_at:1700000000000+id, tag_ids:String(id) }));
    const data = {tags:[tag(1,'A'),tag(2,'B')], notes, users:[{id:'u',display_name:'U'}]};
    const mod = await import('../scripts/backup-notes.mjs');
    const prev = mod.runFullBackup(null, () => data);
    data.tags = [tag(1,'B'),tag(2,'A')];
    const dir = path.join(folder,'backups');
    const rename = fs.renameSync;
    try {
      fs.renameSync = (from,to) => {
        if (to === path.join(dir,'A.md')) throw new Error('synthetic interruption');
        return rename(from,to);
      };
      assert.throws(() => mod.runIncrementalBackup(prev, () => data), /synthetic interruption/);
    } finally {
      fs.renameSync = rename;
    }
    mod.recoverPendingBackup();
    assert.match(fs.readFileSync(path.join(dir,'A.md'),'utf8'), /<!-- note:id=2 -->/);
    assert.match(fs.readFileSync(path.join(dir,'B.md'),'utf8'), /<!-- note:id=1 -->/);
    fs.writeFileSync(path.join(dir,'.backup-state.json'),'{');
    assert.throws(()=>mod.loadState(), /状态/);
  } finally {
    process.chdir(original);
    fs.rmSync(folder,{recursive:true,force:true});
  }
});

import {
  authenticateRequest,
  checkLoginRateLimit,
  getClientIp,
  jsonResponse,
  logServerError,
  recordLoginFailure,
  syncUserToDb,
} from '../_lib/auth.js';
import { normalizeNoteContent, normalizeTags } from '../_lib/db.js';

const MAX_IMPORT_NOTES = 1000;
const MAX_NOTE_LENGTH = 200 * 10000 + 199 * 2; // Maximum legal merged batch entry.
const BATCH_CHUNK_SIZE = 40;
const MIN_VALID_TS_MS = Date.UTC(2000, 0, 1);

function sanitizeTimestamp(raw, fallback, maxAllowed) {
  const num = Number(raw);
  if (!Number.isFinite(num) || num < MIN_VALID_TS_MS || num > maxAllowed) {
    return fallback;
  }
  return Math.round(num);
}

function fingerprint(author, time, content, names) {
  return JSON.stringify([author, time, content, names.map(n => n.toLowerCase()).sort()]);
}

async function digest(value) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
}

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!env?.DB) {
    return jsonResponse({ error: '尚未绑定 D1 数据库 (DB)' }, 500);
  }

  const auth = await authenticateRequest(request, env);
  if (!auth) {
    return jsonResponse({ error: '未登录或登录已过期' }, 401);
  }

  const clientIp = getClientIp(request);
  const rl = await checkLoginRateLimit(env.DB, { accountKey: `import:${auth.user.id}`, ip: clientIp });
  if (!rl.allowed) {
    return jsonResponse(
      { error: '导入操作过于频繁，请稍后再试', retryAfterSeconds: rl.retryAfterSec },
      429,
      { 'Retry-After': String(rl.retryAfterSec) }
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: '备份文件不是有效的 JSON 格式' }, 400);
  }

  const rawNotes = Array.isArray(body?.notes) ? body.notes : Array.isArray(body) ? body : null;
  if (!rawNotes || !rawNotes.length) {
    return jsonResponse({ error: '备份文件中未找到可导入的笔记列表' }, 400);
  }
  if (rawNotes.length > MAX_IMPORT_NOTES) {
    return jsonResponse({ error: `单次最多导入 ${MAX_IMPORT_NOTES} 条笔记，请分批导入` }, 400);
  }

  try {
    await recordLoginFailure(env.DB, { accountKey: `import:${auth.user.id}`, ip: clientIp });
    await syncUserToDb(env.DB, auth.user);

    const db = env.DB;
    const isAdmin = auth.user.role === 'admin';
    const source = typeof body.sourceId === 'string' && body.sourceId.length <= 128 ? body.sourceId : '';
    const scope = JSON.stringify([isAdmin ? 'site' : auth.user.id, source || 'legacy']);
    const now = Date.now();
    const maxTs = now + 86400000;
    const importBatch = 'import_' + crypto.randomUUID();
    const [tagRes, userRes, mappingRes, localSourceRes] = await db.batch([
      db.prepare('SELECT id, name, creator_id, is_public FROM tags ORDER BY id'),
      isAdmin ? db.prepare('SELECT id FROM users') : db.prepare('SELECT id FROM users WHERE id=?1').bind(auth.user.id),
      db.prepare('SELECT source_note, note_id FROM note_restore_ids WHERE scope=?1').bind(scope),
      db.prepare("SELECT value FROM app_config WHERE key='backup_source_id'"),
    ]);
    const users = new Set(userRes.results.map(r => r.id));
    const catalog = new Map(tagRes.results.map(t => [t.name.toLowerCase(), t]));
    const known = new Set(mappingRes.results.map(r => r.source_note));
    const claimed = new Set(mappingRes.results.map(r => r.note_id));
    const sameDatabase = Boolean(source && source === localSourceRes.results[0]?.value);
    const originalNoteIds = new Set();
    if (sameDatabase) {
      const ids = [...new Set(rawNotes.map(item => item?.id).filter(Number.isSafeInteger))];
      for (let offset = 0; offset < ids.length; offset += 80) {
        const chunk = ids.slice(offset, offset + 80);
        const {results} = await db.prepare(`SELECT id FROM notes WHERE id IN (${chunk.map(() => '?').join(',')})
          ${isAdmin ? '' : 'AND author_id=?'}`).bind(...chunk, ...(isAdmin ? [] : [auth.user.id])).all();
        for (const row of results) originalNoteIds.add(row.id);
      }
    }
    const times = [...new Set(rawNotes.map(item => sanitizeTimestamp(item?.createdAt ?? item?.created_at, now, maxTs)))];
    const candidates = new Map();
    for (let offset = 0; offset < times.length; offset += 80) {
      const chunk = times.slice(offset, offset + 80);
      const query = db.prepare(`SELECT n.id,n.author_id,n.content,n.created_at,
        (SELECT json_group_array(t.name) FROM note_tags nt JOIN tags t ON t.id=nt.tag_id WHERE nt.note_id=n.id) AS tags
        FROM notes n WHERE n.created_at IN (${chunk.map(() => '?').join(',')}) ${isAdmin ? '' : 'AND n.author_id=?'} ORDER BY n.id`);
      const {results} = await query.bind(...chunk, ...(isAdmin ? [] : [auth.user.id])).all();
      for (const row of results) {
        if (claimed.has(row.id) || originalNoteIds.has(row.id)) continue;
        const key = fingerprint(row.author_id,row.created_at,row.content,JSON.parse(row.tags));
        const list = candidates.get(key) || [];
        list.push(row.id);
        candidates.set(key,list);
      }
    }

    let imported = 0, skipped = 0, reassigned = 0;
    const invalidItems = [];
    for (let start = 0; start < rawNotes.length; start += BATCH_CHUNK_SIZE) {
      const stmts = [];
      const inserts = [];
      for (let i = start; i < Math.min(start + BATCH_CHUNK_SIZE, rawNotes.length); i++) {
        const item = rawNotes[i];
        const invalid = reason => invalidItems.push({ index:i, reason });
        const content = normalizeNoteContent(typeof item?.content === 'string' ? item.content : '');
        if (!content || content.length > MAX_NOTE_LENGTH) { invalid('正文为空或超过长度限制'); continue; }
        const oldAuthor = item.author?.id;
        const author = isAdmin && users.has(oldAuthor) ? oldAuthor : auth.user.id;
        const created = sanitizeTimestamp(item.createdAt ?? item.created_at, now, maxTs);
        const updated = Math.max(created, sanitizeTimestamp(item.updatedAt ?? item.updated_at, created, maxTs));
        const names = normalizeTags(item.tags || (item.tag ? [item.tag] : []));
        const key = fingerprint(author,created,content,names);
        const hasId = Number.isSafeInteger(item.id) && item.id > 0;
        // Older exports have no database UUID. Namespace their numeric IDs with author and exact creation time.
        const sourceNote = hasId && source ? String(item.id) : await digest(JSON.stringify([
          hasId ? item.id : null, oldAuthor || author, item.createdAt ?? item.created_at ?? null,
          ...(hasId ? [] : [content,names]),
        ]));
        if (known.has(sourceNote)) { skipped++; continue; }
        const matches = candidates.get(key) || [];
        const sameId = matches.indexOf(item.id);
        const existing = originalNoteIds.has(item.id) ? item.id :
          (matches.length ? matches.splice(sameId >= 0 ? sameId : 0, 1)[0] : null);
        if (existing) {
          stmts.push(db.prepare(`INSERT OR IGNORE INTO note_restore_ids(scope,source_note,note_id)
            VALUES(?1,?2,?3)`).bind(scope,sourceNote,existing));
          known.add(sourceNote);
          skipped++;
          continue;
        }

        const details = Array.isArray(item.tagDetails) ? item.tagDetails : [];
        const tags = (names.length ? names : ['导入笔记']).map(name => {
          const lower = name.toLowerCase();
          const detail = details.find(t => typeof t?.name === 'string' && t.name.toLowerCase() === lower);
          const existingTag = catalog.get(lower);
          const creator = isAdmin && users.has(detail?.creatorId) ? detail.creatorId : author;
          return {name:existingTag?.name || name, lower, creator, isPublic:detail?.isPublic === true, existingTag};
        });
        if (tags.some(t => !t.isPublic && t.existingTag?.is_public === 1)) {
          invalid('同名主题已公开，无法按私密可见性恢复'); continue;
        }
        const newNote = '(SELECT id FROM notes WHERE batch_id=?1 AND batch_order=?2)';
        for (const tag of tags) {
          if (!tag.existingTag) {
            stmts.push(db.prepare('INSERT OR IGNORE INTO tags(name,creator_id,is_public,created_at) VALUES(?1,?2,?3,?4)')
              .bind(tag.name,tag.creator,Number(tag.isPublic),created));
            catalog.set(tag.lower,{name:tag.name,is_public:Number(tag.isPublic)});
          }
        }
        const starred = Number(Boolean(item.isStarred));
        inserts.push({ index: stmts.length, reassigned: isAdmin && oldAuthor && !users.has(oldAuthor) });
        stmts.push(db.prepare(`INSERT INTO notes(batch_id,batch_order,author_id,content,created_at,updated_at,is_starred,starred_at)
          SELECT ?1,?2,?3,?4,?5,?6,?7,?8 WHERE NOT EXISTS(SELECT 1 FROM note_restore_ids WHERE scope=?9 AND source_note=?10)`)
          .bind(importBatch,i,author,content,created,updated,starred,starred ? sanitizeTimestamp(item.starredAt,created,maxTs) : null,scope,sourceNote));
        for (const tag of tags) {
          // The constraint rolls this transaction back if a concurrent change made a required private topic public.
          stmts.push(db.prepare(`INSERT INTO note_tags(note_id,tag_id) SELECT ${newNote},
            (SELECT id FROM tags WHERE name=?3 AND (?4=1 OR is_public=0)) WHERE ${newNote} IS NOT NULL`)
            .bind(importBatch,i,tag.name,Number(tag.isPublic)));
        }
        if (item.isBookmarked) {
          stmts.push(db.prepare(`INSERT INTO user_bookmarks(user_id,note_id,created_at)
            SELECT ?3,${newNote},?4 WHERE ${newNote} IS NOT NULL`).bind(importBatch,i,auth.user.id,now));
        }
        const parent = Number.isSafeInteger(item.replyToNoteId) && item.replyToNoteId > 0 ? String(item.replyToNoteId) : null;
        stmts.push(db.prepare(`INSERT INTO note_restore_ids(scope,source_note,note_id,pending_parent)
          SELECT ?3,?4,${newNote},?5 WHERE ${newNote} IS NOT NULL`).bind(importBatch,i,scope,sourceNote,parent));
        known.add(sourceNote);
      }
      if (stmts.length) {
        // Parent and child can arrive in either order, even in different browser requests.
        stmts.push(db.prepare(`UPDATE notes SET reply_to_note_id=p.note_id
          FROM note_restore_ids c JOIN note_restore_ids p ON p.scope=c.scope AND p.source_note=c.pending_parent
          WHERE c.scope=?1 AND notes.id=c.note_id AND notes.id!=p.note_id`).bind(scope));
        stmts.push(db.prepare(`UPDATE note_restore_ids AS c SET pending_parent=NULL WHERE c.scope=?1
          AND EXISTS(SELECT 1 FROM note_restore_ids p WHERE p.scope=c.scope AND p.source_note=c.pending_parent)`).bind(scope));
        const result = await db.batch(stmts);
        for (const entry of inserts) {
          if (result[entry.index]?.meta?.changes) {
            imported++;
            if (entry.reassigned) reassigned++;
          }
          else skipped++;
        }
      }
    }

    return jsonResponse({ok:true, imported, skipped, reassigned, invalid:invalidItems.length, invalidItems, total:rawNotes.length});
  } catch (err) {
    logServerError('api/import:POST', err);
    return jsonResponse({ error: '导入失败，请检查备份文件后重试' }, 500);
  }
}

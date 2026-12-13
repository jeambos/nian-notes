import {
  authenticateRequest,
  getUserIsolationEnabled,
  jsonResponse,
  logServerError,
  syncUserToDb,
} from '../../_lib/auth.js';
import { parseAndMergeBatchLines } from '../../_lib/batch.js';
import { resolveCanonicalTagName } from '../../_lib/db.js';
import { getRuntimeSiteSettings } from '../../_lib/site-settings.js';

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!env.DB) {
    return jsonResponse({ error: '尚未绑定 D1 数据库 (DB)' }, 500);
  }

  const auth = await authenticateRequest(request, env);
  if (!auth) {
    return jsonResponse({ error: '未登录或登录已过期' }, 401);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: '请求格式无效' }, 400);
  }

  const parsed = parseAndMergeBatchLines(body?.lines);
  if (parsed.error) {
    return jsonResponse({ error: parsed.error }, 400);
  }

  const rawReplyId = Number.parseInt(String(body?.replyToNoteId || ''), 10);
  const requestedReplyId = Number.isFinite(rawReplyId) && rawReplyId > 0 ? rawReplyId : null;

  const batchId = crypto.randomUUID();
  const baseNow = Date.now();

  try {
    await syncUserToDb(env.DB, auth.user);

    let validReplyId = null;
    if (requestedReplyId) {
      const isolationOn = await getUserIsolationEnabled(env.DB, auth.user.id);
      const targetRow = isolationOn
        ? await env.DB.prepare('SELECT id FROM notes WHERE id = ?1 AND author_id = ?2')
            .bind(requestedReplyId, auth.user.id)
            .first()
        : await env.DB.prepare('SELECT id FROM notes WHERE id = ?1')
            .bind(requestedReplyId)
            .first();
      if (targetRow?.id) validReplyId = Number(targetRow.id);
    }

    // Resolve canonical case-insensitive tag names before entering atomic batch
    const canonicalByLower = new Map();
    const tagsToInsert = [];
    for (const entry of parsed.entries) {
      const lower = entry.tag.toLowerCase();
      if (canonicalByLower.has(lower)) continue;
      const existing = await resolveCanonicalTagName(env.DB, entry.tag);
      if (existing) {
        canonicalByLower.set(lower, existing.name);
      } else {
        canonicalByLower.set(lower, entry.tag);
        tagsToInsert.push(entry.tag);
      }
    }

    const resolvedEntries = parsed.entries.map((entry) => ({
      ...entry,
      tag: canonicalByLower.get(entry.tag.toLowerCase()) || entry.tag,
    }));

    const stmts = [];
    let defaultTagPublic = 1;
    if (tagsToInsert.length) {
      const siteSnap = await getRuntimeSiteSettings(env);
      defaultTagPublic = siteSnap.config.privacy.defaultTagPublic ? 1 : 0;
    }
    for (const tagName of tagsToInsert) {
      stmts.push(
        env.DB.prepare(
          'INSERT OR IGNORE INTO tags (name, creator_id, is_public, created_at) VALUES (?1, ?2, ?3, ?4)'
        ).bind(tagName, auth.user.id, defaultTagPublic, baseNow)
      );
    }

    for (let i = 0; i < resolvedEntries.length; i++) {
      const entry = resolvedEntries[i];
      const ts = baseNow + i; // +1ms preserves exact written order within the batch
      const entryReplyId = i === 0 ? validReplyId : null;

      stmts.push(
        env.DB.prepare(
          `INSERT INTO notes (author_id, batch_id, batch_order, reply_to_note_id, content, created_at, updated_at)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`
        ).bind(auth.user.id, batchId, i, entryReplyId, entry.content, ts, baseNow)
      );

      stmts.push(
        env.DB.prepare(
          `INSERT OR IGNORE INTO note_tags (note_id, tag_id)
           VALUES (
             (SELECT id FROM notes WHERE batch_id = ?1 AND batch_order = ?2 ORDER BY id DESC LIMIT 1),
             (SELECT id FROM tags WHERE LOWER(name) = LOWER(?3) ORDER BY id ASC LIMIT 1)
           )`
        ).bind(batchId, i, entry.tag)
      );
    }

    await env.DB.batch(stmts);

    const { results: insertedRows } = await env.DB.prepare(
      `SELECT id, batch_order, content, created_at
       FROM notes
       WHERE batch_id = ?1
       ORDER BY batch_order ASC, id ASC`
    )
      .bind(batchId)
      .all();

    const rowByOrder = new Map((insertedRows || []).map((r) => [Number(r.batch_order), r]));
    const savedEntries = resolvedEntries.map((entry, i) => {
      const row = rowByOrder.get(i);
      return {
        id: Number(row?.id || 0),
        tag: entry.tag,
        content: entry.content,
        lineCount: entry.lineCount,
        createdAt: Number(row?.created_at || baseNow + i),
      };
    });

    return jsonResponse(
      {
        batchId,
        createdAt: baseNow,
        lineCount: parsed.lines.length,
        entryCount: savedEntries.length,
        entries: savedEntries,
      },
      201
    );
  } catch (err) {
    logServerError('api/batches:POST', err);
    return jsonResponse({ error: '发表失败' }, 500);
  }
}

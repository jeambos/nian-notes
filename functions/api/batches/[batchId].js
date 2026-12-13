import { authenticateRequest, jsonResponse, logServerError, syncUserToDb } from '../../_lib/auth.js';
import { parseAndMergeBatchLines } from '../../_lib/batch.js';
import { resolveCanonicalTagName } from '../../_lib/db.js';
import { getRuntimeSiteSettings } from '../../_lib/site-settings.js';

export async function onRequestPut(context) {
  const { request, env, params } = context;
  if (!env.DB) {
    return jsonResponse({ error: '尚未绑定 D1 数据库 (DB)' }, 500);
  }

  const auth = await authenticateRequest(request, env);
  if (!auth) {
    return jsonResponse({ error: '未登录或登录已过期' }, 401);
  }

  const batchId = String(params.batchId || '').trim();
  if (!batchId || batchId.length > 80) {
    return jsonResponse({ error: '无效的批次号' }, 400);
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

  try {
    const { results } = await env.DB.prepare(
      `SELECT id, author_id, batch_order, created_at, content
       FROM notes
       WHERE batch_id = ?1
       ORDER BY batch_order ASC, id ASC`
    )
      .bind(batchId)
      .all();

    const existingRows = results || [];
    if (!existingRows.length) {
      return jsonResponse({ error: '未找到该批次记录，可能已被删除' }, 404);
    }

    const forbidden = existingRows.some(
      (row) => row.author_id !== auth.user.id && auth.user.role !== 'admin'
    );
    if (forbidden) {
      return jsonResponse({ error: '无权修改其他作者的批次记录' }, 403);
    }

    await syncUserToDb(env.DB, auth.user);

    const baseCreatedAt = Math.min(...existingRows.map((r) => Number(r.created_at)));
    const now = Date.now();

    // Resolve canonical case-insensitive tag names before building atomic batch
    const canonicalByLower = new Map();
    const tagsToInsert = [];
    for (const entry of parsed.entries) {
      const lower = entry.tag.toLowerCase();
      if (canonicalByLower.has(lower)) continue;
      const existingTag = await resolveCanonicalTagName(env.DB, entry.tag);
      if (existingTag) {
        canonicalByLower.set(lower, existingTag.name);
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
    const rowById = new Map(existingRows.map(row => [Number(row.id), row]));
    const kept = new Set();
    const targetIds = resolvedEntries.map(entry => {
      const id = entry.noteIds.find(id => !kept.has(id));
      if (id) kept.add(id);
      return id ?? null;
    });
    if (resolvedEntries.some(entry => entry.noteIds.some(id => !rowById.has(id)))) {
      return jsonResponse({ error: '批次已有变化，请刷新后核对记录' }, 409);
    }
    // Older clients sent no IDs. Recover unambiguous matches before considering a single edit.
    if (!body.lines.some(line => Object.hasOwn(line, 'noteId'))) {
      for (const [i, entry] of resolvedEntries.entries()) {
        const matches = existingRows.filter(row => !kept.has(row.id) && row.content === entry.content);
        if (matches.length === 1) {
          targetIds[i] = matches[0].id;
          kept.add(matches[0].id);
        }
      }
      const remaining = existingRows.filter(row => !kept.has(row.id));
      const unmatched = targetIds.flatMap((id, i) => id ? [] : [i]);
      if (unmatched.length && remaining.length) {
        if (remaining.length !== 1 || unmatched.length !== 1) {
          return jsonResponse({ error: '旧草稿中的笔记无法逐条对应，请更新书写页后核对' }, 409);
        }
        targetIds[unmatched[0]] = remaining[0].id;
        kept.add(remaining[0].id);
      }
    }
    // A split keeps the ID on its first surviving part. A merge moves references to its survivor.
    const mergedInto = new Map();
    for (const [i, entry] of resolvedEntries.entries()) {
      for (const id of entry.noteIds) {
        if (!kept.has(id) && targetIds[i] && !mergedInto.has(id)) mergedInto.set(id, targetIds[i]);
      }
    }
    let defaultTagPublic = 1;
    if (tagsToInsert.length) {
      const siteSnap = await getRuntimeSiteSettings(env);
      defaultTagPublic = siteSnap.config.privacy.defaultTagPublic ? 1 : 0;
    }
    for (const tagName of tagsToInsert) {
      stmts.push(
        env.DB.prepare(
          'INSERT OR IGNORE INTO tags (name, creator_id, is_public, created_at) VALUES (?1, ?2, ?3, ?4)'
        ).bind(tagName, auth.user.id, defaultTagPublic, now)
      );
    }

    // Update existing rows in place, insert extra rows if needed — all inside one atomic batch
    for (let i = 0; i < resolvedEntries.length; i++) {
      const entry = resolvedEntries[i];
      const ts = baseCreatedAt + i;

      if (targetIds[i]) {
        const targetId = targetIds[i];
        stmts.push(
          env.DB.prepare(
            `UPDATE notes
             SET content = ?1, batch_order = ?2, updated_at = ?3
             WHERE id = ?4`
          ).bind(entry.content, i, now, targetId)
        );
        stmts.push(env.DB.prepare('DELETE FROM note_tags WHERE note_id = ?1').bind(targetId));
        stmts.push(
          env.DB.prepare(
            `INSERT OR IGNORE INTO note_tags (note_id, tag_id)
             VALUES (?1, (SELECT id FROM tags WHERE LOWER(name) = LOWER(?2) ORDER BY id ASC LIMIT 1))`
          ).bind(targetId, entry.tag)
        );
      } else {
        stmts.push(
          env.DB.prepare(
            `INSERT INTO notes (author_id, batch_id, batch_order, content, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)`
          ).bind(existingRows[0].author_id, batchId, i, entry.content, ts, now)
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
    }

    for (const row of existingRows) {
      const removeId = row.id;
      if (kept.has(removeId)) continue;
      const survivor = mergedInto.get(removeId) ?? null;
      if (survivor) {
        stmts.push(env.DB.prepare(`UPDATE notes SET reply_to_note_id=(SELECT reply_to_note_id FROM notes WHERE id=?2)
          WHERE id=?1 AND reply_to_note_id IS NULL AND EXISTS(SELECT 1 FROM notes WHERE id=?2
            AND reply_to_note_id IS NOT NULL AND reply_to_note_id NOT IN (?1,?2))`).bind(survivor, removeId));
        stmts.push(env.DB.prepare(`INSERT OR IGNORE INTO user_bookmarks (user_id,note_id,created_at)
          SELECT user_id,?1,created_at FROM user_bookmarks WHERE note_id=?2`).bind(survivor, removeId));
        stmts.push(env.DB.prepare(`UPDATE notes SET is_starred=1,
          starred_at=COALESCE(starred_at,(SELECT starred_at FROM notes WHERE id=?2))
          WHERE id=?1 AND EXISTS(SELECT 1 FROM notes WHERE id=?2 AND is_starred=1)`).bind(survivor, removeId));
      }
      stmts.push(
        env.DB.prepare('UPDATE notes SET reply_to_note_id = CASE WHEN id=?1 THEN NULL ELSE ?1 END WHERE reply_to_note_id=?2').bind(survivor, removeId)
      );
      stmts.push(env.DB.prepare('DELETE FROM user_bookmarks WHERE note_id = ?1').bind(removeId));
      stmts.push(env.DB.prepare('DELETE FROM note_tags WHERE note_id = ?1').bind(removeId));
      stmts.push(env.DB.prepare('DELETE FROM notes WHERE id = ?1').bind(removeId));
    }

    // Prune any orphaned empty tags once at the end of the transaction
    stmts.push(
      env.DB.prepare('DELETE FROM tags WHERE id NOT IN (SELECT DISTINCT tag_id FROM note_tags)')
    );

    await env.DB.batch(stmts);

    const { results: finalRows } = await env.DB.prepare(
      `SELECT id, batch_order, content, created_at
       FROM notes
       WHERE batch_id = ?1
       ORDER BY batch_order ASC, id ASC`
    )
      .bind(batchId)
      .all();

    const rowByOrder = new Map((finalRows || []).map((r) => [Number(r.batch_order), r]));
    const savedEntries = resolvedEntries.map((entry, i) => {
      const row = rowByOrder.get(i);
      return {
        id: Number(row?.id || 0),
        tag: entry.tag,
        content: entry.content,
        lineCount: entry.lineCount,
        createdAt: Number(row?.created_at || baseCreatedAt + i),
      };
    });

    return jsonResponse({
      batchId,
      createdAt: baseCreatedAt,
      updatedAt: now,
      lineCount: parsed.lines.length,
      entryCount: savedEntries.length,
      entries: savedEntries,
    });
  } catch (err) {
    logServerError('api/batches/[batchId]:PUT', err);
    return jsonResponse({ error: '更新批次失败' }, 500);
  }
}

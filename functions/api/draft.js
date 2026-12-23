import { authenticateRequest, jsonResponse, logServerError, syncUserToDb } from '../_lib/auth.js';

export async function onRequestGet(context) {
  const { request, env } = context;
  if (!env.DB) {
    return jsonResponse({ error: '尚未绑定 D1 数据库 (DB)' }, 500);
  }

  const auth = await authenticateRequest(request, env);
  if (!auth || (request.headers.has('X-Draft-Author') && request.headers.get('X-Draft-Author') !== auth.user.id)) {
    return jsonResponse({ error: '未登录或登录已过期' }, 401);
  }

  try {
    const row = await env.DB.prepare(
      `SELECT step, raw_text, lines_json, active_batch_id, reply_to_note_id, published_json, updated_at
       FROM drafts
       WHERE author_id = ?1`
    )
      .bind(auth.user.id)
      .first();

    if (!row || row.step === 'cleared') {
      return jsonResponse({ draft: null });
    }

    let lines = [];
    let publishedResult = null;
    let options = {};
    try {
      const stored = JSON.parse(row.lines_json || '[]');
      lines = Array.isArray(stored) ? stored : stored?.lines;
      if (stored && !Array.isArray(stored)) {
        options = {
          presetTag: stored.presetTag,
          autoMergeParagraphs: stored.autoMergeParagraphs,
          ...(typeof stored.autoMergeNonAdjacent === 'boolean'
            ? { autoMergeNonAdjacent: stored.autoMergeNonAdjacent }
            : {}),
        };
      }
    } catch {
      lines = [];
    }
    try {
      publishedResult = row.published_json ? JSON.parse(row.published_json) : null;
    } catch {
      publishedResult = null;
    }

    return jsonResponse({
      draft: {
        step: ['compose', 'tag', 'published'].includes(row.step) ? row.step : 'compose',
        ...options,
        rawText: String(row.raw_text || ''),
        lines: Array.isArray(lines) ? lines : [],
        activeBatchId: row.active_batch_id || null,
        replyToNoteId: row.reply_to_note_id ? Number(row.reply_to_note_id) : null,
        publishedResult,
        updatedAt: Number(row.updated_at || 0),
      },
    });
  } catch (err) {
    logServerError('api/draft:GET', err);
    return jsonResponse({ error: '读取云端草稿失败' }, 500);
  }
}

// updated_at is the compare-and-swap revision, including for legacy draft rows.
export async function storeDraftRevision(db, authorId, draft, expected) {
  const data = [draft.step, draft.rawText, JSON.stringify({
    lines: draft.lines,
    presetTag: draft.presetTag,
    autoMergeParagraphs: draft.autoMergeParagraphs,
    autoMergeNonAdjacent: draft.autoMergeNonAdjacent === true,
  }), draft.activeBatchId ?? null, draft.replyToNoteId ?? null, draft.publishedJson ?? null];
  const next = Math.max(Date.now(), expected + 1);
  const stmt = expected === 0
    ? db.prepare(`INSERT INTO drafts (step, raw_text, lines_json, active_batch_id, reply_to_note_id, published_json, updated_at, author_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(author_id) DO UPDATE SET
        step=excluded.step, raw_text=excluded.raw_text, lines_json=excluded.lines_json,
        active_batch_id=excluded.active_batch_id, reply_to_note_id=excluded.reply_to_note_id,
        published_json=excluded.published_json, updated_at=MAX(drafts.updated_at + 1, excluded.updated_at)
        WHERE drafts.step='cleared' RETURNING updated_at`)
        .bind(...data, next, authorId)
    : db.prepare(`UPDATE drafts SET step=?, raw_text=?, lines_json=?, active_batch_id=?, reply_to_note_id=?, published_json=?, updated_at=?
        WHERE author_id=? AND updated_at=? AND step!='cleared' RETURNING updated_at`).bind(...data, next, authorId, expected);
  const row = await stmt.first();
  return row ? Number(row.updated_at) : null;
}

export async function deleteDraftRevision(db, authorId, expected) {
  // Retain only the revision after clearing. A new draft cannot recycle a prior timestamp.
  const result = await db.prepare(`UPDATE drafts SET step='cleared', raw_text='', lines_json='[]',
    active_batch_id=NULL, reply_to_note_id=NULL, published_json=NULL, updated_at=updated_at+1
    WHERE author_id=? AND updated_at=? AND step!='cleared'`)
    .bind(authorId, expected).run();
  return Number(result.meta.changes) > 0;
}

function conflict() {
  return jsonResponse({ error: '云端草稿已更改，请先核对两份草稿', code: 'DRAFT_CONFLICT' }, 409);
}

async function unchangedLegacyRevision(db, authorId, draft) {
  const row = await db.prepare('SELECT * FROM drafts WHERE author_id = ?').bind(authorId).first();
  if (!row || row.step !== draft.step || row.raw_text !== draft.rawText ||
      row.active_batch_id !== draft.activeBatchId || row.reply_to_note_id !== draft.replyToNoteId ||
      row.published_json !== draft.publishedJson) return null;
  const stored = JSON.parse(row.lines_json);
  const lines = Array.isArray(stored) ? stored : stored.lines;
  if (!Array.isArray(lines) || lines.length !== draft.lines.length) return null;
  if (lines.some((line, i) => line.content !== draft.lines[i].content || line.tag !== draft.lines[i].tag)) return null;
  return Number(row.updated_at);
}

export async function onRequestPut(context) {
  const { request, env } = context;
  if (!env.DB) {
    return jsonResponse({ error: '尚未绑定 D1 数据库 (DB)' }, 500);
  }

  const auth = await authenticateRequest(request, env);
  if (!auth || (request.headers.has('X-Draft-Author') && request.headers.get('X-Draft-Author') !== auth.user.id)) {
    return jsonResponse({ error: '未登录或登录已过期' }, 401);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: '请求格式无效' }, 400);
  }

  const expected = body?.expectedRevision ?? 0;
  if (!Number.isSafeInteger(expected) || expected < 0) return jsonResponse({ error: '草稿版本无效' }, 400);
  const step = ['compose', 'tag', 'published'].includes(body?.step) ? body.step : 'compose';
  const rawText = typeof body?.rawText === 'string' ? body.rawText : '';
  if (Array.isArray(body?.lines) && (body.lines.length > 200 || body.lines.some(line =>
    typeof line?.content !== 'string' || line.content.length > 10000))) {
    return jsonResponse({ error: '草稿段落超过云端存储范围，已保留本机内容' }, 400);
  }
  const lines = Array.isArray(body?.lines)
    ? body.lines.map((item) => ({
        content: item.content,
        ...Object.fromEntries(['blockId', 'sectionId', 'noteId'].filter(k =>
          Number.isSafeInteger(item?.[k]) && item[k] >= (k === 'noteId' ? 1 : 0)).map(k => [k, item[k]])),
        tag: typeof item?.tag === 'string' ? item.tag.slice(0, 40) : '',
      }))
    : [];
  const activeBatchId =
    typeof body?.activeBatchId === 'string' && body.activeBatchId.trim()
      ? body.activeBatchId.trim().slice(0, 80)
      : null;
  const rawReplyId = Number.parseInt(String(body?.replyToNoteId || ''), 10);
  const replyToNoteId = Number.isFinite(rawReplyId) && rawReplyId > 0 ? rawReplyId : null;
  const publishedJson = body?.publishedResult ? JSON.stringify(body.publishedResult) : null;

  if (rawText.length > 100000) {
    return jsonResponse({ error: '草稿内容过长' }, 400);
  }

  try {
    await syncUserToDb(env.DB, auth.user);
    const draft = {
      step, rawText, lines, activeBatchId, replyToNoteId, publishedJson,
      presetTag: typeof body.presetTag === 'string' ? body.presetTag.slice(0, 40) : '',
      autoMergeParagraphs: body.autoMergeParagraphs === true,
      autoMergeNonAdjacent: body.autoMergeNonAdjacent === true,
    };
    let updatedAt = await storeDraftRevision(env.DB, auth.user.id, draft, expected);
    if (updatedAt === null && body.expectedRevision === undefined) {
      // Older installed notebooks sync before upgrading. A matching snapshot needs no write.
      updatedAt = await unchangedLegacyRevision(env.DB, auth.user.id, draft);
    }
    return updatedAt === null ? conflict() : jsonResponse({ ok: true, updatedAt });
  } catch (err) {
    logServerError('api/draft:PUT', err);
    return jsonResponse({ error: '云端草稿保存失败' }, 500);
  }
}

export async function onRequestDelete(context) {
  const { request, env } = context;
  if (!env.DB) {
    return jsonResponse({ error: '尚未绑定 D1 数据库 (DB)' }, 500);
  }

  const auth = await authenticateRequest(request, env);
  if (!auth || (request.headers.has('X-Draft-Author') && request.headers.get('X-Draft-Author') !== auth.user.id)) {
    return jsonResponse({ error: '未登录或登录已过期' }, 401);
  }

  try {
    const expected = Number(new URL(request.url).searchParams.get('revision'));
    if (!Number.isSafeInteger(expected) || expected <= 0) return conflict();
    if (!await deleteDraftRevision(env.DB, auth.user.id, expected)) return conflict();
    return jsonResponse({ ok: true });
  } catch (err) {
    logServerError('api/draft:DELETE', err);
    return jsonResponse({ error: '清空云端草稿失败' }, 500);
  }
}

import {
  authenticateRequest,
  jsonResponse,
  logServerError,
  resolveViewerScope,
} from '../../_lib/auth.js';
import {
  normalizeTags,
  resolveCanonicalTagName,
} from '../../_lib/db.js';
import { queryTagDetail } from '../../_lib/queries.js';

// Recheck visibility in the transaction. A missing destination makes the association
// fail its NOT NULL constraint, rolling back the whole move if the target changed.
const moveTargetId = `SELECT t.id FROM tags t JOIN tags src ON src.id = ?2
  WHERE LOWER(t.name) = LOWER(?1) AND (t.is_public = 0 OR src.is_public = 1 OR ?3 = 1)
  ORDER BY t.id LIMIT 1`;

function inheritedTagStatement(db, name, sourceId, creatorId, now) {
  return db.prepare(`INSERT INTO tags(name, creator_id, is_public, created_at)
    SELECT ?1, ?3, src.is_public, ?4 FROM tags src
    WHERE src.id = ?2 AND NOT EXISTS (SELECT 1 FROM tags WHERE LOWER(name) = LOWER(?1))`)
    .bind(name, sourceId, creatorId, now);
}

function decodeTagParam(raw) {
  try {
    return decodeURIComponent(raw || '').trim();
  } catch {
    return String(raw || '').trim();
  }
}

export async function onRequestGet(context) {
  const { request, env, params } = context;
  if (!env.DB) {
    return jsonResponse({ error: '尚未绑定 D1 数据库 (DB)' }, 500);
  }

  const tagName = decodeTagParam(params.tag);
  if (!tagName) {
    return jsonResponse({ error: '标签名不能为空' }, 400);
  }

  const url = new URL(request.url);
  const orderParam = (url.searchParams.get('order') || 'asc').toLowerCase();

  try {
    const scope = await resolveViewerScope(request, env);
    const detail = await queryTagDetail(env.DB, tagName, orderParam, {
      authorId: scope.authorId,
      publicOnly: scope.publicOnly,
      viewerUserId: scope.user?.id || null,
    });
    if (!detail.found) {
      return jsonResponse({ error: '未找到该标签', tag: tagName, notes: [] }, 404);
    }

    return jsonResponse({
      tag: detail.tag,
      order: detail.order,
      notes: detail.notes,
      isolated: Boolean(scope.authorId),
    });
  } catch (err) {
    logServerError('api/tags/[tag]:GET', err);
    return jsonResponse({ error: '读取内容失败' }, 500);
  }
}

export async function onRequestPut(context) {
  const { request, env, params } = context;
  if (!env.DB) {
    return jsonResponse({ error: '尚未绑定 D1 数据库 (DB)' }, 500);
  }

  const auth = await authenticateRequest(request, env);
  if (!auth) {
    return jsonResponse({ error: '未登录或登录已过期' }, 401);
  }

  const sourceParam = decodeTagParam(params.tag);
  if (!sourceParam) {
    return jsonResponse({ error: '源标签名不能为空' }, 400);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: '请求格式无效' }, 400);
  }

  const action = String(body?.action || '').trim().toLowerCase();
  if (!['rename', 'merge', 'split', 'visibility'].includes(action)) {
    return jsonResponse({ error: '不支持的操作类型' }, 400);
  }

  if (action === 'visibility') {
    if (typeof body?.isPublic !== 'boolean') {
      return jsonResponse({ error: '缺少有效的公开状态参数' }, 400);
    }
    try {
      const sourceTag = await resolveCanonicalTagName(env.DB, sourceParam);
      if (!sourceTag) {
        return jsonResponse({ error: '未找到该主题标签' }, 404);
      }
      const isAdmin = auth.user.role === 'admin';
      const isCreator = Boolean(sourceTag.creatorId && sourceTag.creatorId === auth.user.id);
      if (!isCreator && !isAdmin) {
        return jsonResponse({ error: '只有该标签的创建者或管理员可以修改广场显示设置' }, 403);
      }
      await env.DB.prepare('UPDATE tags SET is_public = ?1 WHERE id = ?2')
        .bind(body.isPublic ? 1 : 0, sourceTag.id)
        .run();
      return jsonResponse({
        ok: true,
        action: 'visibility',
        tag: sourceTag.name,
        isPublic: body.isPublic,
      });
    } catch (err) {
      logServerError('api/tags/[tag]:visibility', err);
      return jsonResponse({ error: '更新广场显示设置失败' }, 500);
    }
  }

  const cleanedTargets = normalizeTags([typeof body?.targetTag === 'string' ? body.targetTag : '']);
  const targetTagInput = cleanedTargets[0] || '';
  if (!targetTagInput) {
    return jsonResponse({ error: '请填写有效的目标标签名称（1-40 字）' }, 400);
  }

  try {
    const sourceTag = await resolveCanonicalTagName(env.DB, sourceParam);
    if (!sourceTag) {
      return jsonResponse({ error: '未找到该主题标签' }, 404);
    }

    const { results: tagNotes } = await env.DB.prepare(
      `SELECT n.id, n.author_id
       FROM notes n
       JOIN note_tags nt ON nt.note_id = n.id
       WHERE nt.tag_id = ?1`
    )
      .bind(sourceTag.id)
      .all();

    const allRows = tagNotes || [];
    const now = Date.now();
    const isAdmin = auth.user.role === 'admin';

    if (action === 'rename' || action === 'merge') {
      const hasOtherAuthor = allRows.some((r) => r.author_id !== auth.user.id);
      if (hasOtherAuthor && !isAdmin) {
        return jsonResponse({ error: '该主题包含其他作者的思考，仅管理员可重命名或合并' }, 403);
      }

      if (action === 'merge' && targetTagInput.toLowerCase() === sourceTag.name.toLowerCase()) {
        return jsonResponse({ error: '目标标签不能与当前标签相同' }, 400);
      }

      if (action === 'rename' && targetTagInput === sourceTag.name) {
        return jsonResponse({
          ok: true,
          action: 'rename',
          sourceTag: sourceTag.name,
          targetTag: sourceTag.name,
          movedCount: 0,
          sourceRemainingCount: allRows.length,
        });
      }

      // Case-only rename (e.g. ai -> AI)
      if (action === 'rename' && targetTagInput.toLowerCase() === sourceTag.name.toLowerCase()) {
        await env.DB.prepare('UPDATE tags SET name = ?1 WHERE id = ?2')
          .bind(targetTagInput, sourceTag.id)
          .run();
        return jsonResponse({
          ok: true,
          action: 'rename',
          sourceTag: sourceTag.name,
          targetTag: targetTagInput,
          movedCount: allRows.length,
          sourceRemainingCount: 0,
        });
      }

      const existingTarget = await resolveCanonicalTagName(env.DB, targetTagInput);

      // Pure rename to a brand-new tag name
      if (action === 'rename' && !existingTarget) {
        await env.DB.prepare('UPDATE tags SET name = ?1 WHERE id = ?2')
          .bind(targetTagInput, sourceTag.id)
          .run();
        return jsonResponse({
          ok: true,
          action: 'rename',
          sourceTag: sourceTag.name,
          targetTag: targetTagInput,
          movedCount: allRows.length,
          sourceRemainingCount: 0,
        });
      }

      // Merge into existing tag (or create target tag if action === 'merge' and target doesn't exist yet)
      let targetRow = existingTarget;
      if (targetRow && !isAdmin) {
        const targetOtherAuthor = await env.DB.prepare(
          `SELECT 1 AS hit
           FROM note_tags nt
           JOIN notes n ON n.id = nt.note_id
           WHERE nt.tag_id = ?1 AND n.author_id != ?2
           LIMIT 1`
        )
          .bind(targetRow.id, auth.user.id)
          .first();
        if (targetOtherAuthor?.hit || (targetRow.creatorId && targetRow.creatorId !== auth.user.id)) {
          return jsonResponse({ error: '目标主题归属其他作者，仅管理员可并入' }, 403);
        }
      }
      if (targetRow && !sourceTag.isPublic && targetRow.isPublic && !body?.confirmPublicize) {
        return jsonResponse(
          {
            error: `目标主题「${targetRow.name}」在广场公开显示，并入后当前私密笔记也将公开，请确认后再合并`,
            code: 'PRIVATE_INTO_PUBLIC',
          },
          409
        );
      }

      const stmts = [];
      if (!targetRow) {
        stmts.push(inheritedTagStatement(env.DB, targetTagInput, sourceTag.id, auth.user.id, now));
      }

      const targetLookupName = targetRow ? targetRow.name : targetTagInput;
      stmts.push(
        env.DB.prepare(
          `INSERT INTO note_tags (note_id, tag_id)
           SELECT note_id, (${moveTargetId}) FROM note_tags WHERE tag_id = ?2
           ON CONFLICT(note_id, tag_id) DO NOTHING`
        ).bind(targetLookupName, sourceTag.id, body.confirmPublicize === true ? 1 : 0)
      );
      stmts.push(env.DB.prepare('DELETE FROM note_tags WHERE tag_id = ?1').bind(sourceTag.id));
      stmts.push(
        env.DB.prepare('DELETE FROM tags WHERE id NOT IN (SELECT DISTINCT tag_id FROM note_tags)')
      );

      await env.DB.batch(stmts);

      return jsonResponse({
        ok: true,
        action: existingTarget ? 'merge' : action,
        sourceTag: sourceTag.name,
        targetTag: targetLookupName,
        movedCount: allRows.length,
        sourceRemainingCount: 0,
      });
    }

    // action === 'split'
    if (targetTagInput.toLowerCase() === sourceTag.name.toLowerCase()) {
      return jsonResponse({ error: '拆分目标标签不能与当前标签相同' }, 400);
    }

    const rawNoteIds = Array.isArray(body?.noteIds) ? body.noteIds : [];
    const uniqueIds = Array.from(
      new Set(
        rawNoteIds
          .map((id) => Number.parseInt(String(id), 10))
          .filter((id) => Number.isFinite(id) && id > 0)
      )
    );
    if (!uniqueIds.length) {
      return jsonResponse({ error: '请先选择至少一段要拆分的思考' }, 400);
    }

    const rowMap = new Map(allRows.map((r) => [Number(r.id), r]));
    for (const id of uniqueIds) {
      const row = rowMap.get(id);
      if (!row) {
        return jsonResponse({ error: '选中的记录不属于当前主题' }, 400);
      }
      if (row.author_id !== auth.user.id && !isAdmin) {
        return jsonResponse({ error: '无权拆分其他作者的思考' }, 403);
      }
    }

    const existingTarget = await resolveCanonicalTagName(env.DB, targetTagInput);
    if (existingTarget && !isAdmin) {
      const targetOtherAuthor = await env.DB.prepare(
        `SELECT 1 AS hit
         FROM note_tags nt
         JOIN notes n ON n.id = nt.note_id
         WHERE nt.tag_id = ?1 AND n.author_id != ?2
         LIMIT 1`
      )
        .bind(existingTarget.id, auth.user.id)
        .first();
      if (
        targetOtherAuthor?.hit ||
        (existingTarget.creatorId && existingTarget.creatorId !== auth.user.id)
      ) {
        return jsonResponse({ error: '目标主题归属其他作者，仅管理员可拆入' }, 403);
      }
    }
    if (existingTarget && !sourceTag.isPublic && existingTarget.isPublic && !body?.confirmPublicize) {
      return jsonResponse(
        {
          error: `目标主题「${existingTarget.name}」在广场公开显示，拆入后选中私密笔记也将公开，请确认后再操作`,
          code: 'PRIVATE_INTO_PUBLIC',
        },
        409
      );
    }

    const targetName = existingTarget ? existingTarget.name : targetTagInput;
    const stmts = [];
    if (!existingTarget) {
      stmts.push(inheritedTagStatement(env.DB, targetName, sourceTag.id, auth.user.id, now));
    }

    // Chunked IN (...) statements prevent hitting D1 batch limits on large splits
    const CHUNK = 80;
    for (let i = 0; i < uniqueIds.length; i += CHUNK) {
      const chunk = uniqueIds.slice(i, i + CHUNK);
      const placeholders = chunk.map((_, i) => `?${i + 4}`).join(', ');
      stmts.push(
        env.DB.prepare(
          `INSERT INTO note_tags (note_id, tag_id)
           SELECT note_id, (${moveTargetId}) FROM note_tags
           WHERE tag_id = ?2 AND note_id IN (${placeholders})
           ON CONFLICT(note_id, tag_id) DO NOTHING`
        ).bind(targetName, sourceTag.id, body.confirmPublicize === true ? 1 : 0, ...chunk)
      );
      stmts.push(env.DB.prepare(
        `DELETE FROM note_tags WHERE tag_id = ? AND note_id IN (${chunk.map(() => '?').join(', ')})`
      ).bind(sourceTag.id, ...chunk));
    }

    stmts.push(
      env.DB.prepare('DELETE FROM tags WHERE id NOT IN (SELECT DISTINCT tag_id FROM note_tags)')
    );

    await env.DB.batch(stmts);

    const remainingCount = Math.max(0, allRows.length - uniqueIds.length);
    return jsonResponse({
      ok: true,
      action: 'split',
      sourceTag: sourceTag.name,
      targetTag: targetName,
      movedCount: uniqueIds.length,
      sourceRemainingCount: remainingCount,
    });
  } catch (err) {
    logServerError('api/tags/[tag]:PUT', err);
    return jsonResponse({ error: '标签操作失败' }, 500);
  }
}

#!/usr/bin/env node
/**
 * 「念」笔记 Markdown 备份工具
 *
 * - 首次运行（或传入 --full）：全量拉取 D1 中所有笔记，按「每个标签一个 .md 文档」生成备份，
 *   每条以日期时间为二级标题（## YYYY-MM-DD HH:mm:ss），按时间升序排列（最早在第一条）。
 * - 后续运行（默认增量模式）：仅向 D1 查询轻量元数据索引（不含正文 content），
 *   与 backups/.backup-state.json 对比差异，只拉取新增/修改/迁移的笔记正文，
 *   并直接原位修改受影响的 .md 文件，未变更的标签文件完全不读取正文、不改写磁盘。
 *
 * 用法：
 *   node scripts/backup-notes.mjs            # 自动：首次全量，后续增量
 *   node scripts/backup-notes.mjs --full     # 强制全量重建
 *   node scripts/backup-notes.mjs --dry-run  # 仅预览变更，不写入文件
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { SITE_CONFIG } from '../functions/_lib/site-config.js';

const ROOT = process.cwd();
const BACKUP_DIR = path.join(ROOT, 'backups');
const STATE_FILE = path.join(BACKUP_DIR, '.backup-state.json');
const RENAME_LOG_FILENAME = '_标签改名记录.md';
const RENAME_LOG_FILE = path.join(BACKUP_DIR, RENAME_LOG_FILENAME);
const DB_NAME = SITE_CONFIG.database.name;
const TZ_OFFSET_MINUTES = SITE_CONFIG.timezone.offsetMinutes;
const TZ_OFFSET_MS = SITE_CONFIG.timezone.offsetMs;
const TZ_IANA = SITE_CONFIG.timezone.iana;
const TZ_ISO_SUFFIX = (() => {
  const sign = TZ_OFFSET_MINUTES >= 0 ? '+' : '-';
  const abs = Math.abs(TZ_OFFSET_MINUTES);
  const hh = String(Math.floor(abs / 60)).padStart(2, '0');
  const mm = String(abs % 60).padStart(2, '0');
  return `${sign}${hh}:${mm}`;
})();
const TZ_UTC_LABEL = `UTC${TZ_OFFSET_MINUTES >= 0 ? '+' : '-'}${
  Math.abs(TZ_OFFSET_MINUTES) % 60 === 0
    ? String(Math.floor(Math.abs(TZ_OFFSET_MINUTES) / 60))
    : `${Math.floor(Math.abs(TZ_OFFSET_MINUTES) / 60)}:${String(Math.abs(TZ_OFFSET_MINUTES) % 60).padStart(2, '0')}`
}`;
const UNTAGGED_KEY = 'untagged';
const UNTAGGED_NAME = '未分类';

const args = new Set(process.argv.slice(2));
const FORCE_FULL = args.has('--full');
const DRY_RUN = args.has('--dry-run');

function formatDateTimeCN(ms) {
  const num = Number(ms);
  if (!Number.isFinite(num)) return '1970-01-01 00:00:00';
  const shifted = new Date(num + TZ_OFFSET_MS);
  if (Number.isNaN(shifted.getTime())) return '1970-01-01 00:00:00';
  return shifted.toISOString().replace('T', ' ').slice(0, 19);
}

function formatIsoCN(date = new Date()) {
  const shifted = new Date(date.getTime() + TZ_OFFSET_MS);
  return `${shifted.toISOString().slice(0, 19)}${TZ_ISO_SUFFIX}`;
}

function sanitizeFileBase(tagName) {
  // Replace characters forbidden in Windows/macOS/Linux filenames
  const cleaned = String(tagName || '')
    .trim()
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/[. ]+$/g, '')
    .trim();
  return cleaned || '未命名标签';
}

function allocateFileName(tagKey, tagName, usedLowerFiles, preferredFile = null) {
  const base = sanitizeFileBase(tagName);
  const ideal = `${base}.md`;

  // Keep existing filename if it still matches ideal and doesn't collide
  if (preferredFile && preferredFile.toLowerCase() === ideal.toLowerCase()) {
    if (!usedLowerFiles.has(preferredFile.toLowerCase())) {
      usedLowerFiles.add(preferredFile.toLowerCase());
      return preferredFile;
    }
  }

  if (!usedLowerFiles.has(ideal.toLowerCase())) {
    usedLowerFiles.add(ideal.toLowerCase());
    return ideal;
  }

  // Fallback suffix on case-insensitive collision (e.g. Windows NTFS)
  let candidate = `${base}_${tagKey}.md`;
  let counter = 2;
  while (usedLowerFiles.has(candidate.toLowerCase())) {
    candidate = `${base}_${tagKey}_${counter}.md`;
    counter += 1;
  }
  usedLowerFiles.add(candidate.toLowerCase());
  return candidate;
}

function resolveNpxInvocation(extraArgs) {
  if (process.platform === 'win32') {
    const npxCli = path.join(
      path.dirname(process.execPath),
      'node_modules',
      'npm',
      'bin',
      'npx-cli.js'
    );
    if (fs.existsSync(npxCli)) {
      return { cmd: process.execPath, args: [npxCli, ...extraArgs], shell: false };
    }
    return { cmd: 'npx.cmd', args: extraArgs, shell: true };
  }
  return { cmd: 'npx', args: extraArgs, shell: false };
}

function parseWranglerJson(rawOutput) {
  const text = String(rawOutput || '').trim();
  try {
    return JSON.parse(text);
  } catch {
    // Strip any non-JSON status lines emitted before the JSON array/object
    const idx = text.search(/(?:^|\r?\n)\s*[\[{]/);
    if (idx >= 0) {
      return JSON.parse(text.slice(idx).trim());
    }
    throw new Error(`Invalid JSON output from wrangler: ${text.slice(0, 300)}`);
  }
}

function runD1Sql(sql, maxAttempts = 5) {
  const singleLineSql = String(sql || '')
    .replace(/\s+/g, ' ')
    .trim();

  const wranglerArgs = [
    '--yes',
    'wrangler',
    'd1',
    'execute',
    DB_NAME,
    '--remote',
    '--json',
    '--yes',
    '--command',
    singleLineSql,
  ];
  const inv = resolveNpxInvocation(wranglerArgs);

  let lastError = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const stdout = execFileSync(inv.cmd, inv.args, {
        cwd: ROOT,
        shell: inv.shell,
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: {
          ...process.env,
          NODE_OPTIONS: [process.env.NODE_OPTIONS, '--dns-result-order=ipv4first']
            .filter(Boolean)
            .join(' '),
        },
      });

      const parsed = parseWranglerJson(stdout);
      if (!Array.isArray(parsed) || parsed.length !== (singleLineSql.match(/;/g) || []).length ||
          parsed.some(result => result?.success !== true || !Array.isArray(result.results))) {
        const errText = parsed?.error?.text || JSON.stringify(parsed).slice(0, 300);
        throw new Error(`Wrangler D1 返回错误: ${errText}`);
      }
      return parsed;
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts) {
        // Non-busy synchronous sleep before retry
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, attempt * 1500);
      }
    }
  }
  const stderr = lastError?.stderr ? String(lastError.stderr) : '';
  const stdout = lastError?.stdout ? String(lastError.stdout) : '';
  throw new Error(
    `D1 查询失败（已重试 ${maxAttempts} 次）: ${lastError?.message || lastError}\n${stderr || stdout}`
  );
}

function parseTagIdsCsv(raw) {
  if (!raw) return [];
  const ids = String(raw)
    .split(',')
    .map((s) => Number.parseInt(s.trim(), 10))
    .filter((n) => Number.isFinite(n) && n > 0);
  return Array.from(new Set(ids)).sort((a, b) => a - b);
}

function renderNoteBlock(note) {
  const heading = `## ${formatDateTimeCN(note.createdAt)}`;
  const marker = note.isStarred
    ? `<!-- note:id=${note.id} starred=1 -->`
    : `<!-- note:id=${note.id} -->`;
  const cleanContent = String(note.content || '')
    .replace(/\r\n?/g, '\n')
    .trim();
  const starMark = note.isStarred ? ' ★' : '';
  const authorLine = `— ${note.authorName || '作者'}${starMark}`;
  return `${heading}\n\n${marker}\n\n${cleanContent}\n\n${authorLine}`;
}

function renderTagHeader(tagMeta) {
  const idToken = tagMeta.id === null || tagMeta.id === undefined ? UNTAGGED_KEY : String(tagMeta.id);
  const lines = [`# ${tagMeta.name}`, '', `<!-- tag:id=${idToken} -->`];
  const history = Array.isArray(tagMeta.renameHistory) ? tagMeta.renameHistory : [];
  if (history.length > 0) {
    lines.push('');
    lines.push('> 改名记录：');
    for (const h of history) {
      lines.push(`> - ${h.at}：\`${h.from}\` → \`${h.to}\``);
    }
  }
  return lines.join('\n');
}

function renderTagDocument(tagMeta, orderedBlocks) {
  return `${renderTagHeader(tagMeta)}\n\n${orderedBlocks.join('\n\n---\n\n')}\n`;
}

function escapeMdTableCell(value) {
  return String(value ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

function renderRenameLogDocument(events) {
  const rows = events.map(
    (e) =>
      `| ${escapeMdTableCell(e.at)} | ${e.tagId ?? UNTAGGED_KEY} | ${escapeMdTableCell(e.from)} | ${escapeMdTableCell(e.to)} | \`${escapeMdTableCell(e.fromFile)}\` → \`${escapeMdTableCell(e.toFile)}\` |`
  );
  return [
    '# 标签改名记录',
    '',
    '记录增量备份检测到的标签重命名历史（通过数据库唯一 `tag.id` 追踪）。',
    '',
    `| 同步记录时间（${TZ_UTC_LABEL}） | 标签 ID | 原标签名 | 新标签名 | 文件变更 |`,
    '| --- | --- | --- | --- | --- |',
    ...rows,
    '',
  ].join('\n');
}

/**
 * Parses an existing tag Markdown document into a Map<noteId, blockText>
 * anchored by our `## YYYY-MM-DD HH:mm:ss\n\n<!-- note:id=N -->` headers.
 */
function parseExistingTagFile(filePath) {
  const blocks = new Map();
  if (!fs.existsSync(filePath)) return blocks;

  const raw = fs.readFileSync(filePath, 'utf8').replace(/\r\n?/g, '\n');
  const headerRe = /^## \d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\n\n<!-- note:id=(\d+)(?: starred=1)? -->$/gm;
  const matches = [];
  let m;
  while ((m = headerRe.exec(raw)) !== null) {
    matches.push({
      id: Number.parseInt(m[1], 10),
      index: m.index,
    });
  }

  for (let i = 0; i < matches.length; i += 1) {
    const start = matches[i].index;
    const end = i + 1 < matches.length ? matches[i + 1].index : raw.length;
    let slice = raw.slice(start, end).trim();
    // Strip trailing entry separator `---` between entries
    if (i + 1 < matches.length) {
      slice = slice.replace(/\n+---\s*$/, '').trim();
    }
    blocks.set(matches[i].id, slice);
  }

  return blocks;
}

export function loadState() {
  if (!fs.existsSync(STATE_FILE)) {
    if (fs.existsSync(BACKUP_DIR) && fs.readdirSync(BACKUP_DIR).some(name => name.endsWith('.md'))) {
      throw new Error('备份状态文件缺失，已保留现有文档。请恢复状态或明确指定 --full。');
    }
    return null;
  }
  try {
    const data = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    if (!data || data.version !== 1 || data.database !== DB_NAME ||
        !data.notes || typeof data.notes !== 'object' || Array.isArray(data.notes) ||
        !data.tags || typeof data.tags !== 'object' || Array.isArray(data.tags) ||
        data.totalNotes !== Object.keys(data.notes).length ||
        data.totalTags !== Object.keys(data.tags).length ||
        !Object.values(data.tags).every(tag => validDocName(tag?.file))) {
      throw new Error('无效的索引或文档名');
    }
    return data;
  } catch (err) {
    throw new Error('无法读取备份状态，已保留现有文档：' + err.message);
  }
}

function validDocName(name) {
  return typeof name === 'string' && name.endsWith('.md') && !/[\\/]/.test(name) && path.basename(name) === name;
}

const JOURNAL = path.join(BACKUP_DIR, '.backup-pending.json');

function removeFileIfExists(file) {
  try {
    fs.unlinkSync(file);
  } catch (err) {
    if (err?.code !== 'ENOENT') throw err;
  }
}

function atomicWrite(file, data) {
  const temp = file + '.' + randomUUID() + '.tmp';
  let renamed = false;
  try {
    fs.writeFileSync(temp, data, {encoding:'utf8', flag:'wx'});
    fs.renameSync(temp, file);
    renamed = true;
  } finally {
    if (!renamed) removeFileIfExists(temp);
  }
}

function applyBackup(plan) {
  const targetNames = new Set(Object.values(plan.state.tags).map(t => t.file.toLowerCase()));
  for (const [name, text] of plan.documents) {
    if (!validDocName(name)) throw new Error('备份文档名无效');
    atomicWrite(path.join(BACKUP_DIR, name), text);
  }
  for (const name of plan.obsolete) {
    if (!validDocName(name) || name.toLowerCase() === RENAME_LOG_FILENAME.toLowerCase()) continue;
    if (!targetNames.has(name.toLowerCase())) removeFileIfExists(path.join(BACKUP_DIR, name));
  }
  atomicWrite(STATE_FILE, JSON.stringify(plan.state, null, 2) + '\n');
  removeFileIfExists(JOURNAL);
}

function commitBackup(documents, obsolete, state) {
  if (DRY_RUN) return;
  fs.mkdirSync(BACKUP_DIR, {recursive:true});
  // Keep the complete proposed change until every file and the final checkpoint have landed.
  const plan = {documents:[...documents], obsolete:[...obsolete], state};
  atomicWrite(JOURNAL, JSON.stringify(plan));
  applyBackup(plan);
}

function fetchNotesByIds(ids) {
  const map = new Map();
  const uniqueIds = Array.from(new Set(ids.map((id) => Number(id)).filter((n) => n > 0))).sort(
    (a, b) => a - b
  );
  if (!uniqueIds.length) return map;

  const CHUNK_SIZE = 100;
  for (let i = 0; i < uniqueIds.length; i += CHUNK_SIZE) {
    const chunk = uniqueIds.slice(i, i + CHUNK_SIZE);
    const sql = `
SELECT
  n.id,
  n.content,
  n.created_at,
  n.updated_at,
  n.author_id,
  n.reply_to_note_id,
  n.is_starred,
  n.starred_at,
  u.display_name AS author_name
FROM notes n
LEFT JOIN users u ON u.id = n.author_id
WHERE n.id IN (${chunk.join(', ')})
ORDER BY n.created_at ASC, n.id ASC;
`;
    const res = runD1Sql(sql);
    for (const row of res[0]?.results || []) {
      map.set(Number(row.id), {
        id: Number(row.id),
        content: row.content || '',
        createdAt: Number(row.created_at),
        updatedAt: Number(row.updated_at),
        authorId: row.author_id,
        authorName: row.author_name || '作者',
        replyToNoteId: row.reply_to_note_id ? Number(row.reply_to_note_id) : null,
        isStarred: Boolean(row.is_starred),
        starredAt: row.starred_at ? Number(row.starred_at) : null,
      });
    }
  }
  return map;
}

function fetchAllNotesFull() {
  const sql = `
SELECT id, name FROM tags ORDER BY id ASC;
SELECT id, display_name FROM users ORDER BY created_at ASC;
SELECT
  n.id,
  n.content,
  n.created_at,
  n.updated_at,
  n.author_id,
  n.reply_to_note_id,
  n.is_starred,
  n.starred_at,
  u.display_name AS author_name,
  GROUP_CONCAT(nt.tag_id) AS tag_ids
FROM notes n
LEFT JOIN users u ON u.id = n.author_id
LEFT JOIN note_tags nt ON nt.note_id = n.id
GROUP BY n.id
ORDER BY n.created_at ASC, n.id ASC;
`;
  const [tagsRes, usersRes, notesRes] = runD1Sql(sql);
  return {
    tags: tagsRes?.results || [],
    users: usersRes?.results || [],
    notes: notesRes?.results || [],
  };
}

function fetchMetadataIndex() {
  const sql = `
SELECT id, name FROM tags ORDER BY id ASC;
SELECT id, display_name FROM users ORDER BY created_at ASC;
SELECT
  n.id,
  n.created_at,
  n.updated_at,
  n.author_id,
  n.reply_to_note_id,
  n.is_starred,
  n.starred_at,
  GROUP_CONCAT(nt.tag_id) AS tag_ids
FROM notes n
LEFT JOIN note_tags nt ON nt.note_id = n.id
GROUP BY n.id
ORDER BY n.created_at ASC, n.id ASC;
`;
  const [tagsRes, usersRes, notesRes] = runD1Sql(sql);
  return {
    tags: tagsRes?.results || [],
    users: usersRes?.results || [],
    notes: notesRes?.results || [],
  };
}

function buildTagKeyListForNote(tagIds) {
  return tagIds.length ? tagIds.map((id) => String(id)) : [UNTAGGED_KEY];
}

function sortNoteMetasAsc(a, b) {
  if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
  return a.id - b.id;
}

function arraysEqual(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function runFullBackup(prevState = null, fetchFull = fetchAllNotesFull) {
  console.log('执行全量备份（首次初始化或 --full 模式）...');
  const { tags, notes } = fetchFull();
  const prevTags = prevState?.tags || {};
  const prevRenameLog = Array.isArray(prevState?.tagRenameHistory) ? prevState.tagRenameHistory : [];

  const tagNameByKey = new Map();
  for (const t of tags) {
    tagNameByKey.set(String(t.id), t.name);
  }

  const notesByTagKey = new Map();
  const stateNotes = {};

  for (const row of notes) {
    const tagIds = parseTagIdsCsv(row.tag_ids);
    const note = {
      id: Number(row.id),
      content: row.content || '',
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at),
      authorId: row.author_id,
      authorName: row.author_name || '作者',
      replyToNoteId: row.reply_to_note_id ? Number(row.reply_to_note_id) : null,
      isStarred: Boolean(row.is_starred),
      starredAt: row.starred_at ? Number(row.starred_at) : null,
      tagIds,
    };

    stateNotes[String(note.id)] = {
      id: note.id,
      authorId: note.authorId,
      authorName: note.authorName,
      createdAt: note.createdAt,
      updatedAt: note.updatedAt,
      replyToNoteId: note.replyToNoteId,
      isStarred: note.isStarred,
      starredAt: note.starredAt,
      tagIds: note.tagIds,
    };

    for (const tagKey of buildTagKeyListForNote(tagIds)) {
      if (tagKey === UNTAGGED_KEY && !tagNameByKey.has(UNTAGGED_KEY)) {
        tagNameByKey.set(UNTAGGED_KEY, UNTAGGED_NAME);
      }
      const list = notesByTagKey.get(tagKey) || [];
      list.push(note);
      notesByTagKey.set(tagKey, list);
    }
  }

  const documents = new Map();
  const obsolete = fs.existsSync(BACKUP_DIR) ? fs.readdirSync(BACKUP_DIR).filter(validDocName) : [];

  const usedLowerFiles = new Set([RENAME_LOG_FILENAME.toLowerCase()]);
  const stateTags = {};

  // Deterministic order by numeric tag id
  const sortedTagKeys = Array.from(notesByTagKey.keys()).sort((a, b) => {
    if (a === UNTAGGED_KEY) return 1;
    if (b === UNTAGGED_KEY) return -1;
    return Number(a) - Number(b);
  });

  for (const tagKey of sortedTagKeys) {
    const tagNotes = notesByTagKey.get(tagKey) || [];
    if (!tagNotes.length) continue;
    tagNotes.sort(sortNoteMetasAsc);

    const tagName = tagNameByKey.get(tagKey) || UNTAGGED_NAME;
    const fileName = allocateFileName(tagKey, tagName, usedLowerFiles);
    const existingHistory = Array.isArray(prevTags[tagKey]?.renameHistory)
      ? prevTags[tagKey].renameHistory
      : [];
    const tagMeta = {
      id: tagKey === UNTAGGED_KEY ? null : Number(tagKey),
      name: tagName,
      file: fileName,
      renameHistory: existingHistory,
    };
    stateTags[tagKey] = tagMeta;

    const blocks = tagNotes.map((n) => renderNoteBlock(n));
    const doc = renderTagDocument(tagMeta, blocks);

    documents.set(fileName, doc);
  }

  const nextState = {
    version: 1,
    database: DB_NAME,
    timezone: TZ_IANA,
    lastBackupAt: formatIsoCN(),
    lastBackupMode: 'full',
    totalNotes: Object.keys(stateNotes).length,
    totalTags: Object.keys(stateTags).length,
    tagRenameHistory: prevRenameLog,
    tags: stateTags,
    notes: stateNotes,
  };

  documents.set(RENAME_LOG_FILENAME, renderRenameLogDocument(prevRenameLog));
  commitBackup(documents, obsolete, nextState);

  console.log(
    `${DRY_RUN ? '[DRY-RUN] ' : ''}全量备份完成：共 ${nextState.totalTags} 个标签文档，${nextState.totalNotes} 条笔记，输出目录 ${BACKUP_DIR}`
  );
  return nextState;
}

export function runIncrementalBackup(prevState, fetchIndex = fetchMetadataIndex) {
  console.log('执行增量备份：拉取轻量元数据索引并比对差异...');
  const { tags, users, notes } = fetchIndex();

  const userNameById = new Map();
  for (const u of users) {
    userNameById.set(u.id, u.display_name || '作者');
  }

  const liveTagNameByKey = new Map();
  for (const t of tags) {
    liveTagNameByKey.set(String(t.id), t.name);
  }

  const liveNotesById = new Map();
  const liveNotesByTagKey = new Map();

  for (const row of notes) {
    const tagIds = parseTagIdsCsv(row.tag_ids);
    const meta = {
      id: Number(row.id),
      authorId: row.author_id,
      authorName: userNameById.get(row.author_id) || '作者',
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at),
      replyToNoteId: row.reply_to_note_id ? Number(row.reply_to_note_id) : null,
      isStarred: Boolean(row.is_starred),
      starredAt: row.starred_at ? Number(row.starred_at) : null,
      tagIds,
    };
    liveNotesById.set(meta.id, meta);

    for (const tagKey of buildTagKeyListForNote(tagIds)) {
      if (tagKey === UNTAGGED_KEY && !liveTagNameByKey.has(UNTAGGED_KEY)) {
        liveTagNameByKey.set(UNTAGGED_KEY, UNTAGGED_NAME);
      }
      const list = liveNotesByTagKey.get(tagKey) || [];
      list.push(meta);
      liveNotesByTagKey.set(tagKey, list);
    }
  }

  const prevNotes = prevState.notes || {};
  const prevTags = prevState.tags || {};

  const addedNoteIds = [];
  const editedNoteIds = [];
  const deletedNoteIds = [];
  const movedNoteIds = [];
  const affectedTagKeys = new Set();
  const toFetchNoteIds = new Set();

  // 1. Detect added, edited, and retagged notes
  for (const [id, live] of liveNotesById.entries()) {
    const prev = prevNotes[String(id)];
    const liveTagKeys = buildTagKeyListForNote(live.tagIds);

    if (!prev) {
      addedNoteIds.push(id);
      toFetchNoteIds.add(id);
      for (const tk of liveTagKeys) affectedTagKeys.add(tk);
      continue;
    }

    const prevTagKeys = buildTagKeyListForNote(prev.tagIds || []);
    const contentOrMetaChanged =
      Number(prev.updatedAt) !== live.updatedAt ||
      Number(prev.createdAt) !== live.createdAt ||
      prev.authorId !== live.authorId ||
      prev.authorName !== live.authorName ||
      (prev.replyToNoteId ?? null) !== live.replyToNoteId ||
      Boolean(prev.isStarred) !== Boolean(live.isStarred);

    const tagsChanged = !arraysEqual(prevTagKeys, liveTagKeys);

    if (contentOrMetaChanged) {
      editedNoteIds.push(id);
      toFetchNoteIds.add(id);
      for (const tk of liveTagKeys) affectedTagKeys.add(tk);
      for (const tk of prevTagKeys) affectedTagKeys.add(tk);
    } else if (tagsChanged) {
      movedNoteIds.push(id);
      toFetchNoteIds.add(id);
      for (const tk of liveTagKeys) affectedTagKeys.add(tk);
      for (const tk of prevTagKeys) affectedTagKeys.add(tk);
    }
  }

  // 2. Detect deleted notes
  for (const [idStr, prev] of Object.entries(prevNotes)) {
    const id = Number(idStr);
    if (!liveNotesById.has(id)) {
      deletedNoteIds.push(id);
      const prevTagKeys = buildTagKeyListForNote(prev.tagIds || []);
      for (const tk of prevTagKeys) affectedTagKeys.add(tk);
    }
  }

  // 3. Allocate filenames for all active live tags (preserving existing filenames where possible)
  const usedLowerFiles = new Set([RENAME_LOG_FILENAME.toLowerCase()]);
  const nextTags = {};
  const nowDate = new Date();
  const nowDisplay = formatDateTimeCN(nowDate.getTime());
  const nowIso = formatIsoCN(nowDate);
  const activeTagKeys = Array.from(liveNotesByTagKey.keys()).sort((a, b) => {
    if (a === UNTAGGED_KEY) return 1;
    if (b === UNTAGGED_KEY) return -1;
    return Number(a) - Number(b);
  });

  // First pass: preserve unchanged tag filenames so no unrelated file shifts
  for (const tagKey of activeTagKeys) {
    const liveName = liveTagNameByKey.get(tagKey) || UNTAGGED_NAME;
    const prevTag = prevTags[tagKey];
    if (prevTag && prevTag.name === liveName && prevTag.file) {
      const ideal = `${sanitizeFileBase(liveName)}.md`;
      if (prevTag.file.toLowerCase() === ideal.toLowerCase()) {
        usedLowerFiles.add(prevTag.file.toLowerCase());
        nextTags[tagKey] = {
          id: tagKey === UNTAGGED_KEY ? null : Number(tagKey),
          name: liveName,
          file: prevTag.file,
          renameHistory: Array.isArray(prevTag.renameHistory) ? prevTag.renameHistory : [],
        };
      }
    }
  }

  // Second pass: allocate new or renamed tags
  const renamedTags = [];
  const newRenameEvents = [];
  for (const tagKey of activeTagKeys) {
    if (nextTags[tagKey]) continue;
    const liveName = liveTagNameByKey.get(tagKey) || UNTAGGED_NAME;
    const prevTag = prevTags[tagKey];
    const fileName = allocateFileName(tagKey, liveName, usedLowerFiles, prevTag?.file || null);
    const prevHistory = Array.isArray(prevTag?.renameHistory) ? prevTag.renameHistory : [];
    const nextHistory = [...prevHistory];

    if (prevTag && prevTag.name !== liveName) {
      const event = {
        tagId: tagKey === UNTAGGED_KEY ? null : Number(tagKey),
        from: prevTag.name,
        to: liveName,
        fromFile: prevTag.file,
        toFile: fileName,
        at: nowDisplay,
        atIso: nowIso,
      };
      nextHistory.push({
        from: event.from,
        to: event.to,
        at: event.at,
        atIso: event.atIso,
      });
      newRenameEvents.push(event);
    }

    nextTags[tagKey] = {
      id: tagKey === UNTAGGED_KEY ? null : Number(tagKey),
      name: liveName,
      file: fileName,
      renameHistory: nextHistory,
    };

    if (prevTag && (prevTag.name !== liveName || prevTag.file !== fileName)) {
      renamedTags.push({
        tagKey,
        oldName: prevTag.name,
        newName: liveName,
        oldFile: prevTag.file,
        newFile: fileName,
      });
    }
  }

  // Detect removed/empty tags
  const removedTags = [];
  for (const [tagKey, prevTag] of Object.entries(prevTags)) {
    if (!nextTags[tagKey]) {
      removedTags.push({ tagKey, ...prevTag });
    }
  }

  // Verify expected files exist on disk; if a local file was deleted manually, restore ONLY that tag
  const missingLocalTags = [];
  for (const tagKey of activeTagKeys) {
    const prevTag = prevTags[tagKey];
    const expectedExistingFile = prevTag?.file;
    if (expectedExistingFile && !fs.existsSync(path.join(BACKUP_DIR, expectedExistingFile))) {
      missingLocalTags.push(tagKey);
      affectedTagKeys.add(tagKey);
      for (const noteMeta of liveNotesByTagKey.get(tagKey) || []) {
        toFetchNoteIds.add(noteMeta.id);
      }
    }
  }

  const hasAnyChange =
    addedNoteIds.length > 0 ||
    editedNoteIds.length > 0 ||
    deletedNoteIds.length > 0 ||
    movedNoteIds.length > 0 ||
    renamedTags.length > 0 ||
    removedTags.length > 0 ||
    missingLocalTags.length > 0;

  if (!hasAnyChange) {
    console.log(
      `无新增、修改、删除或标签变更（共 ${activeTagKeys.length} 个标签，${liveNotesById.size} 条笔记），跳过文件写入。`
    );
    return prevState;
  }

  // 4. Fetch ONLY the changed/new/moved notes' content from D1!
  const fetchedNotes = toFetchNoteIds.size > 0 ? fetchNotesByIds(Array.from(toFetchNoteIds)) : new Map();

  // 5. Handle pure renames (and prepare old file paths before patching)
  const renamedMap = new Map(renamedTags.map((r) => [r.tagKey, r]));
  const updatedFiles = [];
  const createdFiles = [];
  const deletedFiles = [];

  const documents = new Map();
  const obsolete = new Set([...removedTags.map(tag => tag.file), ...renamedTags.map(tag => tag.oldFile)]);
  deletedFiles.push(...removedTags.map(tag => tag.file));

  // Process tags that were renamed AND/OR had note changes
  const tagsToTouch = new Set([...affectedTagKeys, ...renamedTags.map((r) => r.tagKey)]);

  for (const tagKey of tagsToTouch) {
    const targetTag = nextTags[tagKey];
    if (!targetTag) continue; // Already removed above

    const prevTag = prevTags[tagKey];
    const renameInfo = renamedMap.get(tagKey);
    const readFileName = prevTag?.file || targetTag.file;
    const readPath = path.join(BACKUP_DIR, readFileName);
    const writePath = path.join(BACKUP_DIR, targetTag.file);

    const isBrandNewTag = !prevTag || !fs.existsSync(readPath);
    const liveTagNotes = (liveNotesByTagKey.get(tagKey) || []).slice().sort(sortNoteMetasAsc);

    // Parse existing blocks from this single tag file only
    const existingBlocks = parseExistingTagFile(readPath);

    // If any live note in this tag wasn't parsed (e.g., corrupted marker), fetch just those missing IDs
    const missingInFileIds = liveTagNotes
      .filter((m) => !fetchedNotes.has(m.id) && !existingBlocks.has(m.id))
      .map((m) => m.id);
    if (missingInFileIds.length > 0) {
      const extraFetched = fetchNotesByIds(missingInFileIds);
      for (const [k, v] of extraFetched.entries()) {
        fetchedNotes.set(k, v);
      }
    }

    const orderedBlocks = [];
    for (const meta of liveTagNotes) {
      if (fetchedNotes.has(meta.id)) {
        orderedBlocks.push(renderNoteBlock(fetchedNotes.get(meta.id)));
      } else if (existingBlocks.has(meta.id)) {
        orderedBlocks.push(existingBlocks.get(meta.id));
      }
    }

    const nextDoc = renderTagDocument(targetTag, orderedBlocks);
    if (orderedBlocks.length !== liveTagNotes.length) {
      throw new Error('备份过程中笔记发生变化，请重新运行增量备份');
    }
    documents.set(targetTag.file, nextDoc);

    if (isBrandNewTag) {
      createdFiles.push(targetTag.file);
    } else if (renameInfo) {
      updatedFiles.push(`${renameInfo.oldFile} -> ${targetTag.file}`);
    } else {
      updatedFiles.push(targetTag.file);
    }
  }

  // Persist updated state & rename history log
  const nextStateNotes = {};
  for (const [id, meta] of liveNotesById.entries()) {
    nextStateNotes[String(id)] = meta;
  }

  const prevGlobalRenameHistory = Array.isArray(prevState.tagRenameHistory)
    ? prevState.tagRenameHistory
    : [];
  const nextGlobalRenameHistory = [...prevGlobalRenameHistory, ...newRenameEvents];

  const nextState = {
    version: 1,
    database: DB_NAME,
    timezone: TZ_IANA,
    lastBackupAt: nowIso,
    lastBackupMode: 'incremental',
    totalNotes: liveNotesById.size,
    totalTags: Object.keys(nextTags).length,
    tagRenameHistory: nextGlobalRenameHistory,
    tags: nextTags,
    notes: nextStateNotes,
  };

  if (newRenameEvents.length) {
    documents.set(RENAME_LOG_FILENAME, renderRenameLogDocument(nextGlobalRenameHistory));
  }
  commitBackup(documents, obsolete, nextState);

  console.log(`${DRY_RUN ? '[DRY-RUN] ' : ''}增量备份完成：`);
  console.log(
    `  笔记变更：新增 ${addedNoteIds.length} 条，修改 ${editedNoteIds.length} 条，移动标签 ${movedNoteIds.length} 条，删除 ${deletedNoteIds.length} 条（仅拉取 ${fetchedNotes.size} 条正文）`
  );
  if (newRenameEvents.length) {
    console.log(
      `  标签改名 (${newRenameEvents.length})：${newRenameEvents
        .map((e) => `[#${e.tagId}] ${e.from} -> ${e.to}`)
        .join(', ')}（已记录至 ${RENAME_LOG_FILENAME} 及对应文档顶部）`
    );
  }
  if (createdFiles.length) console.log(`  新建标签文件 (${createdFiles.length})：${createdFiles.join(', ')}`);
  if (updatedFiles.length) console.log(`  原位更新文件 (${updatedFiles.length})：${updatedFiles.join(', ')}`);
  if (deletedFiles.length) console.log(`  移除空标签文件 (${deletedFiles.length})：${deletedFiles.join(', ')}`);
  console.log(`  当前总计：${nextState.totalTags} 个标签文档，${nextState.totalNotes} 条笔记`);
  return nextState;
}

export function recoverPendingBackup() {
  if (fs.existsSync(JOURNAL)) {
    if (DRY_RUN) throw new Error('检测到未完成的备份，请先运行增量备份以恢复');
    applyBackup(JSON.parse(fs.readFileSync(JOURNAL, 'utf8')));
  }
}

function main() {
  recoverPendingBackup();
  let prevState;
  try {
    prevState = loadState();
  } catch (err) {
    if (!FORCE_FULL) throw err;
    console.warn(err.message);
  }
  if (FORCE_FULL || !prevState) runFullBackup(prevState);
  else runIncrementalBackup(prevState);
}

function runExclusively() {
  if (DRY_RUN && !fs.existsSync(BACKUP_DIR)) return main();
  fs.mkdirSync(BACKUP_DIR, {recursive:true});
  // Each process owns a distinct claim. Once a claim exists, other runs cannot begin writing.
  const name = `.backup-lock-${process.pid}-${randomUUID()}`;
  const claim = path.join(BACKUP_DIR, name);
  fs.writeFileSync(claim, '', {flag:'wx'});
  try {
    for (const entry of fs.readdirSync(BACKUP_DIR)) {
      const match = /^\.backup-lock-(\d+)-[a-f0-9-]+$/.exec(entry);
      if (!match || entry === name) continue;
      try {
        process.kill(Number(match[1]), 0);
      } catch (err) {
        if (err.code === 'ESRCH') {
          removeFileIfExists(path.join(BACKUP_DIR, entry));
          continue;
        }
      }
      throw new Error('另一个增量备份进程仍在运行，请稍后重试');
    }
    main();
  } finally {
    removeFileIfExists(claim);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) runExclusively();

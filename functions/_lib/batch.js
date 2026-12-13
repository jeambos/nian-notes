import { normalizeNoteContent, normalizeTags } from './db.js';

/**
 * Validates and merges tagged lines according to the consecutive-same-tag rule:
 * - Each line must have non-empty content and exactly ONE valid tag.
 * - Any internal newlines/excess blank lines are normalized so stored content
 *   only ever uses `\n\n` for true paragraph breaks (never single `\n` or `\n{3,}`).
 * - Consecutive lines with the exact same tag are merged into a single entry (joined by \n\n),
 *   UNLESS the line carries `splitBefore: true` (from an explicit `---` divider).
 * - Switching to a different tag or crossing a `splitBefore` barrier starts a new entry.
 */
export function parseAndMergeBatchLines(rawLines) {
  if (!Array.isArray(rawLines) || rawLines.length === 0) {
    return { error: '请先写下至少一行内容' };
  }
  if (rawLines.length > 200) {
    return { error: '单次最多提交 200 行内容' };
  }

  const normalizedLines = [];

  for (let i = 0; i < rawLines.length; i++) {
    const item = rawLines[i];
    const content = normalizeNoteContent(typeof item?.content === 'string' ? item.content : '');
    const rawTag = typeof item?.tag === 'string' ? item.tag : '';
    const cleanedTags = normalizeTags([rawTag]);
    const tag = cleanedTags[0] || '';
    const splitBefore = Boolean(item?.splitBefore);

    if (!content) {
      return { error: `第 ${i + 1} 行内容为空` };
    }
    if (content.length > 10000) {
      return { error: `第 ${i + 1} 行内容过长` };
    }
    if (!tag) {
      return { error: `第 ${i + 1} 行尚未选择标签` };
    }

    if (item.noteId != null && (!Number.isSafeInteger(item.noteId) || item.noteId <= 0)) {
      return { error: '原记录编号无效' };
    }
    normalizedLines.push({ content, tag, splitBefore, noteId: item.noteId ?? null });
  }

  const mergedEntries = [];
  for (const line of normalizedLines) {
    const prev = mergedEntries[mergedEntries.length - 1];
    if (prev && !line.splitBefore && prev.tag.toLowerCase() === line.tag.toLowerCase()) {
      prev.lines.push(line.content);
      if (line.noteId) prev.noteIds.add(line.noteId);
    } else {
      mergedEntries.push({
        tag: line.tag,
        lines: [line.content],
        noteIds: new Set(line.noteId ? [line.noteId] : []),
      });
    }
  }

  return {
    lines: normalizedLines,
    entries: mergedEntries.map((entry) => ({
      tag: entry.tag,
      content: entry.lines.join('\n\n'),
      lineCount: entry.lines.length,
      noteIds: [...entry.noteIds],
    })),
  };
}

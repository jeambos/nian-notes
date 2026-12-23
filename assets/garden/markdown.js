import {
  DEFAULT_NINE_EMOJI_IDS,
  EMOJI_PRESET_CATALOG,
  renderPresetEmojiSvg,
} from './emoji-catalog.js';
import { SITE_CONFIG, SITE_TZ_OFFSET_MS } from './site-config.js';

/**
 * Minimal Markdown parser for Garden notes.
 * Intentionally supports ONLY:
 *   - `inline quote`  -> <span class="inline-quote">...</span> (uses reading font, not monospace)
 *   - ***bold italic*** -> <strong><em>...</em></strong>
 *   - **bold**        -> <strong>...</strong>
 *   - *italic*        -> <em>...</em>
 *   - #..###### headings -> bold-only <p><strong>...</strong></p> (no size or extra decoration)
 *   - `- ` unordered lists -> <ul class="md-list"><li>...</li></ul> (ordered `1.` lists ignored)
 *   - GFM pipe tables -> <div class="md-table-wrap"><table class="md-table">...</table></div>
 *   - blank lines / newlines -> block breaks
 *
 * Ordered lists, blockquotes, and fenced code blocks are intentionally ignored.
 */

export const EMOJI_STYLE = SITE_CONFIG.features?.emojiStyle || 'ink-wash';

const emojiOverrides = SITE_CONFIG.features?.emojiOverrides || {};
const customEmojiImages = SITE_CONFIG.features?.customEmojiImages || {};

export const ALL_EMOJIS = EMOJI_PRESET_CATALOG.map((preset) => {
  const ov = emojiOverrides[preset.id] || {};
  const customSrc = customEmojiImages[preset.id] || '';
  return {
    id: preset.id,
    group: preset.group,
    label: ov.label || preset.label,
    emoji: ov.emoji || preset.emoji,
    aliases: Array.isArray(ov.aliases) ? ov.aliases : preset.aliases || [],
    src: customSrc,
  };
});

export const ALL_EMOJIS_BY_ID = new Map(ALL_EMOJIS.map((item) => [item.id, item]));

export function getUserEmojiList(user = null) {
  const rawIds =
    Array.isArray(user?.emojiSlots) && user.emojiSlots.length
      ? user.emojiSlots
      : Array.isArray(SITE_CONFIG.features?.defaultEmojiSlots) &&
          SITE_CONFIG.features.defaultEmojiSlots.length
        ? SITE_CONFIG.features.defaultEmojiSlots
        : DEFAULT_NINE_EMOJI_IDS;
  const out = [];
  const seen = new Set();
  for (const id of rawIds) {
    if (seen.has(id)) continue;
    const item = ALL_EMOJIS_BY_ID.get(id);
    if (!item) continue;
    seen.add(id);
    out.push(item);
    if (out.length >= 9) break;
  }
  if (!out.length) {
    return DEFAULT_NINE_EMOJI_IDS.map((id) => ALL_EMOJIS_BY_ID.get(id)).filter(Boolean);
  }
  return out;
}

// Backwards-compatible default 9-emoji export
export const CUSTOM_EMOJIS = getUserEmojiList(null);

export function renderEmojiVisualHtml(
  item,
  { className = 'inline-emoji', styleOverride = '' } = {}
) {
  if (!item) return '';
  const style = styleOverride || EMOJI_STYLE;
  if (style === 'off' || style === 'native') {
    return `<span class="${className} inline-emoji--native" title="${escapeHtml(item.label)}">${escapeHtml(item.emoji)}</span>`;
  }
  if (item.src && style === 'custom') {
    return `<img class="${className}" src="${escapeHtml(item.src)}" alt="${escapeHtml(item.emoji)}" title="${escapeHtml(item.label)}" draggable="false" />`;
  }
  const svgStyle = style === 'ink-line' ? 'ink-line' : 'ink-wash';
  return renderPresetEmojiSvg(item.id, svgStyle, {
    className: `${className} inline-emoji--svg`,
    title: item.label,
  });
}

const CUSTOM_EMOJI_LOOKUP = new Map();
const CUSTOM_EMOJI_TOKENS = [];
function registerEmojiToken(rawToken, item) {
  const clean = String(rawToken || '').trim();
  if (!clean) return;
  const escaped = escapeHtml(clean);
  for (const key of [clean, escaped]) {
    if (key && !CUSTOM_EMOJI_LOOKUP.has(key)) {
      CUSTOM_EMOJI_LOOKUP.set(key, item);
      CUSTOM_EMOJI_TOKENS.push(key);
    }
  }
}
for (const item of ALL_EMOJIS) {
  if (item.emoji) registerEmojiToken(item.emoji, item);
  if (Array.isArray(item.aliases)) {
    for (const alias of item.aliases) {
      registerEmojiToken(alias, item);
    }
  }
}
CUSTOM_EMOJI_TOKENS.sort((a, b) => b.length - a.length);
const CUSTOM_EMOJI_REGEX = CUSTOM_EMOJI_TOKENS.length
  ? new RegExp(
      CUSTOM_EMOJI_TOKENS.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'),
      'g'
    )
  : null;

export function renderCustomEmojis(escapedHtml) {
  if (!escapedHtml) return '';
  if (EMOJI_STYLE === 'off' || EMOJI_STYLE === 'native' || !CUSTOM_EMOJI_REGEX) {
    return String(escapedHtml);
  }
  // Only replace text outside HTML tags so custom aliases can never corrupt markup or attributes
  return String(escapedHtml)
    .split(/(<[^>]+>)/g)
    .map((segment) => {
      if (!segment || segment.startsWith('<')) return segment;
      return segment.replace(CUSTOM_EMOJI_REGEX, (match) => {
        const item = CUSTOM_EMOJI_LOOKUP.get(match);
        if (!item) return match;
        return renderEmojiVisualHtml(item, { className: 'inline-emoji' });
      });
    })
    .join('');
}

export function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderInline(escapedLine) {
  // 1. Protect inline quotes (`...`) first so asterisks inside quotes stay literal
  const quotes = [];
  let text = escapedLine.replace(/`([^`\n]+?)`/g, (_, inner) => {
    const idx = quotes.length;
    quotes.push(`<span class="inline-quote">${inner}</span>`);
    return `\u0000Q${idx}\u0000`;
  });

  // 2. Bold + Italic (***...***)
  text = text.replace(/\*\*\*([^*\n]+?)\*\*\*/g, '<strong><em>$1</em></strong>');

  // 3. Bold (**...**)
  text = text.replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>');

  // 4. Italic (*...*)
  text = text.replace(/(^|[^*])\*([^*\n]+?)\*(?!\*)/g, '$1<em>$2</em>');

  // 5. Restore inline quotes
  text = text.replace(/\u0000Q(\d+)\u0000/g, (_, idx) => quotes[Number(idx)] || '');

  // 6. Render curated Unicode emojis as crisp transparent inline images
  return renderCustomEmojis(text);
}

export function renderInlineMarkdown(rawLine) {
  return renderInline(escapeHtml(String(rawLine || '')));
}

export function normalizeNoteContent(rawText) {
  return String(rawText || '')
    .replace(/\r\n?/g, '\n')
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n\n');
}

function parseHeadingLine(line) {
  const m = /^(#{1,6})[ \t]+(.+)$/.exec(line);
  if (!m) return null;
  let text = m[2].trim();
  const stripped = text.replace(/[ \t]+#+$/, '').trim();
  if (stripped) text = stripped;
  if (!text) return null;
  return { level: m[1].length, text };
}

function parseUnorderedListLine(line) {
  const m = /^-[ \t]+(.+)$/.exec(line);
  if (!m) return null;
  const text = m[1].trim();
  return text ? { text } : null;
}

function splitTableRow(line) {
  const s = String(line || '').trim();
  if (!s || !s.includes('|')) return null;

  const cells = [];
  let cur = '';
  let hasPipe = false;
  let inCode = false;
  let endsWithUnescapedPipe = false;

  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '\\' && i + 1 < s.length && s[i + 1] === '|') {
      cur += '|';
      i += 1;
      continue;
    }
    if (ch === '`') {
      if (inCode) {
        inCode = false;
      } else if (s.indexOf('`', i + 1) !== -1) {
        inCode = true;
      }
      cur += ch;
      continue;
    }
    if (ch === '|' && !inCode) {
      hasPipe = true;
      if (i === s.length - 1) endsWithUnescapedPipe = true;
      cells.push(cur);
      cur = '';
      continue;
    }
    cur += ch;
  }

  if (!hasPipe) return null;
  cells.push(cur);

  if (cells.length && cells[0].trim() === '' && s.startsWith('|')) {
    cells.shift();
  }
  if (cells.length && cells[cells.length - 1].trim() === '' && endsWithUnescapedPipe) {
    cells.pop();
  }
  if (!cells.length) return null;
  return cells.map((c) => c.trim());
}

function parseTableDelimiterRow(line, expectedCols) {
  const cells = splitTableRow(line);
  if (!cells || cells.length !== expectedCols) return null;
  const alignments = [];
  for (const cell of cells) {
    if (!/^:?-{1,}:?$/.test(cell)) return null;
    const left = cell.startsWith(':');
    const right = cell.endsWith(':');
    if (left && right) alignments.push('center');
    else if (right) alignments.push('right');
    else if (left) alignments.push('left');
    else alignments.push('');
  }
  return alignments;
}

export function isTableDelimiterLine(line) {
  const cells = splitTableRow(line);
  if (!cells || !cells.length) return false;
  return cells.every((cell) => /^:?-{1,}:?$/.test(cell));
}

export function parseNoteBlocks(rawText) {
  const lines = String(rawText || '')
    .replace(/\r\n?/g, '\n')
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (!lines.length) return [];

  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    const heading = parseHeadingLine(line);
    if (heading) {
      blocks.push({
        type: 'heading',
        level: heading.level,
        text: heading.text,
        startIndex: i,
        endIndex: i,
      });
      i += 1;
      continue;
    }

    const listItem = parseUnorderedListLine(line);
    if (listItem) {
      const items = [{ text: listItem.text, lineIndex: i }];
      let j = i + 1;
      while (j < lines.length) {
        const nextItem = parseUnorderedListLine(lines[j]);
        if (!nextItem) break;
        items.push({ text: nextItem.text, lineIndex: j });
        j += 1;
      }
      blocks.push({
        type: 'list',
        items,
        startIndex: i,
        endIndex: j - 1,
      });
      i = j;
      continue;
    }

    if (i + 1 < lines.length) {
      const headerCells = splitTableRow(line);
      if (headerCells) {
        const alignments = parseTableDelimiterRow(lines[i + 1], headerCells.length);
        if (alignments) {
          const rows = [];
          let j = i + 2;
          while (j < lines.length) {
            const nextLine = lines[j];
            if (parseHeadingLine(nextLine) || parseUnorderedListLine(nextLine)) break;
            const rowCells = splitTableRow(nextLine);
            if (!rowCells) break;
            if (j + 1 < lines.length && parseTableDelimiterRow(lines[j + 1], rowCells.length)) {
              break;
            }
            const normalized = [];
            for (let c = 0; c < headerCells.length; c++) {
              normalized.push(c < rowCells.length ? rowCells[c] : '');
            }
            rows.push(normalized);
            j += 1;
          }
          blocks.push({
            type: 'table',
            headers: headerCells,
            alignments,
            rows,
            startIndex: i,
            endIndex: j - 1,
          });
          i = j;
          continue;
        }
      }
    }

    blocks.push({
      type: 'paragraph',
      text: line,
      startIndex: i,
      endIndex: i,
    });
    i += 1;
  }

  return blocks;
}

export function renderMarkdownTableHtml(block) {
  const alignAttr = (idx) => {
    const a = block.alignments?.[idx];
    return a ? ` style="text-align:${a}"` : '';
  };
  const headHtml = `<thead><tr>${block.headers
    .map((cell, idx) => `<th${alignAttr(idx)}>${renderInline(escapeHtml(cell))}</th>`)
    .join('')}</tr></thead>`;
  const bodyHtml = block.rows.length
    ? `<tbody>${block.rows
        .map(
          (row) =>
            `<tr>${row
              .map((cell, idx) => `<td${alignAttr(idx)}>${renderInline(escapeHtml(cell))}</td>`)
              .join('')}</tr>`
        )
        .join('')}</tbody>`
    : '';
  return `<div class="md-table-wrap"><table class="md-table">${headHtml}${bodyHtml}</table></div>`;
}

export function renderNoteMarkdown(rawText) {
  const blocks = parseNoteBlocks(rawText);
  if (!blocks.length) return '';

  return blocks
    .map((block) => {
      if (block.type === 'heading') {
        return `<p><strong>${renderInline(escapeHtml(block.text))}</strong></p>`;
      }
      if (block.type === 'list') {
        return `<ul class="md-list">${block.items
          .map((item) => `<li>${renderInline(escapeHtml(item.text))}</li>`)
          .join('')}</ul>`;
      }
      if (block.type === 'table') {
        return renderMarkdownTableHtml(block);
      }
      return `<p>${renderInline(escapeHtml(block.text))}</p>`;
    })
    .join('');
}

export function formatTimestamp(ms) {
  if (!ms) return '';
  const d = new Date(Number(ms) + SITE_TZ_OFFSET_MS);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}.${pad(d.getUTCMonth() + 1)}.${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

export function formatShortDate(ms) {
  if (!ms) return '';
  const d = new Date(Number(ms) + SITE_TZ_OFFSET_MS);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}.${pad(d.getUTCMonth() + 1)}.${pad(d.getUTCDate())}`;
}

export const FONT_PRESETS = {
  sans: {
    label: '黑',
    name: '无衬线',
    family:
      '"PingFang SC", "HarmonyOS Sans SC", "MiSans", "OPPO Sans", "vivo Sans", "Hiragino Sans GB", "Noto Sans CJK SC", "Noto Sans SC", "Source Han Sans SC", "Microsoft YaHei", "Droid Sans Fallback", -apple-system, BlinkMacSystemFont, sans-serif',
  },
  serif: {
    label: '宋',
    name: '衬线体',
    family:
      '"Songti SC", "STSong", "Noto Serif CJK SC", "Noto Serif SC", "Source Han Serif SC", "Source Han Serif CN", "FZShuSong-Z01", "FZFangSong-Z02", "SimSun", "NSimSun", "FangSong", "Droid Serif", Georgia, "Times New Roman", serif',
  },
  kai: {
    label: '楷',
    name: '楷体',
    family:
      '"Kaiti SC", "STKaiti", "LXGW WenKai", "FZKai-Z03", "FZKaiS-Extended", "KaiTi", "KaiTi_GB2312", "DFKai-SB", "BiauKai", "AR PL UKai CN", "TW-Kai", "FangSong", "Noto Serif CJK SC", Georgia, serif',
  },
};

export const SIZE_ORDER = ['sm', 'md', 'lg', 'xl'];

export const SIZE_LABELS = {
  sm: '小',
  md: '正常',
  lg: '大',
  xl: '特大',
};

const SIZE_PX_MAP = {
  sm: '15px',
  md: '17.5px',
  lg: '21px',
  xl: '25px',
};

export function getStoredPrefs() {
  try {
    const raw = localStorage.getItem('garden_prefs');
    const parsed = raw ? JSON.parse(raw) : {};
    return {
      font: FONT_PRESETS[parsed.font] ? parsed.font : 'serif',
      size: SIZE_ORDER.includes(parsed.size) ? parsed.size : 'md',
      indent: parsed.indent !== false, // Default ON: 2-CJK-char first-line indent
      theme: parsed.theme === 'dark' ? 'dark' : 'light',
      emptyFormatMode: parsed.emptyFormatMode === 'markers' ? 'markers' : 'line',
    };
  } catch {
    return { font: 'serif', size: 'md', indent: true, theme: 'light', emptyFormatMode: 'line' };
  }
}

export function saveStoredPrefs(prefs) {
  try {
    localStorage.setItem('garden_prefs', JSON.stringify(prefs));
  } catch {
    // ignore storage quota errors
  }
}

export function applyFontPrefs(prefs) {
  const preset = FONT_PRESETS[prefs.font] || FONT_PRESETS.serif;
  const theme = prefs.theme === 'dark' ? 'dark' : 'light';
  document.documentElement.style.setProperty('--reading-font', preset.family);
  document.documentElement.style.setProperty('--reading-size', SIZE_PX_MAP[prefs.size] || '17.5px');
  document.documentElement.classList.toggle('is-indented', prefs.indent !== false);
  document.documentElement.dataset.theme = theme;
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) {
    themeMeta.setAttribute('content', theme === 'dark' ? '#191816' : '#faf9f5');
  }
}

const TOKEN_STORAGE_KEY = 'garden_auth_token';
const USER_CACHE_KEY = 'nian_cached_user_v1';
const LOGOUT_KEY = 'nian_logout_v1';
let logoutSync = null;

function logoutState() {
  try { return JSON.parse(localStorage.getItem(LOGOUT_KEY) || 'null'); } catch { return null; }
}

function setLogoutCookie(locked) {
  document.cookie = `nian_logged_out=${locked ? '1' : ''}; Path=/; SameSite=Lax; Max-Age=${locked ? 31536000 : 0}${location.protocol === 'https:' ? '; Secure' : ''}`;
}

function clearReadingCache(store) {
  for (let i = store.length - 1; i >= 0; i--) {
    const key = store.key(i);
    if (key?.startsWith('nian_swr_v1:')) store.removeItem(key);
  }
}

function preserveLegacyDraft(store, key) {
  const raw = store.getItem(key);
  if (!raw) return;
  const draft = JSON.parse(raw);
  if (!draft?.userId) return;
  const dest = `nian_single_draft_v1:${encodeURIComponent(draft.userId)}`;
  const current = JSON.parse(localStorage.getItem(dest) || 'null');
  if (!current || Number(draft.savedAt || 0) > Number(current.savedAt || 0)) {
    localStorage.setItem(dest, raw);
  }
  store.removeItem(key);
}

export function lockLocalSession() {
  const token = getStoredToken();
  let proof = '';
  try {
    const payload = token.split('.')[0].replace(/-/g, '+').replace(/_/g, '/');
    proof = JSON.parse(atob(payload)).logout || '';
  } catch { /* Sessions issued before per-device logout use their cookie. */ }
  const state = { id: crypto.randomUUID(), pending: true, proof };
  setLogoutCookie(true);
  localStorage.setItem(LOGOUT_KEY, JSON.stringify(state));
  setStoredToken('');
  setCachedUser(null);
  localStorage.removeItem('nian_cached_tags_v1');
  for (const store of [localStorage, sessionStorage]) clearReadingCache(store);
  for (const [store, key] of [[localStorage, 'nian_single_draft_v1'], [sessionStorage, 'garden_write_batch_session_v2']]) {
    try { preserveLegacyDraft(store, key); } catch { /* Keep the original if migration failed. */ }
  }
  return finishPendingLogout(token);
}

function finishPendingLogout(token = '') {
  if (!logoutState()?.pending) return Promise.resolve();
  if (!logoutSync) {
    const sync = async () => {
      const state = logoutState();
      if (!state?.pending) return;
      const headers = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      if (state.proof) headers['X-Nian-Logout'] = state.proof;
      const result = await fetch('/nian/api/auth/logout', { method: 'POST', headers, credentials: 'same-origin', keepalive: true });
      if (!result.ok) throw new Error('设备已锁定，待联网后完成退出');
      if (logoutState()?.id === state.id) {
        localStorage.setItem(LOGOUT_KEY, JSON.stringify({ id: state.id, pending: false }));
      }
    };
    const locks = globalThis.navigator?.locks;
    logoutSync = (locks ? locks.request('nian-session-logout', sync) : sync())
      .finally(() => { logoutSync = null; });
  }
  return logoutSync;
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => { finishPendingLogout().catch(() => {}); });
  window.addEventListener('storage', (event) => {
    if (event.key === LOGOUT_KEY && event.newValue && JSON.parse(event.newValue)?.pending) {
      clearReadingCache(sessionStorage);
      location.reload();
    }
  });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted && logoutState()) location.reload();
  });
}

export function getStoredToken() {
  try {
    return logoutState() ? '' : localStorage.getItem(TOKEN_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function setStoredToken(token) {
  try {
    if (token) {
      if (logoutState()) return;
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
}

export function getCachedUser() {
  try {
    if (logoutState()) return null;
    const raw = localStorage.getItem(USER_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && parsed.id ? parsed : null;
  } catch {
    return null;
  }
}

export function setCachedUser(user) {
  try {
    if (user && user.id) {
      if (logoutState()) return;
      localStorage.setItem(USER_CACHE_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(USER_CACHE_KEY);
    }
  } catch {
    // ignore
  }
}

export async function apiFetch(url, options = {}) {
  const lock = logoutState();
  if (lock?.pending) await finishPendingLogout();
  const headers = new Headers(options.headers || {});
  const token = getStoredToken();
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (options.body && typeof options.body === 'object' && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
    options = { ...options, body: JSON.stringify(options.body) };
  }
  const res = await fetch(url, {
    credentials: 'same-origin',
    ...options,
    headers,
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    const err = new Error(data?.error || `请求失败 (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  if (logoutState()?.id !== lock?.id) throw new Error('登录状态已变更，请重新打开页面');
  if (lock && data?.token && data?.user &&
      ['/nian/api/auth/login', '/nian/api/auth/setup', '/nian/api/auth/register', '/nian/api/auth/email-code/verify'].includes(url)) {
    setLogoutCookie(false);
    localStorage.removeItem(LOGOUT_KEY);
  }
  return data;
}

// ---------- Robust multi-line plaintext contenteditable helpers ----------
const BLOCK_TAGS = new Set(['DIV', 'P', 'LI', 'BLOCKQUOTE', 'PRE']);

function isSentinelTrailingBr(brNode, container) {
  if (!brNode || brNode.nodeName !== 'BR') return false;
  if (brNode.nextSibling) return false;
  const parent = brNode.parentNode;
  if (parent === container) {
    // Only treat as empty sentinel if the editor has literally nothing else or ends with an explicit newline
    if (container.childNodes.length === 1) return true;
    const prev = brNode.previousSibling;
    if (prev && prev.nodeType === 3 && prev.nodeValue.endsWith('\n')) return true;
    return false;
  }
  // Inside a <div><br></div> empty line created by Chromium/WebKit, the <br> represents the empty line itself
  if (parent && BLOCK_TAGS.has(parent.nodeName) && parent.childNodes.length === 1) {
    return true;
  }
  return false;
}

/**
 * Walks a contenteditable plaintext root in exact DOM order, emitting a canonical
 * plain-text string while mapping any (node, offset) boundary to an exact character offset.
 * Using one unified walker guarantees getText / getSelection / setSelection never drift
 * on multi-line text containing <br> or <div> elements across Chrome, Safari, Firefox & WeChat.
 */
function walkPlainEditable(root, targetNode = null, targetOffset = -1) {
  const parts = [];
  let len = 0;
  let foundOffset = -1;

  const checkBoundary = (node, idx) => {
    if (foundOffset === -1 && node === targetNode && idx === targetOffset) {
      foundOffset = len;
    }
  };

  const pushText = (str) => {
    if (!str) return;
    parts.push(str);
    len += str.length;
  };

  function visitChildren(parent, isRoot) {
    const children = parent.childNodes;
    for (let i = 0; i < children.length; i++) {
      checkBoundary(parent, i);
      const child = children[i];
      if (child.nodeType === 3) {
        const raw = String(child.nodeValue || '');
        if (foundOffset === -1 && child === targetNode) {
          const clamped = Math.max(0, Math.min(targetOffset, raw.length));
          const prefix = raw.slice(0, clamped).replace(/\r\n?/g, '\n');
          foundOffset = len + prefix.length;
        }
        pushText(raw.replace(/\r\n?/g, '\n'));
      } else if (child.nodeType === 1) {
        const tag = child.nodeName;
        if (tag === 'BR') {
          if (!isSentinelTrailingBr(child, root)) {
            pushText('\n');
          }
        } else if (BLOCK_TAGS.has(tag)) {
          if (i > 0 && !(parts.length && parts[parts.length - 1].endsWith('\n'))) {
            pushText('\n');
          } else if (!isRoot && i > 0) {
            pushText('\n');
          }
          visitChildren(child, false);
          if (i < children.length - 1) {
            // If block had no explicit newline at end, separate from next sibling
            if (child.childNodes.length === 1 && child.firstChild.nodeName === 'BR') {
              pushText('\n');
            }
          }
        } else {
          visitChildren(child, false);
        }
      }
    }
    checkBoundary(parent, children.length);
  }

  visitChildren(root, true);
  return {
    text: parts.join(''),
    offset: foundOffset === -1 ? len : foundOffset,
  };
}

export function getPlainEditableText(el) {
  if (!el) return '';
  if (el.childNodes.length === 1 && el.firstChild.nodeName === 'BR') {
    el.innerHTML = '';
    return '';
  }
  return walkPlainEditable(el).text;
}

export function getPlainEditableSelection(el) {
  if (!el) return { start: 0, end: 0 };
  const fullLen = getPlainEditableText(el).length;
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || !el.contains(sel.anchorNode)) {
    return { start: fullLen, end: fullLen };
  }
  const range = sel.getRangeAt(0);
  const start = walkPlainEditable(el, range.startContainer, range.startOffset).offset;
  const end = range.collapsed
    ? start
    : walkPlainEditable(el, range.endContainer, range.endOffset).offset;
  return start <= end ? { start, end } : { start: end, end: start };
}

function resolveDomPointAtOffset(root, targetOffset) {
  const clampedTarget = Math.max(0, targetOffset);
  let len = 0;
  let lastCharWasNewline = false;
  let result = null;

  function visit(parent, isRoot) {
    const children = parent.childNodes;
    for (let i = 0; i < children.length; i++) {
      if (result) return;
      const child = children[i];
      if (child.nodeType === 3) {
        const raw = String(child.nodeValue || '');
        const norm = raw.replace(/\r\n?/g, '\n');
        const normLen = norm.length;
        if (clampedTarget <= len + normLen) {
          const targetInNorm = clampedTarget - len;
          // Map normalized index back to raw UTF-16 offset if raw contains \r\n
          let rawIdx = 0;
          let normIdx = 0;
          while (rawIdx < raw.length && normIdx < targetInNorm) {
            if (raw[rawIdx] === '\r' && raw[rawIdx + 1] === '\n') {
              rawIdx += 2;
            } else {
              rawIdx += 1;
            }
            normIdx += 1;
          }
          result = { node: child, offset: Math.min(raw.length, rawIdx) };
          return;
        }
        len += normLen;
        if (normLen > 0) {
          lastCharWasNewline = norm.endsWith('\n');
        }
      } else if (child.nodeType === 1) {
        const tag = child.nodeName;
        if (tag === 'BR') {
          if (!isSentinelTrailingBr(child, root)) {
            if (clampedTarget === len) {
              result = { node: parent, offset: i };
              return;
            }
            len += 1;
            lastCharWasNewline = true;
            if (clampedTarget === len) {
              result = { node: parent, offset: i + 1 };
              return;
            }
          }
        } else if (BLOCK_TAGS.has(tag)) {
          const needsLeadingNl = (i > 0 && !lastCharWasNewline) || (!isRoot && i > 0);
          if (needsLeadingNl) {
            if (clampedTarget === len) {
              result = { node: parent, offset: i };
              return;
            }
            len += 1;
            lastCharWasNewline = true;
          }
          visit(child, false);
          if (result) return;
          if (
            i < children.length - 1 &&
            child.childNodes.length === 1 &&
            child.firstChild.nodeName === 'BR'
          ) {
            if (clampedTarget === len) {
              result = { node: child, offset: 0 };
              return;
            }
            len += 1;
            lastCharWasNewline = true;
            if (clampedTarget === len) {
              result = { node: parent, offset: i + 1 };
              return;
            }
          }
        } else {
          visit(child, false);
        }
      }
    }
  }

  visit(root, true);
  if (result) return result;
  return { node: root, offset: root.childNodes.length };
}

export function setPlainEditableSelection(el, start, end = start) {
  if (!el) return;
  el.focus();
  const sel = window.getSelection();
  if (!sel) return;
  const range = document.createRange();
  const pStart = resolveDomPointAtOffset(el, start);
  const pEnd = start === end ? pStart : resolveDomPointAtOffset(el, end);
  try {
    range.setStart(pStart.node, pStart.offset);
    range.setEnd(pEnd.node, pEnd.offset);
  } catch {
    range.selectNodeContents(el);
    range.collapse(false);
  }
  sel.removeAllRanges();
  sel.addRange(range);
}

/**
 * Replaces [replaceStart, replaceEnd) inside a plaintext contenteditable while preserving
 * native browser Undo stack via execCommand('insertText') whenever supported.
 */
export function replacePlainEditableRange(
  el,
  replaceStart,
  replaceEnd,
  replacement,
  nextSelStart,
  nextSelEnd
) {
  if (!el) return '';
  const before = getPlainEditableText(el);
  const expected = before.slice(0, replaceStart) + replacement + before.slice(replaceEnd);

  let appliedWithUndo = false;
  if (document.queryCommandSupported && document.queryCommandSupported('insertText')) {
    try {
      setPlainEditableSelection(el, replaceStart, replaceEnd);
      if (replacement === '') {
        appliedWithUndo = document.execCommand('delete', false);
      } else {
        appliedWithUndo = document.execCommand('insertText', false, replacement);
      }
      if (appliedWithUndo && getPlainEditableText(el) !== expected) {
        appliedWithUndo = false;
      }
    } catch {
      appliedWithUndo = false;
    }
  }

  if (!appliedWithUndo) {
    el.textContent = expected;
  }

  setPlainEditableSelection(el, nextSelStart, nextSelEnd);
  return getPlainEditableText(el);
}

function getLineContentBounds(text, pos) {
  const safePos = Math.max(0, Math.min(pos, text.length));
  const lineStart = safePos === 0 ? 0 : text.lastIndexOf('\n', safePos - 1) + 1;
  const nextNl = text.indexOf('\n', safePos);
  const lineEnd = nextNl === -1 ? text.length : nextNl;
  const line = text.slice(lineStart, lineEnd);
  const leadWs = line.match(/^\s*/)[0].length;
  const trailWs = line.match(/\s*$/)[0].length;
  const contentStart = lineStart + leadWs;
  const contentEnd = Math.max(contentStart, lineEnd - trailWs);
  return {
    lineStart,
    lineEnd,
    contentStart,
    contentEnd,
    content: text.slice(contentStart, contentEnd),
  };
}

function stripUnquotedStarMarkers(str) {
  const quotes = [];
  let out = str.replace(/`([^`\n]+?)`/g, (match) => {
    const idx = quotes.length;
    quotes.push(match);
    return `\u0000Q${idx}\u0000`;
  });
  out = out.replace(/\*\*\*([^*\n]+?)\*\*\*/g, '$1');
  out = out.replace(/\*\*([^*\n]+?)\*\*/g, '$1');
  out = out.replace(/(^|[^*])\*([^*\n]+?)\*(?!\*)/g, '$1$2');
  return out.replace(/\u0000Q(\d+)\u0000/g, (_, idx) => quotes[Number(idx)] || '');
}

function stripBacktickMarkers(str) {
  return str.replace(/`([^`\n]+?)`/g, '$1');
}

/**
 * Inspects the current line at [start, end] to detect whether the caret/selection
 * sits inside an inline Markdown syntax span (`...`, ***...***, **...**, or *...*).
 * When `includeWholeLine` is true and the selection is collapsed at the start/end of
 * a whole-line styled span, reports that whole-line span as active too.
 */
export function findEnclosingMarkdownSpans(text, start, end, { includeWholeLine = false } = {}) {
  const result = { bold: null, italic: null, quote: null };
  if (typeof text !== 'string' || !text.length) return result;
  if (start > end) [start, end] = [end, start];

  const lineStart = start === 0 ? 0 : text.lastIndexOf('\n', start - 1) + 1;
  const nextNl = text.indexOf('\n', start);
  const lineEnd = nextNl === -1 ? text.length : nextNl;
  if (end > lineEnd) return result;

  const line = text.slice(lineStart, lineEnd);
  const relStart = start - lineStart;
  const relEnd = end - lineStart;

  const containsCursor = (mStart, mEnd) => {
    if (relStart === relEnd) {
      return relStart > mStart && relStart < mEnd;
    }
    return relStart >= mStart && relEnd <= mEnd;
  };

  // 1. Inline quotes (`...`) — highest priority; asterisks inside quotes stay literal
  const quoteRanges = [];
  const quoteRe = /`([^`\n]+?)`/g;
  let m;
  while ((m = quoteRe.exec(line)) !== null) {
    const mStart = m.index;
    const mEnd = mStart + m[0].length;
    quoteRanges.push([mStart, mEnd]);
    if (containsCursor(mStart, mEnd)) {
      result.quote = {
        start: lineStart + mStart,
        end: lineStart + mEnd,
        kind: 'quote',
      };
    }
  }

  const overlapsQuote = (s, e) => quoteRanges.some(([qs, qe]) => s < qe && e > qs);

  // 2. Bold + Italic (***...***)
  const biRanges = [];
  const biRe = /\*\*\*([^*\n]+?)\*\*\*/g;
  while ((m = biRe.exec(line)) !== null) {
    const mStart = m.index;
    const mEnd = mStart + m[0].length;
    if (overlapsQuote(mStart, mEnd)) continue;
    biRanges.push([mStart, mEnd]);
    if (containsCursor(mStart, mEnd)) {
      const span = { start: lineStart + mStart, end: lineStart + mEnd, kind: 'bolditalic' };
      result.bold = span;
      result.italic = span;
    }
  }

  const overlapsBi = (s, e) => biRanges.some(([bs, be]) => s < be && e > bs);

  // 3. Bold (**...**)
  const boldRanges = [];
  const boldRe = /\*\*([^*\n]+?)\*\*/g;
  while ((m = boldRe.exec(line)) !== null) {
    const mStart = m.index;
    const mEnd = mStart + m[0].length;
    if (overlapsQuote(mStart, mEnd) || overlapsBi(mStart, mEnd)) continue;
    boldRanges.push([mStart, mEnd]);
    if (!result.bold && containsCursor(mStart, mEnd)) {
      result.bold = { start: lineStart + mStart, end: lineStart + mEnd, kind: 'bold' };
    }
  }

  const overlapsBold = (s, e) => boldRanges.some(([bs, be]) => s < be && e > bs);

  // 4. Italic (*...*)
  const italicRe = /(^|[^*])\*([^*\n]+?)\*(?!\*)/g;
  while ((m = italicRe.exec(line)) !== null) {
    const mStart = m.index + m[1].length;
    const mEnd = m.index + m[0].length;
    if (overlapsQuote(mStart, mEnd) || overlapsBi(mStart, mEnd) || overlapsBold(mStart, mEnd)) continue;
    if (!result.italic && containsCursor(mStart, mEnd)) {
      result.italic = { start: lineStart + mStart, end: lineStart + mEnd, kind: 'italic' };
    }
  }

  if (includeWholeLine && start === end) {
    const lb = getLineContentBounds(text, start);
    if (lb.content.length > 0 && (start <= lb.contentStart || start >= lb.contentEnd)) {
      const whole = findEnclosingMarkdownSpans(text, lb.contentStart, lb.contentEnd);
      for (const k of ['bold', 'italic', 'quote']) {
        if (
          !result[k] &&
          whole[k] &&
          whole[k].start === lb.contentStart &&
          whole[k].end === lb.contentEnd
        ) {
          result[k] = whole[k];
        }
      }
    }
  }

  return result;
}

/**
 * Pure computation for toggling **bold**, *italic*, or `quote` at [start, end].
 * When selection is collapsed (`start === end`) and `emptySelectionMode === 'line'`,
 * styles or unwraps the entire current line instead of inserting bare markers.
 */
export function computeInlineMarkdownToggle(
  value,
  kind,
  start,
  end,
  { emptySelectionMode = 'line' } = {}
) {
  const markers = { bold: '**', italic: '*', quote: '`' };
  const mark = markers[kind];
  if (!mark || typeof value !== 'string') return null;

  const safeStart = Math.max(0, Math.min(start, value.length));
  const safeEnd = Math.max(safeStart, Math.min(end, value.length));
  const isCollapsed = safeStart === safeEnd;
  const lineMode = emptySelectionMode !== 'markers';
  const spans = findEnclosingMarkdownSpans(value, safeStart, safeEnd);

  // Star-based formats (bold = 2, italic = 1) share `*` delimiters and form a 2-bit state:
  // 0 = plain, 1 = *italic*, 2 = **bold**, 3 = ***bold+italic***.
  if (kind === 'bold' || kind === 'italic') {
    const bit = kind === 'bold' ? 2 : 1;
    const starSpan = spans.bold || spans.italic;

    if (starSpan) {
      const curStars =
        starSpan.kind === 'bolditalic' ? 3 : starSpan.kind === 'bold' ? 2 : 1;
      const nextStars = curStars ^ bit;
      const inner = value.slice(starSpan.start + curStars, starSpan.end - curStars);
      const nextMark = '*'.repeat(nextStars);
      const delta = nextStars - curStars;
      const minInner = starSpan.start + nextStars;
      const maxInner = minInner + inner.length;

      let nextStart;
      let nextEnd;
      if (safeStart === starSpan.start && safeEnd === starSpan.end) {
        nextStart = minInner;
        nextEnd = maxInner;
      } else {
        nextStart = Math.max(minInner, Math.min(safeStart + delta, maxInner));
        nextEnd = Math.max(nextStart, Math.min(safeEnd + delta, maxInner));
      }

      return {
        replaceStart: starSpan.start,
        replaceEnd: starSpan.end,
        replacement: nextMark + inner + nextMark,
        nextStart,
        nextEnd,
      };
    }

    // Handle collapsed caret inside balanced empty star markers: *|*, **|**, ***|***
    if (isCollapsed) {
      let leftStars = 0;
      while (safeStart - leftStars - 1 >= 0 && value[safeStart - leftStars - 1] === '*') {
        leftStars += 1;
      }
      let rightStars = 0;
      while (safeEnd + rightStars < value.length && value[safeEnd + rightStars] === '*') {
        rightStars += 1;
      }
      if (leftStars > 0 && leftStars === rightStars && leftStars <= 3) {
        const nextStars = leftStars ^ bit;
        const nextMark = '*'.repeat(nextStars);
        const nextPos = safeStart - leftStars + nextStars;
        return {
          replaceStart: safeStart - leftStars,
          replaceEnd: safeEnd + rightStars,
          replacement: nextMark + nextMark,
          nextStart: nextPos,
          nextEnd: nextPos,
        };
      }
    }

    // Collapsed caret in whole-line mode: toggle or wrap the entire current line
    if (isCollapsed && lineMode) {
      const lb = getLineContentBounds(value, safeStart);
      if (!lb.content.length) return null;

      const wholeSpans = findEnclosingMarkdownSpans(value, lb.contentStart, lb.contentEnd);
      const wholeStar = wholeSpans.bold || wholeSpans.italic;
      if (wholeStar && wholeStar.start === lb.contentStart && wholeStar.end === lb.contentEnd) {
        const curStars =
          wholeStar.kind === 'bolditalic' ? 3 : wholeStar.kind === 'bold' ? 2 : 1;
        const nextStars = curStars ^ bit;
        const inner = value.slice(lb.contentStart + curStars, lb.contentEnd - curStars);
        const nextMark = '*'.repeat(nextStars);
        const replacement = nextMark + inner + nextMark;
        let nextPos;
        if (safeStart <= lb.contentStart) {
          nextPos = lb.contentStart;
        } else if (safeStart >= lb.contentEnd) {
          nextPos = lb.contentStart + replacement.length;
        } else {
          const minInner = lb.contentStart + nextStars;
          const maxInner = minInner + inner.length;
          nextPos = Math.max(minInner, Math.min(safeStart + (nextStars - curStars), maxInner));
        }
        return {
          replaceStart: lb.contentStart,
          replaceEnd: lb.contentEnd,
          replacement,
          nextStart: nextPos,
          nextEnd: nextPos,
        };
      }

      const cleaned = stripUnquotedStarMarkers(lb.content);
      const replacement = mark + cleaned + mark;
      let nextPos;
      if (safeStart <= lb.contentStart) {
        nextPos = lb.contentStart;
      } else if (safeStart >= lb.contentEnd) {
        nextPos = lb.contentStart + replacement.length;
      } else {
        const relOffset = Math.min(safeStart - lb.contentStart, cleaned.length);
        nextPos = lb.contentStart + mark.length + relOffset;
      }
      return {
        replaceStart: lb.contentStart,
        replaceEnd: lb.contentEnd,
        replacement,
        nextStart: nextPos,
        nextEnd: nextPos,
      };
    }

    const selected = value.slice(safeStart, safeEnd);
    const len = mark.length;
    const nextStart = safeStart + len;
    const nextEnd = selected.length > 0 ? safeEnd + len : safeStart + len;
    return {
      replaceStart: safeStart,
      replaceEnd: safeEnd,
      replacement: mark + selected + mark,
      nextStart,
      nextEnd,
    };
  }

  // Inline quote (`...`): unwrap if caret/selection sits inside an enclosing quote span
  const enclosing = spans.quote;
  if (enclosing) {
    const removeLen = mark.length;
    const inner = value.slice(enclosing.start + removeLen, enclosing.end - removeLen);
    const minPos = enclosing.start;
    const maxPos = enclosing.start + inner.length;
    const nextStart = Math.max(minPos, Math.min(safeStart - removeLen, maxPos));
    const nextEnd = Math.max(nextStart, Math.min(safeEnd - removeLen, maxPos));
    return {
      replaceStart: enclosing.start,
      replaceEnd: enclosing.end,
      replacement: inner,
      nextStart,
      nextEnd,
    };
  }

  const selected = value.slice(safeStart, safeEnd);
  const len = mark.length;

  if (
    safeStart >= len &&
    value.slice(safeStart - len, safeStart) === mark &&
    value.slice(safeEnd, safeEnd + len) === mark
  ) {
    return {
      replaceStart: safeStart - len,
      replaceEnd: safeEnd + len,
      replacement: selected,
      nextStart: safeStart - len,
      nextEnd: safeEnd - len,
    };
  }

  // Collapsed caret in whole-line mode: toggle or wrap the entire current line
  if (isCollapsed && lineMode) {
    const lb = getLineContentBounds(value, safeStart);
    if (!lb.content.length) return null;

    const wholeQuote = findEnclosingMarkdownSpans(value, lb.contentStart, lb.contentEnd).quote;
    if (wholeQuote && wholeQuote.start === lb.contentStart && wholeQuote.end === lb.contentEnd) {
      const inner = value.slice(lb.contentStart + len, lb.contentEnd - len);
      let nextPos;
      if (safeStart <= lb.contentStart) {
        nextPos = lb.contentStart;
      } else if (safeStart >= lb.contentEnd) {
        nextPos = lb.contentStart + inner.length;
      } else {
        nextPos = Math.max(lb.contentStart, Math.min(safeStart - len, lb.contentStart + inner.length));
      }
      return {
        replaceStart: lb.contentStart,
        replaceEnd: lb.contentEnd,
        replacement: inner,
        nextStart: nextPos,
        nextEnd: nextPos,
      };
    }

    const cleaned = stripBacktickMarkers(lb.content);
    const replacement = mark + cleaned + mark;
    let nextPos;
    if (safeStart <= lb.contentStart) {
      nextPos = lb.contentStart;
    } else if (safeStart >= lb.contentEnd) {
      nextPos = lb.contentStart + replacement.length;
    } else {
      const relOffset = Math.min(safeStart - lb.contentStart, cleaned.length);
      nextPos = lb.contentStart + len + relOffset;
    }
    return {
      replaceStart: lb.contentStart,
      replaceEnd: lb.contentEnd,
      replacement,
      nextStart: nextPos,
      nextEnd: nextPos,
    };
  }

  const nextStart = safeStart + len;
  const nextEnd = selected.length > 0 ? safeEnd + len : safeStart + len;
  return {
    replaceStart: safeStart,
    replaceEnd: safeEnd,
    replacement: mark + selected + mark,
    nextStart,
    nextEnd,
  };
}

/**
 * Toggles **bold**, *italic*, or `quote` inside a plaintext contenteditable element.
 * Supports clean 2-bit stacking/unwrapping between plain, *italic*, **bold**, and
 * ***bold italic*** (e.g. Ctrl+I on **bold** upgrades to ***bold italic***), while
 * preserving the native browser Undo stack.
 */
export function toggleInlineMarkdownFormat(el, kind, fallbackOffsets = null, options = {}) {
  if (!el) return null;

  const value = getPlainEditableText(el);
  const sel = window.getSelection();
  const hasLiveSel = Boolean(
    document.activeElement === el && sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)
  );
  const rawOffsets = hasLiveSel
    ? getPlainEditableSelection(el)
    : fallbackOffsets || getPlainEditableSelection(el);

  const emptySelectionMode = options?.emptySelectionMode || getStoredPrefs().emptyFormatMode;
  const op = computeInlineMarkdownToggle(value, kind, rawOffsets.start, rawOffsets.end, {
    emptySelectionMode,
  });
  if (!op) {
    el.focus();
    return null;
  }

  const nextText = replacePlainEditableRange(
    el,
    op.replaceStart,
    op.replaceEnd,
    op.replacement,
    op.nextStart,
    op.nextEnd
  );
  return { text: nextText, start: op.nextStart, end: op.nextEnd };
}

/**
 * Inserts plain text (such as a standard Unicode emoji) at the current caret/selection
 * inside a `contenteditable="plaintext-only"` editor while preserving Undo stack.
 */
export function insertPlainEditableText(el, insertText, fallbackOffsets = null) {
  if (!el || typeof insertText !== 'string' || !insertText.length) return null;
  const value = getPlainEditableText(el);
  const sel = window.getSelection();
  const hasLiveSel = Boolean(
    document.activeElement === el && sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)
  );
  const rawOffsets = hasLiveSel
    ? getPlainEditableSelection(el)
    : fallbackOffsets || getPlainEditableSelection(el);

  const safeStart = Math.max(0, Math.min(rawOffsets.start, value.length));
  const safeEnd = Math.max(safeStart, Math.min(rawOffsets.end, value.length));
  const nextCaret = safeStart + insertText.length;
  const nextText = replacePlainEditableRange(
    el,
    safeStart,
    safeEnd,
    insertText,
    nextCaret,
    nextCaret
  );
  return { text: nextText, start: nextCaret, end: nextCaret };
}

// ---------- Zero-DOM-mutation Markdown syntax highlights (CSS Custom Highlight API) ----------
const MD_HIGHLIGHT_KEYS = {
  bold: 'nian-md-bold',
  italic: 'nian-md-italic',
  quote: 'nian-md-quote',
  divider: 'nian-md-divider',
};

export function isDividerLine(line) {
  return /^-{3,}$/.test(String(line || '').trim());
}

/**
 * Splits text by blank lines (2+ newlines) into blocks, by single newline into lines,
 * and by standalone `---` lines into forced separate sections (`sectionId`).
 * - Lines separated by a single newline within the same section share `blockId` (adjacent).
 * - Lines separated by 2+ newlines within the same section get distinct `blockId`s (non-adjacent).
 * - Lines across a `---` divider get distinct `sectionId`s (NEVER merged even if given the same tag).
 */
export function parseStructuredLines(text) {
  const normalized = String(text || '').replace(/\r\n?/g, '\n');
  const rawLines = normalized.split('\n');
  const items = [];
  let blockId = 0;
  let sectionId = 0;
  let inBlock = false;
  let hasContentInSection = false;

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      if (inBlock) {
        blockId += 1;
        inBlock = false;
      }
      continue;
    }
    if (isDividerLine(trimmed)) {
      if (inBlock) {
        blockId += 1;
        inBlock = false;
      }
      if (hasContentInSection) {
        sectionId += 1;
        hasContentInSection = false;
      }
      continue;
    }
    items.push({ content: trimmed, tag: '', blockId, sectionId });
    inBlock = true;
    hasContentInSection = true;
  }

  return items;
}

/**
 * Detects whether the structured lines actually need each auto-merge toggle:
 * - `hasAdjacent`: at least one section contains 2+ lines sharing the same `blockId` (single newline).
 * - `hasNonAdjacent`: at least one section contains 2+ distinct `blockId`s (2+ consecutive newlines).
 * Lines separated only by `---` (distinct `sectionId`s) do not trigger either toggle.
 */
export function detectAutoMergeOptions(lines) {
  let hasAdjacent = false;
  let hasNonAdjacent = false;
  const blockCounts = new Map();
  const sectionBlocks = new Map();

  for (const line of lines || []) {
    if (typeof line?.blockId !== 'number') continue;
    const section = line.sectionId ?? 0;
    const blockKey = `${section}:${line.blockId}`;
    const nextCount = (blockCounts.get(blockKey) || 0) + 1;
    blockCounts.set(blockKey, nextCount);
    if (nextCount >= 2) hasAdjacent = true;

    let blocks = sectionBlocks.get(section);
    if (!blocks) {
      blocks = new Set();
      sectionBlocks.set(section, blocks);
    }
    blocks.add(line.blockId);
    if (blocks.size >= 2) hasNonAdjacent = true;

    if (hasAdjacent && hasNonAdjacent) break;
  }

  return { hasAdjacent, hasNonAdjacent };
}

/**
 * Groups lines into visual cards in Step 2:
 * - Never merges across a `---` forced split barrier (distinct `sectionId`).
 * - Always merges contiguous lines in the same section with the exact same non-empty tag.
 * - When `autoMergeNonAdjacent` is ON, merges ALL contiguous untagged lines within the same section
 *   regardless of how many newlines separate them (single or 2+).
 * - Otherwise, when `autoMergeAdjacent` is ON (default), merges contiguous untagged lines sharing
 *   the same `blockId` within the same section (single newline).
 */
export function buildTagDisplayGroups(
  lines,
  { autoMergeAdjacent = true, autoMergeNonAdjacent = false } = {}
) {
  const groups = [];
  for (let i = 0; i < (lines || []).length; i++) {
    const line = lines[i];
    const lineSection = line.sectionId ?? 0;
    const prevGroup = groups[groups.length - 1];
    const sameSection = Boolean(prevGroup && (prevGroup.sectionId ?? 0) === lineSection);
    const sameTag = Boolean(sameSection && line.tag && prevGroup.tag === line.tag);
    const bothUntagged = Boolean(sameSection && !line.tag && !prevGroup.tag);
    const sameBlock =
      typeof line.blockId === 'number' && line.blockId === prevGroup?.blockId;
    const autoMergePair = Boolean(
      bothUntagged && (autoMergeNonAdjacent || (autoMergeAdjacent && sameBlock))
    );

    if (sameTag || autoMergePair) {
      prevGroup.end = i;
      prevGroup.items.push({ index: i, content: line.content });
    } else {
      groups.push({
        start: i,
        end: i,
        tag: line.tag || '',
        blockId: line.blockId,
        sectionId: lineSection,
        items: [{ index: i, content: line.content }],
      });
    }
  }
  return groups;
}

function findAllMarkdownSyntaxRanges(text, { includeDivider = false } = {}) {
  const bold = [];
  const italic = [];
  const quote = [];
  const divider = [];
  if (typeof text !== 'string' || !text.length) {
    return { bold, italic, quote, divider };
  }

  let pos = 0;
  const total = text.length;

  while (pos <= total) {
    const nl = text.indexOf('\n', pos);
    const lineEnd = nl === -1 ? total : nl;
    const line = text.slice(pos, lineEnd);

    if (line.length) {
      if (includeDivider && /^-{3,}$/.test(line.trim())) {
        const lead = line.search(/\S/);
        const trimmedLen = line.trim().length;
        if (lead >= 0) {
          divider.push([pos + lead, pos + lead + trimmedLen]);
        }
      } else {
        // 1. Inline quotes (`...`) — highest priority
        const quoteLocal = [];
        const quoteRe = /`([^`\n]+?)`/g;
        let m;
        while ((m = quoteRe.exec(line)) !== null) {
          const s = m.index;
          const e = s + m[0].length;
          quoteLocal.push([s, e]);
          quote.push([pos + s, pos + e]);
        }
        const overlapsQuote = (s, e) => quoteLocal.some(([qs, qe]) => s < qe && e > qs);

        // 2. Bold + Italic (***...***)
        const biLocal = [];
        const biRe = /\*\*\*([^*\n]+?)\*\*\*/g;
        while ((m = biRe.exec(line)) !== null) {
          const s = m.index;
          const e = s + m[0].length;
          if (overlapsQuote(s, e)) continue;
          biLocal.push([s, e]);
          bold.push([pos + s, pos + e]);
        }
        const overlapsBi = (s, e) => biLocal.some(([bs, be]) => s < be && e > bs);

        // 3. Bold (**...**)
        const boldLocal = [];
        const boldRe = /\*\*([^*\n]+?)\*\*/g;
        while ((m = boldRe.exec(line)) !== null) {
          const s = m.index;
          const e = s + m[0].length;
          if (overlapsQuote(s, e) || overlapsBi(s, e)) continue;
          boldLocal.push([s, e]);
          bold.push([pos + s, pos + e]);
        }
        const overlapsBold = (s, e) => boldLocal.some(([bs, be]) => s < be && e > bs);

        // 4. Italic (*...*)
        const italicRe = /(^|[^*])\*([^*\n]+?)\*(?!\*)/g;
        while ((m = italicRe.exec(line)) !== null) {
          const s = m.index + m[1].length;
          const e = m.index + m[0].length;
          if (overlapsQuote(s, e) || overlapsBi(s, e) || overlapsBold(s, e)) continue;
          italic.push([pos + s, pos + e]);
        }
      }
    }

    if (nl === -1) break;
    pos = nl + 1;
  }

  return { bold, italic, quote, divider };
}

function createDomRangesFromOffsets(el, pairs) {
  if (!pairs.length) return [];
  const singleTextNode =
    el.childNodes.length === 1 && el.firstChild.nodeType === 3 ? el.firstChild : null;
  const singleLen = singleTextNode ? (singleTextNode.nodeValue || '').length : 0;
  const domRanges = [];

  for (const [start, end] of pairs) {
    if (end <= start) continue;
    try {
      const range = document.createRange();
      if (singleTextNode && end <= singleLen) {
        range.setStart(singleTextNode, start);
        range.setEnd(singleTextNode, end);
      } else {
        const pStart = resolveDomPointAtOffset(el, start);
        const pEnd = resolveDomPointAtOffset(el, end);
        range.setStart(pStart.node, pStart.offset);
        range.setEnd(pEnd.node, pEnd.offset);
      }
      domRanges.push(range);
    } catch {
      // Ignore transient DOM offset mismatches
    }
  }
  return domRanges;
}

export function clearMarkdownSyntaxHighlights() {
  if (typeof CSS === 'undefined' || !CSS.highlights) return;
  for (const key of Object.values(MD_HIGHLIGHT_KEYS)) {
    CSS.highlights.delete(key);
  }
}

/**
 * Colors inline Markdown syntax spans (and optional `---` dividers) directly inside
 * a `contenteditable="plaintext-only"` editor using the native CSS Custom Highlight API.
 * Never mutates DOM nodes, so mobile IME composition and native Undo stay 100% intact.
 */
export function updateMarkdownSyntaxHighlights(el, { includeDivider = false } = {}) {
  if (typeof CSS === 'undefined' || !CSS.highlights || typeof Highlight === 'undefined') {
    return;
  }
  if (!el || !el.isConnected) {
    clearMarkdownSyntaxHighlights();
    return;
  }

  const text = getPlainEditableText(el);
  if (!text) {
    clearMarkdownSyntaxHighlights();
    return;
  }

  const matches = findAllMarkdownSyntaxRanges(text, { includeDivider });
  for (const [kind, key] of Object.entries(MD_HIGHLIGHT_KEYS)) {
    const domRanges = createDomRangesFromOffsets(el, matches[kind] || []);
    if (domRanges.length) {
      CSS.highlights.set(key, new Highlight(...domRanges));
    } else {
      CSS.highlights.delete(key);
    }
  }
}

function getCollapsedOrNonEmptyRangeRect(range) {
  const rects = range.getClientRects();
  if (rects && rects.length > 0) {
    const last = rects[rects.length - 1];
    if (last && last.height > 0) return last;
  }
  const bound = range.getBoundingClientRect();
  if (bound && bound.height > 0) return bound;
  return null;
}

function measureCharRectAtOffset(el, charIndex, text) {
  if (charIndex < 0 || charIndex >= text.length) return null;
  let start = charIndex;
  let end = charIndex + 1;
  const code = text.charCodeAt(charIndex);
  // Keep UTF-16 surrogate pairs (e.g. emoji) intact when building a single-glyph Range
  if (code >= 0xdc00 && code <= 0xdfff && start > 0) {
    start -= 1;
  } else if (code >= 0xd800 && code <= 0xdbff && end < text.length) {
    end += 1;
  }
  try {
    const pStart = resolveDomPointAtOffset(el, start);
    const pEnd = resolveDomPointAtOffset(el, end);
    const range = document.createRange();
    range.setStart(pStart.node, pStart.offset);
    range.setEnd(pEnd.node, pEnd.offset);
    return getCollapsedOrNonEmptyRangeRect(range);
  } catch {
    return null;
  }
}

function toLineBoxRect(charRect, lineHeight, lineDelta = 0) {
  const lineBoxTop = charRect.top - Math.max(0, (lineHeight - charRect.height) / 2);
  const top = lineBoxTop + lineDelta * lineHeight;
  return {
    top,
    bottom: top + lineHeight,
    left: charRect.left,
    height: lineHeight,
  };
}

/**
 * Measures the current caret rectangle inside a `contenteditable="plaintext-only"` element
 * without mutating DOM nodes — including freshly created blank lines after pressing Enter
 * and split multi-node DOM trees across Chrome, Safari, Firefox, and WeChat WebView.
 */
export function getPlainEditableCaretRect(el) {
  if (!el) return null;
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || !el.contains(sel.focusNode)) return null;

  const baseRange = sel.getRangeAt(0).cloneRange();
  baseRange.collapse(false);

  const cs = window.getComputedStyle(el);
  const fontSize = parseFloat(cs.fontSize) || 17.5;
  const lineHeight = parseFloat(cs.lineHeight) || fontSize * 1.95;

  const { text, offset: caretOffset } = walkPlainEditable(
    el,
    baseRange.startContainer,
    baseRange.startOffset
  );

  const isAtLineStart = caretOffset === 0 || text[caretOffset - 1] === '\n';
  const isAtLineEnd = caretOffset >= text.length || text[caretOffset] === '\n';
  const isOnEmptyLine = isAtLineStart && isAtLineEnd;

  // Non-empty line: prefer browser's collapsed Range rect, but validate it against a real
  // neighboring character on the same line so browser blank/boundary glitches jumping to
  // container top can never yank the viewport upward.
  if (!isOnEmptyLine) {
    const baseRect = getCollapsedOrNonEmptyRangeRect(baseRange);
    let anchorIdx = -1;
    if (isAtLineStart && !isAtLineEnd) {
      anchorIdx = caretOffset;
    } else if (caretOffset > 0 && text[caretOffset - 1] !== '\n') {
      anchorIdx = caretOffset - 1;
    } else if (caretOffset < text.length && text[caretOffset] !== '\n') {
      anchorIdx = caretOffset;
    }

    const anchorRect = anchorIdx >= 0 ? measureCharRectAtOffset(el, anchorIdx, text) : null;
    if (baseRect) {
      if (!anchorRect) return baseRect;
      const maxDrift = isAtLineStart && !isAtLineEnd ? lineHeight * 0.6 : lineHeight * 1.6;
      if (Math.abs(baseRect.top - anchorRect.top) <= maxDrift) {
        return baseRect;
      }
      return toLineBoxRect(anchorRect, lineHeight, 0);
    }
    if (anchorRect) {
      return toLineBoxRect(anchorRect, lineHeight, 0);
    }
  }

  // Empty line (or fallback): walk backward across the ENTIRE canonical plain text (crossing
  // any split Text nodes, <br>, or <div> blocks) to anchor on the nearest real preceding char.
  let idx = caretOffset - 1;
  let newlinesBefore = 0;
  while (idx >= 0) {
    if (text[idx] === '\n') {
      newlinesBefore += 1;
      idx -= 1;
      continue;
    }
    const pr = measureCharRectAtOffset(el, idx, text);
    if (pr && pr.height > 0) {
      return toLineBoxRect(pr, lineHeight, newlinesBefore);
    }
    idx -= 1;
  }

  // No measurable character exists before the caret (e.g. blank lines at top of document):
  // anchor from the first real character after the caret if one exists.
  let nextIdx = caretOffset;
  let newlinesAfter = 0;
  while (nextIdx < text.length) {
    if (text[nextIdx] === '\n') {
      newlinesAfter += 1;
      nextIdx += 1;
      continue;
    }
    const nr = measureCharRectAtOffset(el, nextIdx, text);
    if (nr && nr.height > 0) {
      return toLineBoxRect(nr, lineHeight, -newlinesAfter);
    }
    nextIdx += 1;
  }

  // Entire editor is empty or contains only newlines: offset from container top is exact.
  const elRect = el.getBoundingClientRect();
  const padTop = parseFloat(cs.paddingTop) || 0;
  const top = elRect.top + padTop + newlinesBefore * lineHeight;
  return { top, bottom: top + lineHeight, left: elRect.left, height: lineHeight };
}

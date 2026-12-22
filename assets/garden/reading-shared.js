import { applyAuthorAccent } from './colors.js';
import {
  apiFetch,
  applyFontPrefs,
  clearMarkdownSyntaxHighlights,
  EMOJI_STYLE,
  escapeHtml,
  findEnclosingMarkdownSpans,
  formatShortDate,
  getPlainEditableSelection,
  getPlainEditableText,
  getUserEmojiList,
  insertPlainEditableText,
  isTableDelimiterLine,
  normalizeNoteContent,
  parseNoteBlocks,
  renderInlineMarkdown,
  renderMarkdownTableHtml,
  renderNoteMarkdown,
  renderCustomEmojis,
  renderEmojiVisualHtml,
  saveStoredPrefs,
  SIZE_LABELS,
  SIZE_ORDER,
  toggleInlineMarkdownFormat,
  updateMarkdownSyntaxHighlights,
} from './markdown.js';
import { SITE_CONFIG, SITE_NAME, SITE_TZ_OFFSET_MS } from './site-config.js';
import { ensurePlainTextEditable } from './wechat.js';

export const ICON_PEN_NIB = `
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M12 3l6.2 9.4-3.7 6.1H9.5l-3.7-6.1L12 3z" />
    <line x1="12" y1="3" x2="12" y2="11.2" />
    <circle cx="12" cy="12.5" r="1.25" />
    <line x1="8.5" y1="21" x2="15.5" y2="21" />
  </svg>
`;

export const ICON_HOME = `
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M4 10.8L12 4.2l8 6.6" />
    <path d="M6.2 9.6V19a1 1 0 0 0 1 1h9.6a1 1 0 0 0 1-1V9.6" />
  </svg>
`;

export const ICON_BACK = `
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <line x1="19" y1="12" x2="5.5" y2="12" />
    <polyline points="11.5 6 5.5 12 11.5 18" />
  </svg>
`;

export const ICON_SORT_ASC = `
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <line x1="4.5" y1="7" x2="10.5" y2="7" />
    <line x1="4.5" y1="12" x2="12.5" y2="12" />
    <line x1="4.5" y1="17" x2="14.5" y2="17" />
    <line x1="17.5" y1="6.5" x2="17.5" y2="17.5" />
    <polyline points="14.8 14.8 17.5 17.5 20.2 14.8" />
  </svg>
`;

export const ICON_SORT_DESC = `
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <line x1="4.5" y1="7" x2="14.5" y2="7" />
    <line x1="4.5" y1="12" x2="12.5" y2="12" />
    <line x1="4.5" y1="17" x2="10.5" y2="17" />
    <line x1="17.5" y1="17.5" x2="17.5" y2="6.5" />
    <polyline points="14.8 9.2 17.5 6.5 20.2 9.2" />
  </svg>
`;

export const ICON_GRID = `
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
    <rect x="3.5" y="3.5" width="7" height="7" rx="1.4" />
    <rect x="13.5" y="3.5" width="7" height="7" rx="1.4" />
    <rect x="3.5" y="13.5" width="7" height="7" rx="1.4" />
    <rect x="13.5" y="13.5" width="7" height="7" rx="1.4" />
  </svg>
`;

export const ICON_LIST = `
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
    <line x1="4" y1="6.5" x2="20" y2="6.5" />
    <line x1="4" y1="12" x2="20" y2="12" />
    <line x1="4" y1="17.5" x2="20" y2="17.5" />
  </svg>
`;

export const ICON_PENCIL = `
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
  </svg>
`;

export const ICON_TRASH = `
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <polyline points="3 6 5 6 21 6" />
    <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
    <path d="M19 6l-1 14a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 20L5 6" />
  </svg>
`;

export const ICON_CHECK = `
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <polyline points="20 6 9 17 4 12" />
  </svg>
`;

export const ICON_QUOTE = `
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M9.6 7.5c-2.5 1.1-4.1 3.3-4.1 6.1 0 2 1.3 3.4 3 3.4 1.6 0 2.7-1.1 2.7-2.6 0-1.4-1-2.4-2.3-2.5.3-1.4 1.2-2.6 2.5-3.3L9.6 7.5zm8.2 0c-2.5 1.1-4.1 3.3-4.1 6.1 0 2 1.3 3.4 3 3.4 1.6 0 2.7-1.1 2.7-2.6 0-1.4-1-2.4-2.3-2.5.3-1.4 1.2-2.6 2.5-3.3l-1.8-1.1z" />
  </svg>
`;

export const ICON_EMOJI = `
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="8.5" />
    <circle cx="9.2" cy="10.2" r="0.9" fill="currentColor" stroke="none" />
    <circle cx="14.8" cy="10.2" r="0.9" fill="currentColor" stroke="none" />
    <path d="M8.8 14.3c.8 1.3 2 2 3.2 2s2.4-.7 3.2-2" />
  </svg>
`;

export const ICON_REPLY = `
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <polyline points="9 14 4 9 9 4" />
    <path d="M20 20v-7a4 4 0 0 0-4-4H4" />
  </svg>
`;

export const ICON_SHARE = `
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M12 3.5v11" />
    <polyline points="7.8 7.6 12 3.5 16.2 7.6" />
    <path d="M5 13.5v4.8a1.7 1.7 0 0 0 1.7 1.7h10.6a1.7 1.7 0 0 0 1.7-1.7v-4.8" />
  </svg>
`;

export const ICON_LOCK_SMALL = `
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="5" y="11" width="14" height="9" rx="2" />
    <path d="M8 11V7.8a4 4 0 0 1 8 0V11" />
  </svg>
`;

export const ICON_STAR_OUTLINE = `
  <svg class="icon-star-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M12 1.75l3.15 6.38 7.04 1.02-5.1 4.97 1.2 7.02L12 17.83l-6.29 3.31 1.2-7.02-5.1-4.97 7.04-1.02L12 1.75z" />
  </svg>
`;

export const ICON_STAR_FILLED = `
  <svg class="icon-star-svg" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M12 1.75l3.15 6.38 7.04 1.02-5.1 4.97 1.2 7.02L12 17.83l-6.29 3.31 1.2-7.02-5.1-4.97 7.04-1.02L12 1.75z" />
  </svg>
`;

export const ICON_RIBBON_OUTLINE = `
  <svg class="icon-ribbon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M7.2 3.6a1.3 1.3 0 0 1 1.3-1.3h7a1.3 1.3 0 0 1 1.3 1.3v16.7l-4.8-3.3-4.8 3.3V3.6z" />
  </svg>
`;

export const ICON_RIBBON_FILLED = `
  <svg class="icon-ribbon-svg" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M7.2 3.6a1.3 1.3 0 0 1 1.3-1.3h7a1.3 1.3 0 0 1 1.3 1.3v16.7l-4.8-3.3-4.8 3.3V3.6z" />
  </svg>
`;

export const LOGO_NIAN_SVG = `
  <svg class="nian-logo-svg" viewBox="0 0 56 48" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <g stroke="currentColor" stroke-width="2.15" stroke-linecap="round" stroke-linejoin="round">
      <path d="M23.5 5.4 C18.4 12.4 11.8 17.8 4.8 21.0" />
      <path d="M23.5 5.4 C28.8 12.0 35.2 17.2 42.0 20.4" />
      <path d="M13.6 21.4 L32.2 21.4 L25.0 29.0" />
      <path d="M15.4 32.4 C15.4 38.6 18.6 40.8 26.2 40.8 C30.6 40.8 32.3 39.5 32.8 36.8" />
    </g>
    <g stroke="currentColor" stroke-width="2.0" stroke-linecap="round" stroke-linejoin="round">
      <path d="M21.8 14.4 C23.0 15.3 24.0 16.2 24.8 17.1" />
      <path d="M10.4 33.8 C9.5 36.5 8.4 38.5 6.8 39.9" />
      <path d="M36.6 33.0 C38.5 35.1 40.1 37.3 41.0 39.2" />
    </g>
    <circle class="nian-logo-halo" cx="23.8" cy="33.4" r="2.35" stroke="var(--accent)" stroke-width="1.05" fill="none" />
    <circle class="nian-logo-heart" cx="23.8" cy="33.4" r="2.35" fill="var(--accent)" />
    <circle class="nian-logo-period" cx="49.2" cy="38.4" r="2.65" stroke="var(--accent)" stroke-width="1.25" opacity="0.76" />
  </svg>
`;

function sanitizeSafeHref(raw, fallback = '/') {
  const s = String(raw || '').trim();
  if (!s) return fallback;
  if ((s.startsWith('/') && !s.startsWith('//')) || /^https?:\/\//i.test(s)) {
    return s;
  }
  return fallback;
}

function sanitizeInlineLogoSvg(rawSvg) {
  let text = String(rawSvg || '').trim();
  if (!text) return '';
  let prev = '';
  for (let i = 0; i < 4 && text !== prev; i++) {
    prev = text;
    text = text
      .replace(/<!DOCTYPE[\s\S]*?>/gi, '')
      .replace(/<!ENTITY[\s\S]*?>/gi, '')
      .replace(
        /<\s*(script|iframe|object|embed|foreignObject|audio|video|link|meta|base|style|animate|set|use|handler)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,
        ''
      )
      .replace(
        /<\s*(script|iframe|object|embed|foreignObject|audio|video|link|meta|base|style|animate|set|use|handler)\b[^>]*\/?\s*>/gi,
        ''
      )
      .replace(/[\s/]+on[a-z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(
        /((?:xlink:)?href|src)\s*=\s*(['"]?)\s*(?:javascript:|vbscript:|data:\s*text\/html|&#)[\s\S]*?(?:\2|(?=[\s>]))/gi,
        '$1="#"'
      );
  }
  return /<svg[\s>]/i.test(text) && /<\/svg\s*>/i.test(text) ? text : '';
}

const SAFE_CUSTOM_LOGO_SVG = sanitizeInlineLogoSvg(SITE_CONFIG.logo?.customSvg);
const SAFE_LOGO_IMG_URL = sanitizeSafeHref(SITE_CONFIG.logo?.imageUrl, '');

export const SITE_LOGO_HTML =
  SITE_CONFIG.logo?.mode === 'image' && SAFE_LOGO_IMG_URL
    ? `<img class="site-logo-img${SITE_CONFIG.logo.invertInDark ? ' is-invert-dark' : ''}" src="${escapeHtml(SAFE_LOGO_IMG_URL)}" alt="${escapeHtml(SITE_NAME)}" />`
    : SAFE_CUSTOM_LOGO_SVG
      ? SAFE_CUSTOM_LOGO_SVG
      : SITE_CONFIG.logo?.mode === 'text'
        ? `<span class="site-logo-text">${escapeHtml(SITE_NAME)}</span>`
        : LOGO_NIAN_SVG;

export function formatCharCount(n) {
  const num = Number(n || 0);
  if (!Number.isFinite(num) || num <= 0) return '0 字';
  return `${num.toLocaleString('en-US')} 字`;
}

const WEEKDAYS_ZH = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export function getWeekdayFromDateKey(dateKey) {
  const m = String(dateKey || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return WEEKDAYS_ZH[dt.getUTCDay()] || '';
}

export function formatDateDots(dateKey) {
  return String(dateKey || '').replace(/-/g, '.');
}

export function getBeijingDateKey(ms) {
  if (!ms) return '';
  const d = new Date(Number(ms) + SITE_TZ_OFFSET_MS);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export function getBeijingYear(ms) {
  if (!ms) return null;
  const d = new Date(Number(ms) + SITE_TZ_OFFSET_MS);
  return Number.isNaN(d.getTime()) ? null : d.getUTCFullYear();
}

export function formatTimeHm(ms) {
  if (!ms) return '';
  const d = new Date(Number(ms) + SITE_TZ_OFFSET_MS);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

export function normalizeTagName(raw) {
  return String(raw || '')
    .trim()
    .replace(/^#+/, '')
    .replace(/\//g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40);
}

export function toPlainCaption(rawText, maxLen = 58) {
  const plain = String(rawText || '')
    .replace(/\r\n?/g, '\n')
    .split(/\n+/)
    .map((line) =>
      line
        .trim()
        .replace(/`([^`\n]+?)`/g, '$1')
        .replace(/\*\*\*([^*\n]+?)\*\*\*/g, '$1')
        .replace(/\*\*([^*\n]+?)\*\*/g, '$1')
        .replace(/(^|[^*])\*([^*\n]+?)\*(?!\*)/g, '$1$2')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter(Boolean)
    .join(' ');
  const chars = Array.from(plain);
  return chars.length > maxLen ? `${chars.slice(0, maxLen).join('')}…` : plain;
}

export async function copyTextSilently(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    await navigator.clipboard.writeText(text);
    return;
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  document.execCommand('copy');
  ta.remove();
}

export function scrollToHashAnchor() {
  const hash = window.location.hash || '';
  if (!hash.startsWith('#note-')) return;
  const target = document.getElementById(hash.slice(1));
  if (!target) return;
  requestAnimationFrame(() => {
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    target.classList.remove('is-anchor-highlight');
    void target.offsetWidth;
    target.classList.add('is-anchor-highlight');
    setTimeout(() => target.classList.remove('is-anchor-highlight'), 2200);
  });
}

export function renderBrowseTabsHtml(active, { loggedIn = false, activeCount = null } = {}) {
  const starActive = active === 'stars';
  const favActive = active === 'bookmarks';
  const starCountHtml =
    starActive && typeof activeCount === 'number'
      ? `<span class="browse-tab-count">${activeCount}</span>`
      : '';
  const favCountHtml =
    favActive && typeof activeCount === 'number'
      ? `<span class="browse-tab-count">${activeCount}</span>`
      : '';
  const showFavTab = Boolean(loggedIn || favActive);

  return `
    <nav class="browse-tabs" aria-label="浏览维度">
      <a class="browse-tab ${active === 'tags' ? 'is-active' : ''}" href="/nian">主题</a>
      <a class="browse-tab ${active === 'dates' ? 'is-active' : ''}" href="/nian/dates">日期</a>
      <a class="browse-tab ${active === 'authors' ? 'is-active' : ''}" href="/nian/authors">作者</a>
      <a class="browse-tab browse-tab--star ${starActive ? 'is-active' : ''}" href="/nian/stars">
        <span class="browse-tab-icon browse-tab-icon--star">${starActive ? ICON_STAR_FILLED : ICON_STAR_OUTLINE}</span>
        <span>星标</span>
        ${starCountHtml}
      </a>
      ${
        showFavTab
          ? `<a class="browse-tab browse-tab--fav ${favActive ? 'is-active' : ''}" href="/nian/bookmarks" title="仅自己可见的私藏">
               <span class="browse-tab-icon browse-tab-icon--fav">${favActive ? ICON_RIBBON_FILLED : ICON_RIBBON_OUTLINE}</span>
               <span>私藏</span>
               ${favCountHtml}
             </a>`
          : ''
      }
    </nav>
  `;
}

/**
 * Shared 4-button entry footer layout:
 * - Left: optional `# tag` pill + Reading Interaction group ([Bookmark 私藏] [Reply 引用])
 * - Right: Author signature + Owner Management group ([Star 星标] [Edit 编辑])
 *   (For non-owners/guests on starred notes, renders a quiet read-only star seal next to signature)
 */
export function renderEntryFooterHtml({
  note,
  user = null,
  canEdit = false,
  canStar = canEdit,
  showEdit = canEdit,
  canShare = false,
  replyHref = '',
  tagPillHtml = '',
  authorColor,
  authorName = '',
  authorHref = '',
  showAuthorName = true,
  timeText = '',
} = {}) {
  const loggedIn = Boolean(user);
  const isStarred = Boolean(note?.isStarred);
  const isBookmarked = Boolean(note?.isBookmarked);

  const favBtnHtml = loggedIn
    ? `<button
         type="button"
         class="entry-edit-btn entry-fav-btn ${isBookmarked ? 'is-active' : ''}"
         data-toggle-fav="${note.id}"
         title="${isBookmarked ? '移出自己的私藏' : '收入私藏（仅自己可见）'}"
         aria-label="${isBookmarked ? '移出自己的私藏' : '收入私藏（仅自己可见）'}"
         aria-pressed="${isBookmarked ? 'true' : 'false'}"
       >${isBookmarked ? ICON_RIBBON_FILLED : ICON_RIBBON_OUTLINE}</button>`
    : '';

  const replyBtnHtml =
    loggedIn && replyHref
      ? `<a class="entry-edit-btn entry-reply-btn" href="${replyHref}" title="引用并回复" aria-label="引用并回复">${ICON_REPLY}</a>`
      : '';

  const shareBtnHtml = canShare
    ? `<button
         type="button"
         class="entry-edit-btn entry-share-btn"
         data-share-note="${note.id}"
         title="分享这条思考"
         aria-label="分享这条思考"
       >${ICON_SHARE}</button>`
    : '';

  const interactGroupHtml =
    favBtnHtml || replyBtnHtml || shareBtnHtml
      ? `<span class="entry-actions entry-actions--interact">${favBtnHtml}${replyBtnHtml}${shareBtnHtml}</span>`
      : '';

  const starControlHtml = canStar
    ? `<button
         type="button"
         class="entry-edit-btn entry-star-btn ${isStarred ? 'is-active' : ''}"
         data-toggle-star="${note.id}"
         title="${isStarred ? '取消作者公开星标' : '点亮作者公开星标'}"
         aria-label="${isStarred ? '取消作者公开星标' : '点亮作者公开星标'}"
         aria-pressed="${isStarred ? 'true' : 'false'}"
       >${isStarred ? ICON_STAR_FILLED : ICON_STAR_OUTLINE}</button>`
    : isStarred
      ? `<span class="entry-star-readonly" title="作者已点亮作者公开星标" aria-label="作者已点亮作者公开星标">${ICON_STAR_FILLED}</span>`
      : '';

  const editBtnHtml = showEdit
    ? `<button type="button" class="entry-edit-btn" data-edit-note="${note.id}" title="编辑整条笔记" aria-label="编辑整条笔记">${ICON_PENCIL}</button>`
    : '';

  const manageGroupHtml =
    starControlHtml || editBtnHtml
      ? `<span class="entry-actions entry-actions--manage">${starControlHtml}${editBtnHtml}</span>`
      : '';

  const authorHtml =
    showAuthorName && authorName
      ? authorHref
        ? `<a class="sig-author-link" href="${authorHref}">${escapeHtml(authorName)}</a><span class="sig-sep">·</span>`
        : `<span>${escapeHtml(authorName)}</span><span class="sig-sep">·</span>`
      : '';

  return `
    <footer class="entry-footer">
      <div class="entry-footer-left">
        ${tagPillHtml}
        ${interactGroupHtml}
      </div>
      <div class="entry-footer-right">
        <div class="entry-signature" style="--sig-text: ${authorColor.text}; --sig-text-dark: ${authorColor.darkText}; --sig-dot: ${authorColor.dot};">
          <span class="sig-dot" aria-hidden="true"></span>
          ${authorHtml}
          <button
            type="button"
            class="sig-time-btn"
            data-copy-anchor="${note.id}"
            title="点击复制该段直达链接"
            aria-label="复制该段直达链接"
          ><time datetime="${new Date(note.createdAt).toISOString()}">${timeText}</time></button>
        </div>
        ${manageGroupHtml}
      </div>
    </footer>
  `;
}

/**
 * Binds optimistic star & private bookmark toggle handlers inside `container`.
 */
export function bindEntryMarkActions(container, { getNotes, onUpdated, showToast } = {}) {
  if (!container) return;

  const triggerPop = (btn) => {
    btn.classList.remove('is-popping');
    void btn.offsetWidth;
    btn.classList.add('is-popping');
    setTimeout(() => btn.classList.remove('is-popping'), 320);
  };

  for (const btn of container.querySelectorAll('[data-toggle-star]')) {
    btn.addEventListener('click', async () => {
      if (btn.dataset.busy === '1') return;
      const noteId = Number.parseInt(btn.dataset.toggleStar || '', 10);
      if (!noteId) return;
      const notes = typeof getNotes === 'function' ? getNotes() : [];
      const note = notes.find((n) => Number(n.id) === noteId);
      if (!note) return;

      const prevStarred = Boolean(note.isStarred);
      const prevStarredAt = note.starredAt ?? null;
      const nextStarred = !prevStarred;

      btn.dataset.busy = '1';
      note.isStarred = nextStarred;
      note.starredAt = nextStarred ? Date.now() : null;
      btn.classList.toggle('is-active', nextStarred);
      btn.innerHTML = nextStarred ? ICON_STAR_FILLED : ICON_STAR_OUTLINE;
      btn.title = nextStarred ? '取消作者公开星标' : '点亮作者公开星标';
      btn.setAttribute('aria-label', nextStarred ? '取消作者公开星标' : '点亮作者公开星标');
      btn.setAttribute('aria-pressed', nextStarred ? 'true' : 'false');
      triggerPop(btn);

      try {
        const res = await apiFetch(`/nian/api/notes/${noteId}/star`, {
          method: 'PUT',
          body: { starred: nextStarred },
        });
        note.isStarred = Boolean(res?.isStarred);
        note.starredAt = res?.starredAt ?? null;
        if (typeof showToast === 'function') {
          showToast(note.isStarred ? '已点亮作者公开星标' : '已取消星标');
        }
        if (typeof onUpdated === 'function') {
          onUpdated({ kind: 'star', noteId, note });
        }
      } catch (err) {
        note.isStarred = prevStarred;
        note.starredAt = prevStarredAt;
        btn.classList.toggle('is-active', prevStarred);
        btn.innerHTML = prevStarred ? ICON_STAR_FILLED : ICON_STAR_OUTLINE;
        btn.title = prevStarred ? '取消作者公开星标' : '点亮作者公开星标';
        btn.setAttribute('aria-label', prevStarred ? '取消作者公开星标' : '点亮作者公开星标');
        btn.setAttribute('aria-pressed', prevStarred ? 'true' : 'false');
        if (typeof showToast === 'function') {
          showToast(err?.message || '操作失败，请稍后重试');
        }
      } finally {
        btn.dataset.busy = '0';
      }
    });
  }

  for (const btn of container.querySelectorAll('[data-toggle-fav]')) {
    btn.addEventListener('click', async () => {
      if (btn.dataset.busy === '1') return;
      const noteId = Number.parseInt(btn.dataset.toggleFav || '', 10);
      if (!noteId) return;
      const notes = typeof getNotes === 'function' ? getNotes() : [];
      const note = notes.find((n) => Number(n.id) === noteId);
      if (!note) return;

      const prevBookmarked = Boolean(note.isBookmarked);
      const nextBookmarked = !prevBookmarked;

      btn.dataset.busy = '1';
      note.isBookmarked = nextBookmarked;
      btn.classList.toggle('is-active', nextBookmarked);
      btn.innerHTML = nextBookmarked ? ICON_RIBBON_FILLED : ICON_RIBBON_OUTLINE;
      btn.title = nextBookmarked ? '移出自己的私藏' : '收入私藏（仅自己可见）';
      btn.setAttribute('aria-label', nextBookmarked ? '移出自己的私藏' : '收入私藏（仅自己可见）');
      btn.setAttribute('aria-pressed', nextBookmarked ? 'true' : 'false');
      triggerPop(btn);

      try {
        const res = await apiFetch(`/nian/api/notes/${noteId}/bookmark`, {
          method: 'PUT',
          body: { bookmarked: nextBookmarked },
        });
        note.isBookmarked = Boolean(res?.isBookmarked);
        if (typeof showToast === 'function') {
          showToast(note.isBookmarked ? '已收入私藏，仅自己可见' : '已移出私藏');
        }
        if (typeof onUpdated === 'function') {
          onUpdated({ kind: 'bookmark', noteId, note });
        }
      } catch (err) {
        note.isBookmarked = prevBookmarked;
        btn.classList.toggle('is-active', prevBookmarked);
        btn.innerHTML = prevBookmarked ? ICON_RIBBON_FILLED : ICON_RIBBON_OUTLINE;
        btn.title = prevBookmarked ? '移出自己的私藏' : '收入私藏（仅自己可见）';
        btn.setAttribute('aria-label', prevBookmarked ? '移出自己的私藏' : '收入私藏（仅自己可见）');
        btn.setAttribute('aria-pressed', prevBookmarked ? 'true' : 'false');
        if (typeof showToast === 'function') {
          showToast(err?.message || '操作失败，请稍后重试');
        }
      } finally {
        btn.dataset.busy = '0';
      }
    });
  }
}

/**
 * Controls the topbar star-filter button shown on note-listing detail pages
 * (tag detail, date detail, author detail) to filter the current page to starred notes only.
 */
export function createStarFilterController({ buttonEl, onChange } = {}) {
  let active = false;
  let visible = false;

  function sync() {
    if (!buttonEl) return;
    buttonEl.classList.toggle('hidden', !visible);
    buttonEl.classList.toggle('is-active', active);
    buttonEl.innerHTML = active ? ICON_STAR_FILLED : ICON_STAR_OUTLINE;
    const label = active ? '当前：仅看本页星标（点击查看全部）' : '仅看本页星标';
    buttonEl.title = label;
    buttonEl.setAttribute('aria-label', label);
    buttonEl.setAttribute('aria-pressed', active ? 'true' : 'false');
  }

  buttonEl?.addEventListener('click', () => {
    if (!visible) return;
    active = !active;
    sync();
    if (typeof onChange === 'function') onChange(active);
  });

  sync();

  return {
    isActive() {
      return active;
    },
    setVisible(show) {
      visible = Boolean(show);
      if (!visible) active = false;
      sync();
    },
    setActive(next) {
      active = Boolean(next);
      sync();
    },
    reset() {
      active = false;
      sync();
    },
  };
}

export function renderIndexFooterHtml() {
  const ft = SITE_CONFIG.footer || {};
  const showHome =
    ft.showHomeLink === true ||
    (ft.showHomeLink !== false && SITE_CONFIG.routing?.rootMode === 'landing');
  const homeUrl = sanitizeSafeHref(ft.homeLinkUrl, '/');
  const homeText = ft.homeLinkText || '回到全站首页';
  const customText = typeof ft.customText === 'string' ? ft.customText.trim() : '';

  const parts = [];
  if (showHome) {
    parts.push(`<a class="index-site-home-link" href="${escapeHtml(homeUrl)}">${escapeHtml(homeText)}</a>`);
  }
  if (customText) {
    parts.push(`<span class="index-site-custom-text">${escapeHtml(customText)}</span>`);
  }
  if (!parts.length) return '';
  return `<footer class="index-site-footer">${parts.join('<span class="index-site-footer-sep" aria-hidden="true">·</span>')}</footer>`;
}

export function renderPrivateSiteDoorwayHtml() {
  return `
    <section class="index-header">
      <h1 class="index-title" aria-label="${escapeHtml(SITE_NAME)}">${SITE_LOGO_HTML}</h1>
    </section>
    <div class="private-doorway">
      <div class="private-doorway-icon" aria-hidden="true">${ICON_LOCK_SMALL}</div>
      <h2 class="private-doorway-title">私密思考空间</h2>
      <p class="private-doorway-desc">本站已开启私密模式，仅限登录后浏览全部内容。</p>
      <a class="collection-empty-btn" href="/nian/write/">前往登录</a>
    </div>
    ${renderIndexFooterHtml()}
  `;
}

let cachedBootstrapPayload = undefined;

export function peekBootstrapData() {
  if (cachedBootstrapPayload !== undefined) return cachedBootstrapPayload;
  const el = document.getElementById('nian-bootstrap');
  if (!el) {
    cachedBootstrapPayload = null;
    return null;
  }
  try {
    cachedBootstrapPayload = JSON.parse(el.textContent || 'null');
  } catch {
    cachedBootstrapPayload = null;
  }
  el.remove();
  return cachedBootstrapPayload;
}

export function consumeBootstrapData(expectedKind) {
  const parsed = peekBootstrapData();
  if (!parsed || (expectedKind && parsed.kind !== expectedKind)) return null;
  cachedBootstrapPayload = null;
  return parsed;
}

export function hydrateViewerFromBootstrap(
  state,
  shell,
  { setCachedUser, getCachedUser, getStoredToken } = {}
) {
  const boot = peekBootstrapData();
  const viewer = boot?.viewer;
  if (viewer && typeof viewer === 'object') {
    const hasLocalToken = typeof getStoredToken === 'function' ? Boolean(getStoredToken()) : false;
    if (!viewer.authenticated && hasLocalToken) {
      // Fall through to local cached user while verifying Bearer token via /api/auth/me
    } else {
      if (viewer.authenticated && viewer.user) {
        const enrichedUser = {
          ...viewer.user,
          isolationEnabled: viewer.isolationEnabled !== false,
          multiUser: Boolean(viewer.multiUser),
        };
        state.user = enrichedUser;
        state.isolationEnabled = viewer.isolationEnabled !== false;
        if (typeof setCachedUser === 'function') setCachedUser(enrichedUser);
      } else {
        state.user = null;
        state.isolationEnabled = false;
      }
      if ('multiUser' in state) {
        state.multiUser = Boolean(viewer.multiUser);
      }
      if ('authChecked' in state) {
        state.authChecked = true;
      }
      shell?.syncUserHeader?.();
      return {
        hydrated: true,
        needsBackgroundAuth: Boolean(viewer.authenticated && viewer.shouldRefresh),
      };
    }
  }

  // No SSR bootstrap (e.g. instant local cached shell from Service Worker):
  // hydrate user synchronously from localStorage so UI + SWR cache keys paint at 0ms,
  // then verify silently via /api/auth/me in background.
  const cached = typeof getCachedUser === 'function' ? getCachedUser() : null;
  if (cached && cached.id) {
    state.user = cached;
    state.isolationEnabled = cached.isolationEnabled !== false;
    if ('multiUser' in state && typeof cached.multiUser === 'boolean') {
      state.multiUser = cached.multiUser;
    }
    if ('authChecked' in state) {
      state.authChecked = true;
    }
    shell?.syncUserHeader?.();
  }
  return { hydrated: false, needsBackgroundAuth: true };
}

export function registerAppServiceWorker() {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  const run = () => {
    navigator.serviceWorker.register('/nian/sw.js', { scope: '/nian/' }).catch(() => {});
  };
  if (document.readyState === 'complete') {
    setTimeout(run, 300);
  } else {
    window.addEventListener('load', () => setTimeout(run, 300), { once: true });
  }
}

const SESSION_SWR_PREFIX = 'nian_swr_v1:';
const SESSION_SWR_TTL_MS = 24 * 60 * 60 * 1000; // 24h instant paint; always refreshed silently in background

export function buildViewerCacheScope(state) {
  // Anonymous readers must revalidate visibility before redisplaying a snapshot.
  const uid = state?.user?.id;
  if (!uid) return null;
  const iso = state?.user && state?.isolationEnabled !== false ? '1' : '0';
  return `${uid}:${iso}`;
}

export function readSessionSwrCache(kind, scopeKey) {
  if (!kind || !scopeKey) return null;
  const fullKey = `${SESSION_SWR_PREFIX}${kind}:${scopeKey}`;
  for (const store of [localStorage, sessionStorage]) {
    try {
      const raw = store.getItem(fullKey);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed.ts !== 'number' || Date.now() - parsed.ts > SESSION_SWR_TTL_MS) {
        continue;
      }
      return parsed.data ?? null;
    } catch {
      // ignore storage errors
    }
  }
  return null;
}

export function writeSessionSwrCache(kind, scopeKey, data) {
  if (!kind || !scopeKey) return;
  const fullKey = `${SESSION_SWR_PREFIX}${kind}:${scopeKey}`;
  const serialized = JSON.stringify({ ts: Date.now(), data });
  try {
    localStorage.setItem(fullKey, serialized);
  } catch {
    try {
      sessionStorage.setItem(fullKey, serialized);
    } catch {
      // ignore quota / private-mode storage errors
    }
  }
}

export function clearAllReadingSwrCaches() {
  for (const store of [localStorage, sessionStorage]) {
    try {
      const toRemove = [];
      for (let i = 0; i < store.length; i++) {
        const k = store.key(i);
        if (k && k.startsWith(SESSION_SWR_PREFIX)) {
          toRemove.push(k);
        }
      }
      for (const k of toRemove) {
        store.removeItem(k);
      }
    } catch {
      // ignore storage errors
    }
  }
}

export function renderIndexSkeletonHtml(activeTab, { loggedIn = false } = {}) {
  let bodyHtml = '';
  if (activeTab === 'tags') {
    const cards = Array.from({ length: 6 })
      .map(
        () => `
        <div class="sk-tag-card">
          <span class="sk-bar sk-bar--title"></span>
          <span class="sk-bar sk-bar--line"></span>
          <span class="sk-bar sk-bar--line-med"></span>
          <span class="sk-bar sk-bar--meta"></span>
        </div>`
      )
      .join('');
    bodyHtml = `<div class="tag-grid" aria-hidden="true">${cards}</div>`;
  } else if (activeTab === 'dates') {
    const cells = Array.from({ length: 21 })
      .map(() => '<span class="sk-dates-cell"></span>')
      .join('');
    const rows = Array.from({ length: 3 })
      .map(
        () => `
        <div class="sk-date-row">
          <span class="sk-bar sk-bar--title" style="width: 34%"></span>
          <span class="sk-bar sk-bar--line"></span>
          <span class="sk-bar sk-bar--line-short"></span>
        </div>`
      )
      .join('');
    bodyHtml = `
      <div aria-hidden="true">
        <div class="sk-dates-cal">
          <span class="sk-bar sk-bar--title" style="width: 28%; margin-bottom: 0"></span>
          <div class="sk-dates-grid">${cells}</div>
        </div>
        ${rows}
      </div>`;
  } else if (activeTab === 'authors') {
    const cards = Array.from({ length: 2 })
      .map(
        () => `
        <div class="sk-author-card">
          <div class="sk-author-head">
            <span class="sk-avatar"></span>
            <div style="flex:1">
              <span class="sk-bar sk-bar--title" style="width: 45%; margin-bottom: 7px"></span>
              <span class="sk-bar sk-bar--line-short" style="width: 62%"></span>
            </div>
          </div>
          <span class="sk-bar sk-bar--line"></span>
          <span class="sk-bar sk-bar--line-med"></span>
        </div>`
      )
      .join('');
    bodyHtml = `<div class="sk-authors-grid" aria-hidden="true">${cards}</div>`;
  } else {
    const entries = Array.from({ length: 3 })
      .map(
        () => `
        <div class="sk-essay-entry">
          <span class="sk-bar sk-bar--line"></span>
          <span class="sk-bar sk-bar--line-med"></span>
          <span class="sk-bar sk-bar--line-short"></span>
          <div class="sk-essay-footer"><span class="sk-bar"></span></div>
        </div>`
      )
      .join('');
    bodyHtml = `<section class="essay-stream" aria-hidden="true">${entries}</section>`;
  }

  const summaryBarHtml =
    activeTab === 'tags'
      ? ''
      : `<div class="archive-summary-bar"><span class="sk-bar sk-bar--sub" aria-hidden="true"></span></div>`;

  return `
    <section class="index-header">
      <h1 class="index-title" aria-label="${escapeHtml(SITE_NAME)}">${SITE_LOGO_HTML}</h1>
    </section>
    ${renderBrowseTabsHtml(activeTab, { loggedIn })}
    ${summaryBarHtml}
    ${bodyHtml}
  `;
}

export function renderDetailSkeletonHtml({ title = '', subtitle = '', kicker = '' } = {}) {
  const kickerHtml = kicker
    ? `<div class="essay-kicker">${escapeHtml(kicker)}</div>`
    : '';
  const titleHtml = title
    ? `<h1 class="essay-title">${escapeHtml(title)}</h1>`
    : `<span class="sk-bar sk-bar--title" style="width: 44%; height: 24px; margin-bottom: 10px" aria-hidden="true"></span>`;
  const subHtml = subtitle
    ? `<p class="essay-meta">${escapeHtml(subtitle)}</p>`
    : `<span class="sk-bar sk-bar--sub" aria-hidden="true"></span>`;
  const entries = Array.from({ length: 3 })
    .map(
      () => `
      <div class="sk-essay-entry">
        <span class="sk-bar sk-bar--line"></span>
        <span class="sk-bar sk-bar--line"></span>
        <span class="sk-bar sk-bar--line-short"></span>
        <div class="sk-essay-footer"><span class="sk-bar"></span></div>
      </div>`
    )
    .join('');

  return `
    <header class="essay-header">
      ${kickerHtml}
      ${titleHtml}
      ${subHtml}
    </header>
    <section class="essay-stream" aria-hidden="true">${entries}</section>
  `;
}

export function createToastController(toastEl) {
  let timer = null;
  return function showToast(msg, duration = 2200) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add('is-visible');
    clearTimeout(timer);
    timer = setTimeout(() => toastEl.classList.remove('is-visible'), duration);
  };
}

export function initReadingTopbarAndSearch({
  state,
  getAllTags,
  guardUnsavedEdit,
  onTypographyChange,
  onSearchOpen,
  onSearchClose,
  onSearchNavigate,
}) {
  const typoTriggerEl = document.getElementById('typo-trigger');
  const typoPanelEl = document.getElementById('typo-panel');
  const typoCloseEl = document.getElementById('typo-close');
  const sizeToggleEl = document.getElementById('size-toggle');
  const themeToggleEl = document.getElementById('theme-toggle');
  const authorBadgeEl = document.getElementById('author-badge');
  const authorNameEl = document.getElementById('author-name');
  const searchTriggerEl = document.getElementById('search-trigger');
  const searchModalEl = document.getElementById('search-modal');
  const searchInputEl = document.getElementById('search-input');
  const searchResultsEl = document.getElementById('search-results');
  const fontButtons = Array.from(document.querySelectorAll('#typo-panel [data-font]'));

  function syncPrefsUI() {
    applyFontPrefs(state.prefs);
    if (state.user) applyAuthorAccent(state.user.color);
    for (const btn of fontButtons) {
      btn.classList.toggle('is-active', btn.dataset.font === state.prefs.font);
    }
    if (sizeToggleEl) {
      const label = SIZE_LABELS[state.prefs.size] || '正常';
      sizeToggleEl.title = `切换字号（当前：${label}）`;
    }
    if (themeToggleEl) {
      const isDark = state.prefs.theme === 'dark';
      themeToggleEl.title = isDark ? '切换日间模式' : '切换夜间模式';
      themeToggleEl.setAttribute('aria-label', isDark ? '切换日间模式' : '切换夜间模式');
    }
  }

  function syncUserHeader() {
    if (!authorBadgeEl || !authorNameEl) return;
    if (state.user) {
      applyAuthorAccent(state.user.color);
      authorNameEl.textContent = state.user.displayName || state.user.username || '';
      authorBadgeEl.classList.remove('hidden');
    } else {
      authorBadgeEl.classList.add('hidden');
    }
  }

  function setTypoExpanded(open) {
    typoTriggerEl?.classList.toggle('hidden', open);
    typoTriggerEl?.setAttribute('aria-expanded', open ? 'true' : 'false');
    typoPanelEl?.classList.toggle('hidden', !open);
  }

  typoTriggerEl?.addEventListener('click', () => setTypoExpanded(true));
  typoCloseEl?.addEventListener('click', () => setTypoExpanded(false));

  for (const btn of fontButtons) {
    btn.addEventListener('click', () => {
      state.prefs = { ...state.prefs, font: btn.dataset.font };
      saveStoredPrefs(state.prefs);
      syncPrefsUI();
      if (typeof onTypographyChange === 'function') onTypographyChange();
    });
  }

  sizeToggleEl?.addEventListener('click', () => {
    const idx = SIZE_ORDER.indexOf(state.prefs.size);
    const next = SIZE_ORDER[(idx + 1) % SIZE_ORDER.length];
    state.prefs = { ...state.prefs, size: next };
    saveStoredPrefs(state.prefs);
    syncPrefsUI();
    sizeToggleEl.classList.remove('is-flashing');
    void sizeToggleEl.offsetWidth;
    sizeToggleEl.classList.add('is-flashing');
    if (typeof onTypographyChange === 'function') onTypographyChange();
  });

  themeToggleEl?.addEventListener('click', () => {
    const nextTheme = state.prefs.theme === 'dark' ? 'light' : 'dark';
    state.prefs = { ...state.prefs, theme: nextTheme };
    saveStoredPrefs(state.prefs);
    syncPrefsUI();
  });

  // Search Modal
  let searchTimer = null;
  let searchSeq = 0;

  function highlightQueryHtml(text, query) {
    const raw = String(text || '');
    const q = String(query || '').trim();
    if (!q) return escapeHtml(raw);
    const escapedRe = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    try {
      const re = new RegExp(escapedRe, 'gi');
      let out = '';
      let lastIdx = 0;
      let m;
      while ((m = re.exec(raw)) !== null) {
        if (!m[0]) break;
        if (m.index > lastIdx) {
          out += escapeHtml(raw.slice(lastIdx, m.index));
        }
        out += `<mark class="search-mark">${escapeHtml(m[0])}</mark>`;
        lastIdx = m.index + m[0].length;
      }
      if (lastIdx < raw.length) {
        out += escapeHtml(raw.slice(lastIdx));
      }
      return out;
    } catch {
      return escapeHtml(raw);
    }
  }

  function renderSearchResults(query, { tags = [], notes = [], loading = false, error = '' } = {}) {
    if (!searchResultsEl) return;
    const q = String(query || '').trim();
    if (!q) {
      searchResultsEl.innerHTML =
        '<div class="search-empty-hint">输入关键词，在全部主题与思考中查找。</div>';
      return;
    }
    const sections = [];
    if (tags.length) {
      const chipsHtml = tags
        .map(
          (t) => `
            <a class="search-tag-chip" href="/nian/${encodeURIComponent(t.name)}">
              ${highlightQueryHtml(t.name, q)} <span class="search-tag-count">${t.count}</span>
            </a>
          `
        )
        .join('');
      sections.push(`
        <div class="search-section">
          <div class="search-section-label">主题</div>
          <div class="search-tag-list">${chipsHtml}</div>
        </div>
      `);
    }
    if (notes.length) {
      const itemsHtml = notes
        .map((n) => {
          const href = `/nian/${encodeURIComponent(n.tag)}#note-${n.id}`;
          return `
            <a class="search-note-item" href="${href}">
              <div class="search-note-snippet">${highlightQueryHtml(n.snippet, q)}</div>
              <div class="search-note-meta">
                <span class="search-note-tag"># ${escapeHtml(n.tag)}</span>
                <span>${formatShortDate(n.createdAt)}</span>
              </div>
            </a>
          `;
        })
        .join('');
      sections.push(`
        <div class="search-section">
          <div class="search-section-label">思考片段</div>
          <div class="search-note-list">${itemsHtml}</div>
        </div>
      `);
    } else if (loading) {
      sections.push('<div class="search-empty-hint">正在翻找……</div>');
    } else if (error) {
      sections.push(`<div class="search-empty-hint state-error">${escapeHtml(error)}</div>`);
    } else if (!tags.length) {
      sections.push('<div class="search-empty-hint">没有找到匹配的主题或思考。</div>');
    }
    searchResultsEl.innerHTML = sections.join('');

    for (const link of searchResultsEl.querySelectorAll('a[href]')) {
      link.addEventListener('click', (e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        const targetUrl = link.getAttribute('href') || '';
        if (typeof guardUnsavedEdit === 'function') {
          if (!guardUnsavedEdit(`search:${targetUrl}`, '当前编辑尚未保存，再次点击放弃并跳转')) {
            e.preventDefault();
            return;
          }
        }
        if (typeof onSearchNavigate === 'function' && targetUrl) {
          const handled = onSearchNavigate(targetUrl, closeSearchModal);
          if (handled) {
            e.preventDefault();
          }
        }
      });
    }
  }

  function openSearchModal() {
    if (!searchModalEl || !searchInputEl) return;
    searchModalEl.classList.remove('hidden');
    if (typeof onSearchOpen === 'function') onSearchOpen();
    searchInputEl.focus();
    searchInputEl.select();
  }

  function closeSearchModal() {
    searchModalEl?.classList.add('hidden');
    if (typeof onSearchClose === 'function') onSearchClose();
  }

  searchTriggerEl?.addEventListener('click', openSearchModal);
  for (const closer of document.querySelectorAll('[data-close-search]')) {
    closer.addEventListener('click', closeSearchModal);
  }
  searchInputEl?.addEventListener('input', () => {
    const q = String(searchInputEl.value || '').trim();
    clearTimeout(searchTimer);
    const seq = ++searchSeq;
    if (!q) {
      renderSearchResults('');
      return;
    }
    const allTags = typeof getAllTags === 'function' ? getAllTags() : [];
    const lower = q.toLowerCase();
    const localTags = allTags.filter((t) => t.name.toLowerCase().includes(lower)).slice(0, 12);
    renderSearchResults(q, { tags: localTags, notes: [], loading: true });

    searchTimer = setTimeout(async () => {
      try {
        const data = await apiFetch(`/nian/api/search?q=${encodeURIComponent(q)}`);
        if (seq !== searchSeq) return;
        renderSearchResults(q, { tags: data?.tags || localTags, notes: data?.notes || [] });
      } catch (err) {
        if (seq !== searchSeq) return;
        renderSearchResults(q, {
          tags: localTags,
          notes: [],
          error: localTags.length ? '' : err.message || '搜索失败',
        });
      }
    }, 240);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && searchModalEl && !searchModalEl.classList.contains('hidden')) {
      e.preventDefault();
      closeSearchModal();
      return;
    }
    if (
      e.key === '/' &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      searchModalEl?.classList.contains('hidden')
    ) {
      const active = document.activeElement;
      const isTyping =
        active &&
        (active.tagName === 'INPUT' ||
          active.tagName === 'TEXTAREA' ||
          active.isContentEditable);
      if (!isTyping) {
        e.preventDefault();
        openSearchModal();
      }
    }
  });

  initBrowseTabSwipe({ state });

  return { syncPrefsUI, syncUserHeader };
}

const TAB_SWIPE_ENTER_KEY = 'nian_tab_swipe_enter_v1';

export function resolveSwipeTabTarget({
  tabs = [],
  activeIndex = -1,
  dx = 0,
  dy = 0,
  durationMs = 200,
  viewportWidth = 390,
} = {}) {
  if (!Array.isArray(tabs) || tabs.length < 2) return null;
  if (activeIndex < 0 || activeIndex >= tabs.length) return null;
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  if (absX < 44 || absX <= absY * 1.35) return null;

  const distThreshold = Math.min(72, Math.max(52, viewportWidth * 0.2));
  const velocity = durationMs > 0 ? absX / durationMs : 0;
  const isFlick = durationMs <= 280 && absX >= 44 && velocity >= 0.35;
  if (absX < distThreshold && !isFlick) return null;

  // Swipe left (dx < 0) goes to next tab on the right; swipe right (dx > 0) goes to previous tab on the left
  const step = dx < 0 ? 1 : -1;
  const targetIndex = activeIndex + step;
  if (targetIndex < 0 || targetIndex >= tabs.length) return null;
  return {
    target: tabs[targetIndex],
    targetIndex,
    step,
    enterDir: step > 0 ? 'from-right' : 'from-left',
  };
}

export function computeSwipeIndicatorGeometry({ from, to, progress = 0 } = {}) {
  if (!from || !to) return null;
  const p = Math.max(0, Math.min(1, Number(progress) || 0));
  const leadP = 1 - (1 - p) * (1 - p);
  const trailP = p * p;
  const fromLeft = Number(from.left) || 0;
  const fromRight = fromLeft + (Number(from.width) || 0);
  const toLeft = Number(to.left) || 0;
  const toRight = toLeft + (Number(to.width) || 0);

  let left;
  let right;
  if (toLeft >= fromLeft) {
    left = fromLeft + (toLeft - fromLeft) * trailP;
    right = fromRight + (toRight - fromRight) * leadP;
  } else {
    left = fromLeft + (toLeft - fromLeft) * leadP;
    right = fromRight + (toRight - fromRight) * trailP;
  }
  return {
    left: Math.round(left * 10) / 10,
    width: Math.max(12, Math.round((right - left) * 10) / 10),
  };
}

function getBrowseTabIndicatorColor(anchorEl) {
  if (!anchorEl?.classList) return 'var(--accent)';
  if (anchorEl.classList.contains('browse-tab--star')) return 'var(--star-color)';
  if (anchorEl.classList.contains('browse-tab--fav')) return 'var(--fav-color)';
  return 'var(--accent)';
}

function getBrowseTabLabel(anchorEl) {
  if (!anchorEl) return '';
  const href = anchorEl.getAttribute?.('href') || '';
  if (href === '/nian' || href === '/nian/') return '主题';
  if (href === '/nian/dates' || href === '/nian/dates/') return '日期';
  if (href === '/nian/authors' || href === '/nian/authors/') return '作者';
  if (href === '/nian/stars' || href === '/nian/stars/') return '星标';
  if (href === '/nian/bookmarks' || href === '/nian/bookmarks/') return '私藏';
  const clone = anchorEl.cloneNode?.(true);
  if (clone?.querySelectorAll) {
    for (const c of clone.querySelectorAll('.browse-tab-count')) c.remove();
    return String(clone.textContent || '').replace(/\s+/g, ' ').trim();
  }
  return String(anchorEl.textContent || '').replace(/\s+/g, ' ').trim();
}

function hasHorizontallyScrollableAncestor(node) {
  let cur = node && node.nodeType === 1 ? node : node?.parentElement;
  while (cur && cur !== document.body && cur !== document.documentElement) {
    if (cur.scrollWidth > cur.clientWidth + 2) {
      const ox = window.getComputedStyle?.(cur)?.overflowX;
      if (ox === 'auto' || ox === 'scroll') return true;
    }
    cur = cur.parentElement;
  }
  return false;
}

export function initBrowseTabSwipe({
  state = null,
  appEl = typeof document !== 'undefined' ? document.getElementById('app') : null,
  navigate = (href) => {
    window.location.assign(href);
  },
} = {}) {
  if (typeof window === 'undefined' || typeof document === 'undefined' || !appEl) {
    return { destroy() {} };
  }

  let pillEl = null;
  let enterTimer = null;

  function prefersReducedMotion() {
    return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
  }

  function applySwipeEnterMotion() {
    let payload = null;
    try {
      const raw = window.sessionStorage?.getItem(TAB_SWIPE_ENTER_KEY);
      if (raw) {
        window.sessionStorage.removeItem(TAB_SWIPE_ENTER_KEY);
        payload = JSON.parse(raw);
      }
    } catch {
      payload = null;
    }
    if (!payload || prefersReducedMotion()) return;
    if (Date.now() - Number(payload.ts || 0) > 2500) return;
    const cls =
      payload.dir === 'from-right'
        ? 'is-swipe-enter-from-right'
        : payload.dir === 'from-left'
          ? 'is-swipe-enter-from-left'
          : '';
    if (!cls) return;
    appEl.classList.remove('is-swipe-enter-from-right', 'is-swipe-enter-from-left');
    appEl.classList.add(cls);
    const cleanup = () => {
      clearTimeout(enterTimer);
      appEl.classList.remove(cls);
    };
    appEl.addEventListener('animationend', cleanup, { once: true });
    enterTimer = setTimeout(cleanup, 260);
  }

  function ensurePill() {
    if (pillEl && pillEl.isConnected) return pillEl;
    pillEl = document.getElementById('tab-swipe-pill');
    if (!pillEl) {
      pillEl = document.createElement('div');
      pillEl.id = 'tab-swipe-pill';
      pillEl.className = 'tab-swipe-pill hidden';
      pillEl.setAttribute('aria-hidden', 'true');
      document.body.appendChild(pillEl);
    }
    return pillEl;
  }

  function hidePill() {
    if (!pillEl) return;
    pillEl.classList.add('hidden');
    pillEl.classList.remove('is-left', 'is-right', 'is-armed');
    pillEl.style.removeProperty('--swipe-progress');
  }

  let indicatorTimer = null;
  let activeNavEl = null;
  let activeContentNodes = [];

  function ensureTabIndicator(nav) {
    if (!nav) return null;
    let ind = nav.querySelector(':scope > .browse-tabs-indicator');
    if (!ind) {
      ind = document.createElement('span');
      ind.className = 'browse-tabs-indicator hidden';
      ind.setAttribute('aria-hidden', 'true');
      nav.appendChild(ind);
    }
    return ind;
  }

  function clearSwipeTargetHighlight(nav) {
    if (!nav) return;
    for (const el of nav.querySelectorAll('.browse-tab.is-swipe-target')) {
      el.classList.remove('is-swipe-target');
    }
  }

  function updateTabIndicator(g, targetIdx, progress, { snap = false } = {}) {
    if (!g?.nav || !g.tabs?.length) return;
    const fromTab = g.tabs[g.activeIndex];
    const toTab = g.tabs[targetIdx];
    if (!fromTab || !toTab) return;
    const geom = computeSwipeIndicatorGeometry({ from: fromTab, to: toTab, progress });
    if (!geom) return;
    clearTimeout(indicatorTimer);
    activeNavEl = g.nav;
    const ind = ensureTabIndicator(g.nav);
    if (!ind) return;
    g.nav.classList.add('is-swiping');
    ind.classList.remove('hidden');
    ind.classList.toggle('is-snapping', Boolean(snap && !prefersReducedMotion()));
    ind.style.transform = `translateX(${geom.left}px)`;
    ind.style.width = `${geom.width}px`;
    ind.style.backgroundColor = progress >= 0.55 ? toTab.color : fromTab.color;

    clearSwipeTargetHighlight(g.nav);
    if (progress >= 0.65 && toTab.el) {
      toTab.el.classList.add('is-swipe-target');
    }
  }

  function resetTabIndicator(g, { animate = false } = {}) {
    const nav = g?.nav || activeNavEl;
    if (!nav) return;
    clearTimeout(indicatorTimer);
    clearSwipeTargetHighlight(nav);
    const ind = nav.querySelector(':scope > .browse-tabs-indicator');
    const fromTab = g?.tabs?.[g.activeIndex];

    const finalize = () => {
      nav.classList.remove('is-swiping');
      if (ind) {
        ind.classList.add('hidden');
        ind.classList.remove('is-snapping');
        ind.style.removeProperty('transform');
        ind.style.removeProperty('width');
        ind.style.removeProperty('background-color');
      }
      if (activeNavEl === nav) activeNavEl = null;
    };

    if (!animate || !ind || !fromTab || prefersReducedMotion()) {
      finalize();
      return;
    }

    ind.classList.add('is-snapping');
    ind.style.transform = `translateX(${fromTab.left}px)`;
    ind.style.width = `${fromTab.width}px`;
    ind.style.backgroundColor = fromTab.color;
    indicatorTimer = setTimeout(finalize, 200);
  }

  function setContentTransform(nodes, shiftX, { transition = 'none', opacity = '' } = {}) {
    const targets = nodes?.length ? nodes : [appEl];
    for (const el of targets) {
      el.style.transition = transition;
      el.style.transform = `translateX(${shiftX}px)`;
      if (opacity !== '') el.style.opacity = opacity;
    }
  }

  function clearContentTransform(nodes = activeContentNodes, animate = false) {
    const targets = nodes?.length ? nodes : [appEl];
    if (!animate || prefersReducedMotion()) {
      for (const el of targets) {
        el.style.removeProperty('transition');
        el.style.removeProperty('transform');
        el.style.removeProperty('opacity');
      }
      if (nodes === activeContentNodes) activeContentNodes = [];
      return;
    }
    for (const el of targets) {
      el.style.transition = 'transform 0.18s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.18s ease';
      el.style.transform = 'translateX(0)';
      el.style.opacity = '1';
    }
    setTimeout(() => {
      for (const el of targets) {
        el.style.removeProperty('transition');
        el.style.removeProperty('transform');
        el.style.removeProperty('opacity');
      }
    }, 200);
    if (nodes === activeContentNodes) activeContentNodes = [];
  }

  function readBrowseTabs() {
    const nav = appEl.querySelector('nav.browse-tabs');
    if (!nav) return { nav: null, tabs: [], activeIndex: -1, contentNodes: [] };
    const navRect = nav.getBoundingClientRect();
    const anchors = Array.from(nav.querySelectorAll('a.browse-tab[href]'));
    const tabs = anchors.map((a) => {
      const r = a.getBoundingClientRect();
      return {
        el: a,
        href: a.getAttribute('href') || '',
        label: getBrowseTabLabel(a),
        active: a.classList.contains('is-active'),
        left: Math.round((r.left - navRect.left) * 10) / 10,
        width: Math.round(r.width * 10) / 10,
        color: getBrowseTabIndicatorColor(a),
      };
    });
    const activeIndex = tabs.findIndex((t) => t.active);
    const contentNodes = [];
    let sib = nav.nextElementSibling;
    while (sib) {
      contentNodes.push(sib);
      sib = sib.nextElementSibling;
    }
    return { nav, tabs, activeIndex, contentNodes };
  }

  function isInteractionBlocked(target) {
    if (state?.editingNoteId) return true;
    const searchModal = document.getElementById('search-modal');
    if (searchModal && !searchModal.classList.contains('hidden')) return true;
    const shareModal = document.getElementById('share-modal');
    if (shareModal && !shareModal.classList.contains('hidden')) return true;
    const typoPanel = document.getElementById('typo-panel');
    if (typoPanel && !typoPanel.classList.contains('hidden')) return true;
    const sel = window.getSelection?.();
    if (sel && !sel.isCollapsed && String(sel).trim()) return true;
    const el = target && typeof target.closest === 'function' ? target : target?.parentElement;
    if (el?.closest?.('input, textarea, select, [contenteditable], .inline-editor, .typo-bar')) {
      return true;
    }
    if (hasHorizontallyScrollableAncestor(el)) return true;
    return false;
  }

  let gesture = null;

  function onTouchStart(e) {
    if (!e.touches || e.touches.length !== 1) {
      gesture = null;
      return;
    }
    const touch = e.touches[0];
    const vw = window.innerWidth || 390;
    // Keep 28px screen edges free for OS back/forward gestures
    if (touch.clientX < 28 || touch.clientX > vw - 28) {
      gesture = null;
      return;
    }
    if (isInteractionBlocked(e.target)) {
      gesture = null;
      return;
    }
    const { nav, tabs, activeIndex, contentNodes } = readBrowseTabs();
    if (!nav || tabs.length < 2 || activeIndex < 0) {
      gesture = null;
      return;
    }
    activeContentNodes = contentNodes;
    gesture = {
      startX: touch.clientX,
      startY: touch.clientY,
      lastX: touch.clientX,
      lastY: touch.clientY,
      startTime: Date.now(),
      axis: null, // 'x' | 'y'
      nav,
      tabs,
      activeIndex,
      contentNodes,
      vw,
    };
  }

  function onTouchMove(e) {
    if (!gesture || !e.touches || e.touches.length !== 1) {
      if (gesture?.axis === 'x') {
        hidePill();
        resetTabIndicator(gesture, { animate: true });
        clearContentTransform(gesture.contentNodes, true);
      }
      gesture = null;
      return;
    }
    const touch = e.touches[0];
    gesture.lastX = touch.clientX;
    gesture.lastY = touch.clientY;
    const dx = touch.clientX - gesture.startX;
    const dy = touch.clientY - gesture.startY;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);

    if (!gesture.axis) {
      if (absX < 12 && absY < 12) return;
      if (absX > absY * 1.35) {
        gesture.axis = 'x';
      } else {
        gesture.axis = 'y';
        return;
      }
    }
    if (gesture.axis !== 'x') return;

    const step = dx < 0 ? 1 : -1;
    const targetIdx = gesture.activeIndex + step;
    if (targetIdx < 0 || targetIdx >= gesture.tabs.length) {
      hidePill();
      resetTabIndicator(gesture, { animate: false });
      clearContentTransform(gesture.contentNodes, false);
      return;
    }

    if (e.cancelable) e.preventDefault();

    const targetTab = gesture.tabs[targetIdx];
    const distThreshold = Math.min(72, Math.max(52, gesture.vw * 0.2));
    const progress = Math.min(1, absX / distThreshold);
    const armed = absX >= distThreshold;

    updateTabIndicator(gesture, targetIdx, progress, { snap: false });

    const pill = ensurePill();
    pill.textContent = step > 0 ? `${targetTab.label} →` : `← ${targetTab.label}`;
    pill.classList.remove('hidden', 'is-left', 'is-right');
    pill.classList.add(step > 0 ? 'is-right' : 'is-left');
    pill.classList.toggle('is-armed', armed);
    pill.style.setProperty('--swipe-progress', progress.toFixed(3));

    if (!prefersReducedMotion()) {
      const clampedShift = Math.max(-34, Math.min(34, dx * 0.22));
      setContentTransform(gesture.contentNodes, clampedShift.toFixed(1));
    }
  }

  function onTouchEnd() {
    if (!gesture) return;
    const g = gesture;
    gesture = null;
    if (g.axis !== 'x') return;

    const dx = g.lastX - g.startX;
    const dy = g.lastY - g.startY;
    const durationMs = Date.now() - g.startTime;
    const match = resolveSwipeTabTarget({
      tabs: g.tabs,
      activeIndex: g.activeIndex,
      dx,
      dy,
      durationMs,
      viewportWidth: g.vw,
    });

    if (!match || !match.target?.href) {
      hidePill();
      resetTabIndicator(g, { animate: true });
      clearContentTransform(g.contentNodes, true);
      return;
    }

    try {
      window.sessionStorage?.setItem(
        TAB_SWIPE_ENTER_KEY,
        JSON.stringify({ dir: match.enterDir, ts: Date.now() })
      );
    } catch {
      // ignore
    }

    // Snap underline indicator cleanly onto the destination tab before navigating
    updateTabIndicator(g, match.targetIndex, 1, { snap: true });
    hidePill();
    if (!prefersReducedMotion()) {
      setContentTransform(g.contentNodes, match.step > 0 ? -24 : 24, {
        transition: 'transform 0.13s ease-out, opacity 0.13s ease-out',
        opacity: '0.45',
      });
      setTimeout(() => navigate(match.target.href), 110);
    } else {
      navigate(match.target.href);
    }
  }

  function onTouchCancel() {
    if (gesture?.axis === 'x') {
      hidePill();
      resetTabIndicator(gesture, { animate: true });
      clearContentTransform(gesture.contentNodes, true);
    }
    gesture = null;
  }

  function onPageShow() {
    gesture = null;
    hidePill();
    resetTabIndicator(null, { animate: false });
    clearContentTransform(activeContentNodes, false);
  }

  applySwipeEnterMotion();
  document.addEventListener('touchstart', onTouchStart, { passive: true });
  document.addEventListener('touchmove', onTouchMove, { passive: false });
  document.addEventListener('touchend', onTouchEnd, { passive: true });
  document.addEventListener('touchcancel', onTouchCancel, { passive: true });
  window.addEventListener('pageshow', onPageShow);

  return {
    destroy() {
      document.removeEventListener('touchstart', onTouchStart);
      document.removeEventListener('touchmove', onTouchMove);
      document.removeEventListener('touchend', onTouchEnd);
      document.removeEventListener('touchcancel', onTouchCancel);
      window.removeEventListener('pageshow', onPageShow);
      hidePill();
      resetTabIndicator(null, { animate: false });
      clearContentTransform(activeContentNodes, false);
    },
  };
}

export function createInlineEditController({
  appEl,
  state,
  showToast,
  renderDetail,
  onAfterMutate,
  onAfterDelete,
  onSaveSuccess,
  onOpenEdit,
  getDefaultTag,
  getAllTags,
  onTagTrayOpen,
}) {
  let discardArmedKey = '';
  let discardArmedTimer = null;
  let lastInlineSelection = null;
  let paragraphEdit = null;
  let activeParagraphEl = null;
  let activeParagraphScrollY = 0;
  let saving = false;

  function clearActiveParagraph() {
    if (activeParagraphEl) {
      activeParagraphEl.classList.remove('is-pen-open');
      activeParagraphEl.style?.removeProperty('--pen-top');
      activeParagraphEl = null;
    }
    const stale = appEl?.querySelectorAll?.('.editable-paragraph.is-pen-open');
    if (stale?.length) {
      for (const el of stale) {
        el.classList.remove('is-pen-open');
        el.style?.removeProperty('--pen-top');
      }
    }
  }

  function isTouchParagraphTrigger(e) {
    if (typeof e?.pointerType === 'string' && e.pointerType) {
      return e.pointerType !== 'mouse';
    }
    return Boolean(window.matchMedia?.('(hover: none), (pointer: coarse)')?.matches);
  }

  function hasNonEmptySelection() {
    const sel = window.getSelection?.();
    return Boolean(sel && !sel.isCollapsed && String(sel).trim());
  }

  function clearDiscardArm() {
    discardArmedKey = '';
    clearTimeout(discardArmedTimer);
  }

  function resetEditState() {
    clearActiveParagraph();
    paragraphEdit = null;
    state.editingNoteId = null;
    state.editDraftContent = '';
    state.editTag = '';
    state.editTagTrayOpen = false;
    state.confirmDeleteId = null;
    lastInlineSelection = null;
    clearMarkdownSyntaxHighlights();
    clearDiscardArm();
  }

  function snapshotActiveEditorText() {
    if (!state.editingNoteId) return;
    const el = document.getElementById(`edit-content-${state.editingNoteId}`);
    if (el) state.editDraftContent = getPlainEditableText(el);
  }

  function closeEditor() {
    const id = state.editingNoteId;
    const index = paragraphEdit?.index;
    resetEditState();
    renderDetail();
    const selector = index === undefined ? ':not([data-paragraph])' : `[data-paragraph="${index}"]`;
    appEl.querySelector(`[data-edit-note="${id}"]${selector}:not([hidden])`)?.focus({ preventScroll: true });
  }

  function isInlineEditDirty() {
    if (!state.editingNoteId) return false;
    snapshotActiveEditorText();
    const orig = (state.notes || []).find((n) => n.id === state.editingNoteId);
    if (!orig) return false;
    const origContent = normalizeNoteContent(orig.content || '');
    const curContent = normalizeNoteContent(state.editDraftContent || '');
    if (paragraphEdit) return curContent !== paragraphEdit.original;
    const origTag = (orig.tags && orig.tags[0]) || (typeof getDefaultTag === 'function' ? getDefaultTag() : '') || '';
    const curTag = normalizeTagName(state.editTag || origTag);
    return origContent !== curContent || origTag !== curTag;
  }

  function guardUnsavedEdit(actionKey, message = '当前编辑尚未保存，再次点击放弃修改') {
    if (saving) {
      showToast('正在保存，请稍候');
      return false;
    }
    if (!isInlineEditDirty()) return true;
    if (discardArmedKey === actionKey) {
      clearDiscardArm();
      return true;
    }
    discardArmedKey = actionKey;
    clearTimeout(discardArmedTimer);
    discardArmedTimer = setTimeout(() => {
      discardArmedKey = '';
    }, 4200);
    showToast(message, 2800);
    return false;
  }

  function canEditNote(note) {
    if (!state.user) return false;
    return state.user.id === note.author?.id || state.user.role === 'admin';
  }

  function focusEditable(el, atStart = false) {
    if (!el) return;
    el.focus({ preventScroll: atStart });
    const sel = window.getSelection();
    if (!sel) return;
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(atStart);
    sel.removeAllRanges();
    sel.addRange(range);
  }

  function updateInlineFormatActiveButtons(editorEl) {
    const btns = Array.from(appEl.querySelectorAll('[data-edit-fmt]'));
    if (!btns.length) return;
    const sel = window.getSelection();
    if (
      !editorEl ||
      document.activeElement !== editorEl ||
      !sel ||
      sel.rangeCount === 0 ||
      !editorEl.contains(sel.anchorNode)
    ) {
      for (const btn of btns) btn.classList.remove('is-active');
      return;
    }
    const offsets = getPlainEditableSelection(editorEl);
    lastInlineSelection = offsets;
    const active = findEnclosingMarkdownSpans(
      getPlainEditableText(editorEl),
      offsets.start,
      offsets.end,
      { includeWholeLine: getStoredPrefs().emptyFormatMode === 'line' }
    );
    for (const btn of btns) {
      const kind = btn.dataset.editFmt;
      btn.classList.toggle('is-active', Boolean(active[kind]));
    }
  }

  function applyInlineEditFormat(editorEl, kind) {
    if (!editorEl) return;
    const res = toggleInlineMarkdownFormat(editorEl, kind, lastInlineSelection);
    if (!res) return;
    state.editDraftContent = res.text;
    lastInlineSelection = { start: res.start, end: res.end };
    updateInlineFormatActiveButtons(editorEl);
    updateMarkdownSyntaxHighlights(editorEl, { includeDivider: false });
  }

  function renderEntryContent(note) {
    if (!canEditNote(note)) return renderNoteMarkdown(note.content);
    const parts = normalizeNoteContent(note.content).split('\n\n');
    if (parts.length < 2) return renderNoteMarkdown(note.content);
    const blocks = parseNoteBlocks(note.content);
    const penBtn = (index) =>
      `<button type="button"
        class="paragraph-pen" data-edit-note="${note.id}" data-paragraph="${index}"
        aria-label="编辑第 ${index + 1} 段" title="编辑本段">${ICON_PENCIL}</button>`;
    return blocks
      .map((block) => {
        if (block.type === 'heading') {
          return `<p class="editable-paragraph"><strong>${renderInlineMarkdown(block.text)}</strong>${penBtn(block.startIndex)}</p>`;
        }
        if (block.type === 'list') {
          return `<ul class="md-list">${block.items
            .map(
              (item) =>
                `<li class="editable-paragraph">${renderInlineMarkdown(item.text)}${penBtn(item.lineIndex)}</li>`
            )
            .join('')}</ul>`;
        }
        if (block.type === 'table') {
          return renderMarkdownTableHtml(block);
        }
        return `<p class="editable-paragraph">${renderInlineMarkdown(block.text)}${penBtn(block.startIndex)}</p>`;
      })
      .join('');
  }

  function renderInlineEditorCard(note) {
    const activeTag =
      state.editTag ||
      (note.tags && note.tags[0]) ||
      (typeof getDefaultTag === 'function' ? getDefaultTag() : '') ||
      '';
    const isConfirmingDelete = state.confirmDeleteId === note.id;
    const allTags = typeof getAllTags === 'function' ? getAllTags() : [];

    let trayHtml = '';
    if (state.editTagTrayOpen) {
      const tagNames = [];
      const seen = new Set();
      const pushTag = (name) => {
        const clean = normalizeTagName(name);
        if (!clean) return;
        const k = clean.toLowerCase();
        if (seen.has(k)) return;
        seen.add(k);
        tagNames.push(clean);
      };
      if (activeTag) pushTag(activeTag);
      for (const t of allTags) pushTag(t.name);

      const chipsHtml = tagNames
        .map(
          (name) => `
            <button
              type="button"
              class="edit-tag-chip ${name === activeTag ? 'is-selected' : ''}"
              data-select-edit-tag="${escapeHtml(name)}"
            >${escapeHtml(name)}</button>
          `
        )
        .join('');

      trayHtml = `
        <div class="edit-tag-tray">
          <form id="edit-tag-form-${note.id}" class="edit-tag-capsule" data-edit-tag-form="${note.id}">
            <span class="edit-tag-hash" aria-hidden="true">#</span>
            <input
              id="edit-tag-input-${note.id}"
              class="edit-tag-input"
              type="text"
              maxlength="40"
              placeholder="输入新标签，或从下方选择…"
              autocomplete="off"
            />
            <button type="submit" class="edit-tag-confirm" title="确定" aria-label="确定">${ICON_CHECK}</button>
          </form>
          ${chipsHtml ? `<div class="edit-tag-chips" data-edit-tag-chips>${chipsHtml}</div>` : ''}
        </div>
      `;
    }

    const deleteControlsHtml = isConfirmingDelete
      ? `
          <button type="button" class="btn-delete-confirm" data-confirm-delete="${note.id}">确认删除</button>
          <button type="button" class="btn-subtle" data-cancel-delete="${note.id}">取消</button>
        `
      : `
          <button type="button" class="btn-delete-trigger" data-ask-delete="${note.id}">
            ${ICON_TRASH}
            <span>删除</span>
          </button>
        `;

    const editorHtml = `
        <div class="inline-editor">
          <div
            id="edit-content-${note.id}"
            class="inline-edit-body"
            contenteditable="plaintext-only"
            role="textbox"
            aria-multiline="true"
            aria-label="${paragraphEdit ? '编辑第 ' + (paragraphEdit.index + 1) + ' 段' : '编辑内容'}"
            spellcheck="false"
            data-placeholder="写点什么…"
          ></div>

          <div class="inline-edit-format-bar">
            <div class="inline-format-group" role="group" aria-label="插入格式">
              <span class="inline-format-label">插入</span>
              <button type="button" class="inline-fmt-btn fmt-btn-bold" data-edit-fmt="bold" title="粗体 (**文字**) · Ctrl+B" aria-label="粗体">B</button>
              <button type="button" class="inline-fmt-btn fmt-btn-italic" data-edit-fmt="italic" title="斜体 (*文字*) · Ctrl+I" aria-label="斜体">I</button>
              <button type="button" class="inline-fmt-btn fmt-btn-quote" data-edit-fmt="quote" title="行内引文 (\`文字\`) · Ctrl+E" aria-label="行内引文">${ICON_QUOTE}</button>
              ${
                EMOJI_STYLE === 'off'
                  ? ''
                  : `<div class="inline-emoji-anchor">
                <button type="button" class="inline-fmt-btn" data-edit-emoji-trigger title="插入表情" aria-label="插入表情" aria-expanded="false">${ICON_EMOJI}</button>
                <div class="inline-emoji-popover hidden" data-edit-emoji-popover role="dialog" aria-label="常用表情">
                  <div class="inline-emoji-grid">
                    ${getUserEmojiList(state?.user)
                      .map(
                        (item) =>
                          `<button type="button" class="inline-emoji-cell" data-edit-insert-emoji="${escapeHtml(item.emoji)}" title="${escapeHtml(item.label)}" aria-label="${escapeHtml(item.label)}">${renderEmojiVisualHtml(item, { className: 'emoji-picker-visual' })}</button>`
                      )
                      .join('')}
                  </div>
                </div>
              </div>`
              }
            </div>
            <span class="inline-edit-hint">回车即分段</span>
          </div>

          ${paragraphEdit ? '' : `<div class="inline-editor-tags">
            <div class="inline-tag-current-row">
              <div class="inline-tag-left">
                <span class="inline-tag-label">标签</span>
                <button
                  type="button"
                  class="edit-tag-pill ${state.editTagTrayOpen ? 'is-suspended' : ''}"
                  data-toggle-tag-tray="${note.id}"
                  title="${state.editTagTrayOpen ? '取消更换，恢复当前标签' : '点击更换标签'}"
                  aria-expanded="${state.editTagTrayOpen ? 'true' : 'false'}"
                >
                  <span class="edit-tag-dot" aria-hidden="true"></span>
                  <span>${escapeHtml(activeTag || '未选择')}</span>
                </button>
              </div>
            </div>
            ${trayHtml}
          </div>`}

          <div class="inline-editor-bar">
            ${paragraphEdit ? '' : `<div class="inline-delete-area">${deleteControlsHtml}</div>`}
            <div class="inline-save-area">
              <button type="button" class="btn-subtle" data-cancel-edit="${note.id}">取消</button>
              <button type="button" class="btn-save" data-save-edit="${note.id}">保存</button>
            </div>
          </div>
        </div>
    `;
    let body = editorHtml;
    if (paragraphEdit) {
      const beforeParts = paragraphEdit.parts.slice(0, paragraphEdit.index);
      const afterParts = paragraphEdit.parts.slice(paragraphEdit.index + 1);
      const beforeHtml = beforeParts.length ? renderNoteMarkdown(beforeParts.join('\n\n')) : '';
      const afterHtml = afterParts.length ? renderNoteMarkdown(afterParts.join('\n\n')) : '';
      body = `<div class="entry-content paragraph-edit-context">${beforeHtml}${editorHtml}${afterHtml}</div>`;
    }
    return `<article class="entry-block" id="note-${note.id}" data-note-id="${note.id}">${body}</article>`;
  }

  function hydrateActiveEditor() {
    if (state.editingNoteId) {
      const editorEl = document.getElementById(`edit-content-${state.editingNoteId}`);
      if (editorEl) {
        ensurePlainTextEditable(editorEl);
        editorEl.textContent = state.editDraftContent;
        updateMarkdownSyntaxHighlights(editorEl, { includeDivider: false });
      }
    } else {
      clearMarkdownSyntaxHighlights();
    }
  }

  function bindEditButtons() {
    for (const btn of appEl.querySelectorAll('[data-edit-note]')) {
      btn.addEventListener('click', () => {
        const id = Number(btn.dataset.editNote);
        if (state.editingNoteId && state.editingNoteId !== id) {
          if (!guardUnsavedEdit(`switch-edit:${id}`, '当前编辑尚未保存，再次点击放弃并切换编辑')) {
            return;
          }
        }
        const targetNote = (state.notes || []).find((n) => n.id === id);
        if (!targetNote) return;
        if (!canEditNote(targetNote) || btn.hidden) return;
        clearActiveParagraph();
        paragraphEdit = null;
        if (btn.hasAttribute('data-paragraph')) {
          const parts = normalizeNoteContent(targetNote.content).split('\n\n');
          const index = Number(btn.dataset.paragraph);
          paragraphEdit = { index, parts, original: parts[index], updatedAt: targetNote.updatedAt };
        }
        if (typeof onOpenEdit === 'function') onOpenEdit(targetNote);
        state.editingNoteId = id;
        state.editDraftContent = paragraphEdit?.original ?? targetNote.content ?? '';
        state.editTag =
          (targetNote.tags && targetNote.tags[0]) ||
          (typeof getDefaultTag === 'function' ? getDefaultTag() : '') ||
          '';
        state.editTagTrayOpen = false;
        state.confirmDeleteId = null;
        clearDiscardArm();
        renderDetail();
        focusEditable(document.getElementById(`edit-content-${id}`), Boolean(paragraphEdit));
      });
    }

    if (!state.editingNoteId) return;

    const activeId = state.editingNoteId;
    const editorEl = document.getElementById(`edit-content-${activeId}`);
    const saveBtn = appEl.querySelector(`[data-save-edit="${activeId}"]`);

    const inlineEmojiTrigger = appEl.querySelector('[data-edit-emoji-trigger]');
    const inlineEmojiPopover = appEl.querySelector('[data-edit-emoji-popover]');
    let isInsertingInlineEmoji = false;

    function closeInlineEmojiPopover() {
      inlineEmojiPopover?.classList.add('hidden');
      inlineEmojiTrigger?.classList.remove('is-active');
      inlineEmojiTrigger?.setAttribute('aria-expanded', 'false');
    }

    let inlineComposing = false;
    editorEl?.addEventListener('compositionstart', () => {
      inlineComposing = true;
      closeInlineEmojiPopover();
    });
    editorEl?.addEventListener('compositionend', () => {
      inlineComposing = false;
      state.editDraftContent = getPlainEditableText(editorEl);
      updateInlineFormatActiveButtons(editorEl);
      updateMarkdownSyntaxHighlights(editorEl, { includeDivider: false });
    });
    editorEl?.addEventListener('input', () => {
      if (!isInsertingInlineEmoji) {
        closeInlineEmojiPopover();
      }
      state.editDraftContent = getPlainEditableText(editorEl);
      if (!inlineComposing) {
        updateInlineFormatActiveButtons(editorEl);
        updateMarkdownSyntaxHighlights(editorEl, { includeDivider: false });
      }
    });
    editorEl?.addEventListener('keyup', () => {
      if (!inlineComposing) updateInlineFormatActiveButtons(editorEl);
    });
    editorEl?.addEventListener('mouseup', () => updateInlineFormatActiveButtons(editorEl));
    editorEl?.addEventListener('focus', () => updateInlineFormatActiveButtons(editorEl));
    editorEl?.addEventListener('blur', () => {
      for (const b of appEl.querySelectorAll('[data-edit-fmt]')) b.classList.remove('is-active');
    });
    editorEl?.addEventListener('paste', (e) => {
      const plain = e.clipboardData?.getData('text/plain');
      if (typeof plain !== 'string') return;
      e.preventDefault();
      const normalized = plain.replace(/\r\n?/g, '\n');
      if (document.queryCommandSupported?.('insertText')) {
        document.execCommand('insertText', false, normalized);
      } else {
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0) {
          sel.deleteFromDocument();
          sel.getRangeAt(0).insertNode(document.createTextNode(normalized));
          sel.collapseToEnd();
        }
      }
      state.editDraftContent = getPlainEditableText(editorEl);
      updateInlineFormatActiveButtons(editorEl);
      updateMarkdownSyntaxHighlights(editorEl, { includeDivider: false });
    });
    editorEl?.addEventListener('keydown', (e) => {
      if (inlineComposing || e.isComposing || e.keyCode === 229) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && !e.altKey) {
        const key = e.key.toLowerCase();
        const code = e.code;
        if (key === 'enter') {
          e.preventDefault();
          saveBtn?.click();
          return;
        }
        if (e.shiftKey) return;
        if (key === 'b' || code === 'KeyB') {
          e.preventDefault();
          applyInlineEditFormat(editorEl, 'bold');
          return;
        }
        if (key === 'i' || code === 'KeyI') {
          e.preventDefault();
          applyInlineEditFormat(editorEl, 'italic');
          return;
        }
        if (key === 'e' || code === 'KeyE') {
          e.preventDefault();
          applyInlineEditFormat(editorEl, 'quote');
          return;
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        if (!guardUnsavedEdit('cancel-edit-esc', '当前编辑尚未保存，再次按 Esc 放弃修改')) return;
        closeEditor();
      }
    });

    for (const btn of appEl.querySelectorAll('[data-edit-fmt]')) {
      btn.addEventListener('mousedown', (e) => e.preventDefault());
      btn.addEventListener('click', () => applyInlineEditFormat(editorEl, btn.dataset.editFmt));
    }

    inlineEmojiTrigger?.addEventListener('mousedown', (e) => e.preventDefault());
    inlineEmojiTrigger?.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = inlineEmojiPopover?.classList.contains('hidden');
      inlineEmojiPopover?.classList.toggle('hidden', !open);
      inlineEmojiTrigger.classList.toggle('is-active', Boolean(open));
      inlineEmojiTrigger.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    inlineEmojiPopover?.addEventListener('mousedown', (e) => e.preventDefault());
    for (const btn of appEl.querySelectorAll('[data-edit-insert-emoji]')) {
      btn.addEventListener('click', () => {
        isInsertingInlineEmoji = true;
        let res = null;
        try {
          res = insertPlainEditableText(editorEl, btn.dataset.editInsertEmoji, lastInlineSelection);
        } finally {
          isInsertingInlineEmoji = false;
        }
        if (res) {
          state.editDraftContent = res.text;
          lastInlineSelection = { start: res.start, end: res.end };
          updateInlineFormatActiveButtons(editorEl);
          updateMarkdownSyntaxHighlights(editorEl, { includeDivider: false });
        }
      });
    }

    appEl.querySelector('[data-toggle-tag-tray]')?.addEventListener('click', () => {
      snapshotActiveEditorText();
      state.editTagTrayOpen = !state.editTagTrayOpen;
      renderDetail();
      if (state.editTagTrayOpen) {
        if (typeof onTagTrayOpen === 'function') onTagTrayOpen();
        const isTouch = window.matchMedia?.('(pointer: coarse)')?.matches;
        if (!isTouch) {
          document.getElementById(`edit-tag-input-${activeId}`)?.focus();
        }
      }
    });

    for (const chip of appEl.querySelectorAll('[data-select-edit-tag]')) {
      chip.addEventListener('click', () => {
        snapshotActiveEditorText();
        state.editTag = chip.dataset.selectEditTag || '';
        state.editTagTrayOpen = false;
        renderDetail();
        focusEditable(document.getElementById(`edit-content-${activeId}`));
      });
    }

    const tagForm = appEl.querySelector(`[data-edit-tag-form="${activeId}"]`);
    const tagInput = document.getElementById(`edit-tag-input-${activeId}`);
    const tagChipsBox = appEl.querySelector('[data-edit-tag-chips]');
    tagInput?.addEventListener('input', () => {
      if (!tagChipsBox) return;
      const q = normalizeTagName(tagInput.value || '').toLowerCase();
      for (const chip of tagChipsBox.querySelectorAll('[data-select-edit-tag]')) {
        const name = (chip.dataset.selectEditTag || '').toLowerCase();
        chip.classList.toggle('hidden', Boolean(q) && !name.includes(q));
      }
    });
    tagInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        snapshotActiveEditorText();
        state.editTagTrayOpen = false;
        renderDetail();
      }
    });
    tagForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      const cleaned = normalizeTagName(tagInput?.value || '');
      if (!cleaned) {
        showToast('请输入标签名称');
        tagInput?.focus();
        return;
      }
      snapshotActiveEditorText();
      state.editTag = cleaned;
      state.editTagTrayOpen = false;
      renderDetail();
      focusEditable(document.getElementById(`edit-content-${activeId}`));
    });

    appEl.querySelector(`[data-cancel-edit="${activeId}"]`)?.addEventListener('click', () => {
      if (!guardUnsavedEdit('cancel-edit-btn', '当前编辑尚未保存，再次点击放弃修改')) return;
      closeEditor();
    });

    appEl.querySelector(`[data-ask-delete="${activeId}"]`)?.addEventListener('click', () => {
      snapshotActiveEditorText();
      state.confirmDeleteId = activeId;
      renderDetail();
    });
    appEl.querySelector(`[data-cancel-delete="${activeId}"]`)?.addEventListener('click', () => {
      snapshotActiveEditorText();
      state.confirmDeleteId = null;
      renderDetail();
    });
    appEl.querySelector(`[data-confirm-delete="${activeId}"]`)?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = '删除中…';
      try {
        await apiFetch(`/nian/api/notes/${activeId}`, { method: 'DELETE' });
        state.notes = state.notes.filter((n) => n.id !== activeId);
        if (typeof onAfterDelete === 'function') onAfterDelete(activeId);
        resetEditState();
        renderDetail();
        showToast('已删除');
        if (typeof onAfterMutate === 'function') await onAfterMutate();
      } catch (err) {
        showToast(err.message || '删除失败');
        btn.disabled = false;
        btn.textContent = '确认删除';
      }
    });

    saveBtn?.addEventListener('click', async () => {
      if (saving || inlineComposing) return;
      snapshotActiveEditorText();
      const content = normalizeNoteContent(state.editDraftContent);
      const tag = normalizeTagName(state.editTag);
      if (!content) {
        showToast(paragraphEdit ? '本段内容不能为空' : '内容不能为空');
        editorEl?.focus();
        return;
      }
      if (!paragraphEdit && !tag) {
        showToast('请选择一个标签');
        return;
      }
      const paragraph = paragraphEdit;
      const payload = paragraph
        ? { paragraph: { index: paragraph.index, updatedAt: paragraph.updatedAt, original: paragraph.original, text: content } }
        : { content, tags: [tag] };
      saving = true;
      const panel = saveBtn.closest('.inline-editor');
      panel.inert = true;
      saveBtn.disabled = true;
      saveBtn.textContent = '保存中…';
      try {
        const res = await apiFetch(`/nian/api/notes/${activeId}`, {
          method: 'PUT',
          body: payload,
        });
        const updatedContent = res?.note?.content || content;
        const savedTag = (res?.note?.tags && res.note.tags[0]) || tag;
        if (state.editingNoteId !== activeId || paragraphEdit !== paragraph) return;
        const note = state.notes.find(n => n.id === activeId);
        if (note && res.note.updatedAt) note.updatedAt = res.note.updatedAt;
        let toastText = '已保存';
        if (typeof onSaveSuccess === 'function') {
          const customMsg = onSaveSuccess({ noteId: activeId, updatedContent, savedTag });
          if (typeof customMsg === 'string' && customMsg) toastText = customMsg;
        } else {
          state.notes = state.notes.map((n) =>
            n.id === activeId ? { ...n, content: updatedContent, tags: paragraph ? n.tags : [savedTag] } : n
          );
        }
        closeEditor();
        showToast(toastText);
      } catch (err) {
        showToast(err.message || '保存失败');
        panel.inert = false;
        saveBtn.disabled = false;
        saveBtn.textContent = '保存';
        return;
      } finally {
        saving = false;
      }
      if (typeof onAfterMutate === 'function') {
        try { await onAfterMutate(); }
        catch { showToast('内容已保存，列表刷新失败'); }
      }
    });
  }

  document.addEventListener('click', (e) => {
    const pop = appEl?.querySelector?.('[data-edit-emoji-popover]:not(.hidden)');
    if (pop) {
      const trig = appEl?.querySelector?.('[data-edit-emoji-trigger]');
      if (!pop.contains(e.target) && (!trig || !trig.contains(e.target))) {
        pop.classList.add('hidden');
        trig?.classList.remove('is-active');
        trig?.setAttribute('aria-expanded', 'false');
      }
    }

    const target = e.target;
    const el = target && typeof target.closest === 'function' ? target : target?.parentElement;
    if (!el || typeof el.closest !== 'function') {
      clearActiveParagraph();
      return;
    }
    if (el.closest('.paragraph-pen')) {
      clearActiveParagraph();
      return;
    }
    if (el.closest('a, button, input, textarea, [contenteditable]')) {
      clearActiveParagraph();
      return;
    }
    const para = appEl?.contains?.(el) ? el.closest('.editable-paragraph') : null;
    if (!para || !isTouchParagraphTrigger(e) || hasNonEmptySelection()) {
      clearActiveParagraph();
      return;
    }
    const pen = para.querySelector('.paragraph-pen');
    if (!pen || pen.hidden) {
      clearActiveParagraph();
      return;
    }
    if (para === activeParagraphEl) {
      clearActiveParagraph();
      return;
    }
    clearActiveParagraph();
    const pRect = para.getBoundingClientRect();
    const penHeight = pen.offsetHeight || 28;
    if (pRect.height > 120 && typeof e.clientY === 'number') {
      const rawTop = e.clientY - pRect.top - penHeight / 2;
      const clampedTop = Math.max(2, Math.min(rawTop, Math.max(2, pRect.height - penHeight - 2)));
      para.style.setProperty('--pen-top', `${Math.round(clampedTop)}px`);
    } else {
      para.style.removeProperty('--pen-top');
    }
    para.classList.add('is-pen-open');
    activeParagraphEl = para;
    activeParagraphScrollY = window.scrollY || 0;
  });

  window.addEventListener(
    'scroll',
    () => {
      if (!activeParagraphEl) return;
      if (
        !activeParagraphEl.isConnected ||
        Math.abs((window.scrollY || 0) - activeParagraphScrollY) > 36
      ) {
        clearActiveParagraph();
      }
    },
    { passive: true }
  );

  document.addEventListener('selectionchange', () => {
    if (activeParagraphEl && hasNonEmptySelection()) {
      clearActiveParagraph();
    }
    if (!state.editingNoteId) return;
    const editorEl = document.getElementById(`edit-content-${state.editingNoteId}`);
    if (editorEl && document.activeElement === editorEl) {
      updateInlineFormatActiveButtons(editorEl);
    }
  });

  window.addEventListener('beforeunload', (e) => {
    if (isInlineEditDirty()) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  return {
    canEditNote,
    renderEntryContent,
    resetEditState,
    guardUnsavedEdit,
    renderInlineEditorCard,
    hydrateActiveEditor,
    bindEditButtons,
  };
}

const SHARE_TOPIC_HINT_KEY = 'nian_share_note_topic_hint_v1';

async function safeCopyText(text) {
  try {
    await copyTextSilently(text);
    return true;
  } catch {
    return false;
  }
}

export function isSitePrivate() {
  return SITE_CONFIG?.privacy?.siteVisibility === 'private_site';
}

export function canShareNote(note, { tagIsPublic = null } = {}) {
  if (!note || isSitePrivate()) return false;
  if (tagIsPublic === false) return false;
  if (note.isPublic === false) return false;
  return true;
}

function isTruthyQueryFlag(params, key) {
  if (!params.has(key)) return false;
  const val = String(params.get(key) ?? '').trim().toLowerCase();
  return val !== '0' && val !== 'false';
}

export function fullTextQuery(search = typeof window !== 'undefined' ? window.location.search : '') {
  const params = new URLSearchParams(search || '');
  return isTruthyQueryFlag(params, 'fulltext') ? '?fulltext' : '';
}

export function readPageQueryParams(
  { defaultOrder = 'asc', defaultView = '' } = {},
  search = typeof window !== 'undefined' ? window.location.search : ''
) {
  const params = new URLSearchParams(search || '');
  const fulltext = isTruthyQueryFlag(params, 'fulltext');
  const starred = isTruthyQueryFlag(params, 'starred');

  let order = defaultOrder === 'desc' ? 'desc' : 'asc';
  if (isTruthyQueryFlag(params, 'desc') && !isTruthyQueryFlag(params, 'asc')) {
    order = 'desc';
  } else if (isTruthyQueryFlag(params, 'asc') && !isTruthyQueryFlag(params, 'desc')) {
    order = 'asc';
  } else {
    const legacyOrder = String(params.get('order') || '').trim().toLowerCase();
    if (legacyOrder === 'asc' || legacyOrder === 'desc') order = legacyOrder;
  }

  const rawTag = String(params.get('tag') || '').trim();
  const rawView = String(params.get('view') || '').trim().toLowerCase();
  const view = rawView === 'grid' || rawView === 'list' ? rawView : defaultView;

  const rawNote = String(params.get('note') || '').trim();
  const parsedNote = /^\d+$/.test(rawNote) ? Number.parseInt(rawNote, 10) : NaN;
  const noteId = Number.isSafeInteger(parsedNote) && parsedNote > 0 ? parsedNote : null;

  return { fulltext, order, starred, tag: rawTag, view, noteId };
}

export function buildPageQueryString({
  defaultOrder = 'asc',
  order = defaultOrder,
  fulltext = false,
  starred = false,
  tag = '',
  view = '',
  defaultView = '',
  noteId = null,
} = {}) {
  const parts = [];
  const safeNoteId = Number(noteId);
  if (Number.isSafeInteger(safeNoteId) && safeNoteId > 0) {
    parts.push(`note=${safeNoteId}`);
  }
  const normDefaultOrder = defaultOrder === 'desc' ? 'desc' : 'asc';
  const normOrder = order === 'desc' ? 'desc' : 'asc';
  if (normDefaultOrder === 'asc' && normOrder === 'desc') {
    parts.push('desc=1');
  } else if (normDefaultOrder === 'desc' && normOrder === 'asc') {
    parts.push('asc=1');
  }
  if (fulltext) {
    parts.push('fulltext');
  }
  if (starred) {
    parts.push('starred=1');
  }
  const cleanTag = String(tag || '').trim();
  if (cleanTag) {
    parts.push(`tag=${encodeURIComponent(cleanTag)}`);
  }
  const cleanView = view === 'grid' || view === 'list' ? view : '';
  if (cleanView && cleanView !== defaultView) {
    parts.push(`view=${cleanView}`);
  }
  return parts.length ? `?${parts.join('&')}` : '';
}

export function syncPageUrlQuery(opts = {}) {
  if (typeof window === 'undefined' || !window.history?.replaceState) return;
  const nextSearch = buildPageQueryString(opts);
  const currentPath = window.location.pathname;
  const currentHash = window.location.hash || '';
  if (window.location.search === nextSearch) return;
  window.history.replaceState(window.history.state, '', `${currentPath}${nextSearch}${currentHash}`);
}

function getCurrentTopicNameFromPath(pathname = typeof window !== 'undefined' ? window.location.pathname : '') {
  const m = String(pathname || '').match(/^\/nian\/([^/]+)\/?$/);
  if (!m) return '';
  const reserved = new Set(['dates', 'authors', 'stars', 'bookmarks', 'write', 'api', 'assets', 'site-assets']);
  let decoded = m[1];
  try {
    decoded = decodeURIComponent(m[1]);
  } catch {
    // ignore
  }
  return reserved.has(decoded.toLowerCase()) ? '' : decoded;
}

export function buildCanonicalNoteShareUrl(
  note,
  {
    fallbackPath = typeof window !== 'undefined' ? window.location.pathname : '/nian/',
    origin = typeof window !== 'undefined' ? window.location.origin : '',
  } = {}
) {
  const id = Number(note?.id || 0);
  const primaryTag = Array.isArray(note?.tags) && note.tags[0] ? String(note.tags[0]).trim() : '';
  const path = primaryTag ? `/nian/${encodeURIComponent(primaryTag)}` : fallbackPath;
  const url = `${origin}${path}?note=${id}`;
  const currentTopic = getCurrentTopicNameFromPath(fallbackPath);
  const isRedirectedToTopic = Boolean(
    primaryTag && (!currentTopic || currentTopic.toLowerCase() !== primaryTag.toLowerCase())
  );
  return { url, tagName: primaryTag, isRedirectedToTopic };
}

function hasSeenTopicRedirectHint() {
  try {
    return window.localStorage?.getItem(SHARE_TOPIC_HINT_KEY) === '1';
  } catch {
    return true;
  }
}

function markTopicRedirectHintSeen() {
  try {
    window.localStorage?.setItem(SHARE_TOPIC_HINT_KEY, '1');
  } catch {
    // ignore
  }
}

export async function copyCanonicalNoteLink(
  note,
  { fallbackPath = window.location.pathname, showToast } = {}
) {
  const { url, tagName, isRedirectedToTopic } = buildCanonicalNoteShareUrl(note, { fallbackPath });
  const copied = await safeCopyText(url);
  if (!copied) {
    showToast?.('复制失败，请手动复制地址栏链接');
    return false;
  }
  if (isRedirectedToTopic && !hasSeenTopicRedirectHint()) {
    markTopicRedirectHintSeen();
    showToast?.(`已复制所属主题「${tagName}」的直达链接（单条链接统一指向主题页）`, 3600);
  } else {
    showToast?.('已复制该条笔记链接');
  }
  return true;
}

export function stripMarkdownToPlainText(rawText) {
  return String(rawText || '')
    .replace(/\r\n?/g, '\n')
    .split(/\n+/)
    .map((line) => line.trim())
    .filter((line) => Boolean(line) && !isTableDelimiterLine(line))
    .map((line) =>
      line
        .replace(/^#{1,6}[ \t]+/, '')
        .replace(/[ \t]+#+$/, '')
        .replace(/^-[ \t]+/, '')
        .replace(/\\\|/g, '|')
        .replace(/^\|+|\|+$/g, '')
        .replace(/\|/g, ' ')
        .replace(/`([^`\n]+?)`/g, '$1')
        .replace(/\*\*\*([^*\n]+?)\*\*\*/g, '$1')
        .replace(/\*\*([^*\n]+?)\*\*/g, '$1')
        .replace(/(^|[^*])\*([^*\n]+?)\*(?!\*)/g, '$1$2')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter(Boolean)
    .join(' ');
}

export function truncatePlainText(text, maxLen = 72) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  const chars = Array.from(clean);
  return chars.length > maxLen ? `${chars.slice(0, maxLen).join('')}…` : clean;
}

export function renderFeaturedNoteCardHtml({
  note,
  footerHtml = '',
  quoteLinksHtml = '',
  hasInList = true,
} = {}) {
  if (!note) return '';
  const locateBtnHtml = hasInList
    ? `<button type="button" class="featured-note-action" data-featured-locate="${note.id}" title="滚动到下方原文位置">定位到原文 ↓</button>`
    : '';
  return `
    <section class="featured-note-card" data-featured-note-card="${note.id}" aria-label="当前查看的笔记">
      <div class="featured-note-head">
        <span class="featured-note-badge">
          <span class="featured-note-dot" aria-hidden="true"></span>
          <span>当前查看</span>
        </span>
        <div class="featured-note-actions">
          ${locateBtnHtml}
          <button type="button" class="featured-note-action featured-note-close" data-featured-dismiss aria-label="关闭当前查看" title="关闭">关闭</button>
        </div>
      </div>
      <article class="entry-block featured-note-entry" data-featured-note-id="${note.id}">
        <div class="entry-content">${renderNoteMarkdown(note.content)}</div>
        ${footerHtml}
        ${quoteLinksHtml}
      </article>
    </section>
  `;
}

export function bindFeaturedNoteCard(appEl, { onDismiss, onLocate } = {}) {
  const card = appEl?.querySelector?.('[data-featured-note-card]');
  if (!card) return;
  card.querySelector('[data-featured-dismiss]')?.addEventListener('click', () => {
    onDismiss?.();
  });
  card.querySelector('[data-featured-locate]')?.addEventListener('click', (e) => {
    const id = Number(e.currentTarget.dataset.featuredLocate || 0);
    if (!id) return;
    const target = document.getElementById(`note-${id}`);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      target.classList.remove('is-anchor-highlight');
      void target.offsetWidth;
      target.classList.add('is-anchor-highlight');
      setTimeout(() => target.classList.remove('is-anchor-highlight'), 2200);
    }
    onLocate?.(id);
  });
}

export function createShareController({
  buttonEl = null,
  appEl = null,
  showToast = () => {},
  getPageShareDescriptor = () => null,
  getNotes = () => [],
  getTagIsPublic = () => null,
} = {}) {
  let modalEl = null;
  let currentMode = null; // 'page' | 'note'
  let pageDraft = null;
  let noteDraft = null;

  function close() {
    if (!modalEl) return;
    modalEl.classList.add('hidden');
    currentMode = null;
    pageDraft = null;
    noteDraft = null;
  }

  function ensureModal() {
    if (modalEl) return modalEl;
    modalEl = document.getElementById('share-modal');
    if (!modalEl) {
      modalEl = document.createElement('div');
      modalEl.id = 'share-modal';
      modalEl.className = 'share-modal hidden';
      modalEl.setAttribute('role', 'dialog');
      modalEl.setAttribute('aria-modal', 'true');
      modalEl.setAttribute('aria-label', '分享');
      document.body.appendChild(modalEl);
    }
    modalEl.addEventListener('click', (e) => {
      if (e.target === modalEl || e.target.closest('[data-share-close]')) {
        close();
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && modalEl && !modalEl.classList.contains('hidden')) {
        close();
      }
    });
    return modalEl;
  }

  function computeCurrentUrl() {
    if (currentMode === 'note' && noteDraft) {
      return noteDraft.url;
    }
    if (currentMode === 'page' && pageDraft) {
      const q = buildPageQueryString({
        defaultOrder: pageDraft.defaultOrder,
        order: pageDraft.supportsOrder ? pageDraft.order : pageDraft.defaultOrder,
        fulltext: pageDraft.supportsFulltext ? pageDraft.fulltext : false,
        starred: pageDraft.supportsStarred ? pageDraft.starred : false,
        tag: pageDraft.supportsTag && pageDraft.includeTag ? pageDraft.tag : '',
        view: pageDraft.supportsView ? pageDraft.view : '',
        defaultView: pageDraft.defaultView || '',
      });
      return `${window.location.origin}${pageDraft.path}${q}`;
    }
    return window.location.href;
  }

  function renderModal() {
    const el = ensureModal();
    const shareUrl = computeCurrentUrl();
    const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

    if (currentMode === 'note' && noteDraft) {
      const hintHtml = noteDraft.showFirstTimeTopicHint
        ? `<div class="share-hint-banner">单条笔记的分享链接会统一指向所属主题「${escapeHtml(noteDraft.tagName)}」，打开后将在页面顶部全文展示。</div>`
        : '';
      el.innerHTML = `
        <div class="share-sheet">
          <div class="share-sheet-head">
            <span class="share-sheet-title">分享这条思考</span>
            <button type="button" class="share-close-btn" data-share-close aria-label="关闭" title="关闭">×</button>
          </div>
          <div class="share-preview-box">
            <p class="share-preview-excerpt">${escapeHtml(noteDraft.excerpt || '（无正文摘录）')}</p>
            <div class="share-preview-meta">${escapeHtml(noteDraft.metaLine)}</div>
          </div>
          ${hintHtml}
          <div class="share-url-preview" title="${escapeHtml(shareUrl)}">${escapeHtml(shareUrl)}</div>
          <div class="share-actions-row">
            <button type="button" class="share-btn-primary" data-share-copy-url>复制链接</button>
            <button type="button" class="share-btn-secondary" data-share-copy-quote>复制摘录与链接</button>
            ${canNativeShare ? '<button type="button" class="share-btn-secondary" data-share-native>系统分享</button>' : ''}
          </div>
        </div>
      `;
    } else if (currentMode === 'page' && pageDraft) {
      const optionRows = [];
      if (pageDraft.supportsOrder) {
        optionRows.push(`
          <div class="share-option-row">
            <span class="share-option-label">排序方式</span>
            <div class="share-seg-group" role="group" aria-label="排序方式">
              <button type="button" class="share-seg-btn ${pageDraft.order === 'asc' ? 'is-active' : ''}" data-share-order="asc">从旧到新</button>
              <button type="button" class="share-seg-btn ${pageDraft.order === 'desc' ? 'is-active' : ''}" data-share-order="desc">从新到旧</button>
            </div>
          </div>
        `);
      }
      if (pageDraft.supportsFulltext) {
        optionRows.push(`
          <label class="share-option-row share-check-row">
            <span class="share-option-label">默认展开全部长文</span>
            <input type="checkbox" class="share-check-input" data-share-toggle="fulltext" ${pageDraft.fulltext ? 'checked' : ''} />
          </label>
        `);
      }
      if (pageDraft.supportsStarred) {
        optionRows.push(`
          <label class="share-option-row share-check-row">
            <span class="share-option-label">仅看本页星标</span>
            <input type="checkbox" class="share-check-input" data-share-toggle="starred" ${pageDraft.starred ? 'checked' : ''} />
          </label>
        `);
      }
      if (pageDraft.supportsTag && pageDraft.tag) {
        optionRows.push(`
          <label class="share-option-row share-check-row">
            <span class="share-option-label">保留主题筛选「${escapeHtml(pageDraft.tag)}」</span>
            <input type="checkbox" class="share-check-input" data-share-toggle="includeTag" ${pageDraft.includeTag ? 'checked' : ''} />
          </label>
        `);
      }
      if (pageDraft.supportsView) {
        optionRows.push(`
          <div class="share-option-row">
            <span class="share-option-label">目录视图</span>
            <div class="share-seg-group" role="group" aria-label="目录视图">
              <button type="button" class="share-seg-btn ${pageDraft.view === 'grid' ? 'is-active' : ''}" data-share-view="grid">卡片</button>
              <button type="button" class="share-seg-btn ${pageDraft.view === 'list' ? 'is-active' : ''}" data-share-view="list">列表</button>
            </div>
          </div>
        `);
      }

      el.innerHTML = `
        <div class="share-sheet">
          <div class="share-sheet-head">
            <span class="share-sheet-title">分享当前页面</span>
            <button type="button" class="share-close-btn" data-share-close aria-label="关闭" title="关闭">×</button>
          </div>
          <div class="share-preview-box">
            <p class="share-preview-title">${escapeHtml(pageDraft.title)}</p>
            ${pageDraft.subtitle ? `<div class="share-preview-meta">${escapeHtml(pageDraft.subtitle)}</div>` : ''}
          </div>
          ${optionRows.length ? `<div class="share-options">${optionRows.join('')}</div>` : ''}
          <div class="share-url-preview" title="${escapeHtml(shareUrl)}">${escapeHtml(shareUrl)}</div>
          <div class="share-actions-row">
            <button type="button" class="share-btn-primary" data-share-copy-url>复制链接</button>
            <button type="button" class="share-btn-secondary" data-share-copy-quote>复制标题与链接</button>
            ${canNativeShare ? '<button type="button" class="share-btn-secondary" data-share-native>系统分享</button>' : ''}
          </div>
        </div>
      `;
    } else {
      return;
    }

    el.classList.remove('hidden');

    for (const btn of el.querySelectorAll('[data-share-order]')) {
      btn.addEventListener('click', () => {
        if (!pageDraft) return;
        pageDraft.order = btn.dataset.shareOrder === 'desc' ? 'desc' : 'asc';
        renderModal();
      });
    }
    for (const btn of el.querySelectorAll('[data-share-view]')) {
      btn.addEventListener('click', () => {
        if (!pageDraft) return;
        pageDraft.view = btn.dataset.shareView === 'list' ? 'list' : 'grid';
        renderModal();
      });
    }
    for (const input of el.querySelectorAll('[data-share-toggle]')) {
      input.addEventListener('change', () => {
        if (!pageDraft) return;
        const key = input.dataset.shareToggle;
        if (key === 'fulltext' || key === 'starred' || key === 'includeTag') {
          pageDraft[key] = Boolean(input.checked);
          renderModal();
        }
      });
    }

    const finalizeNoteHint = () => {
      if (currentMode === 'note' && noteDraft?.showFirstTimeTopicHint) {
        markTopicRedirectHintSeen();
      }
    };

    el.querySelector('[data-share-copy-url]')?.addEventListener('click', async () => {
      const ok = await safeCopyText(computeCurrentUrl());
      finalizeNoteHint();
      close();
      showToast(ok ? '已复制分享链接' : '复制失败，请手动复制');
    });

    el.querySelector('[data-share-copy-quote]')?.addEventListener('click', async () => {
      const url = computeCurrentUrl();
      let payload = url;
      if (currentMode === 'note' && noteDraft) {
        const suffix = noteDraft.tagName ? `${SITE_NAME} · ${noteDraft.tagName}` : SITE_NAME;
        payload = noteDraft.excerpt ? `「${noteDraft.excerpt}」—— ${suffix}\n${url}` : `${suffix}\n${url}`;
      } else if (currentMode === 'page' && pageDraft) {
        payload = `${pageDraft.title}\n${url}`;
      }
      const ok = await safeCopyText(payload);
      finalizeNoteHint();
      close();
      showToast(ok ? '已复制到剪贴板' : '复制失败，请手动复制');
    });

    el.querySelector('[data-share-native]')?.addEventListener('click', async () => {
      const url = computeCurrentUrl();
      const title =
        currentMode === 'note' && noteDraft
          ? noteDraft.tagName
            ? `${noteDraft.tagName} · ${SITE_NAME}`
            : SITE_NAME
          : pageDraft?.title || SITE_NAME;
      const text =
        currentMode === 'note' && noteDraft
          ? noteDraft.excerpt
          : pageDraft?.subtitle || pageDraft?.title || '';
      try {
        finalizeNoteHint();
        await navigator.share({ title, text, url });
        close();
      } catch (err) {
        if (err?.name !== 'AbortError') {
          const ok = await safeCopyText(url);
          close();
          showToast(ok ? '已复制分享链接' : '分享取消');
        }
      }
    });
  }

  function openPageShare() {
    if (isSitePrivate()) return;
    const desc = getPageShareDescriptor?.();
    if (!desc || desc.disabled) return;
    currentMode = 'page';
    noteDraft = null;
    pageDraft = {
      title: desc.title || SITE_NAME,
      subtitle: desc.subtitle || '',
      path: desc.path || window.location.pathname,
      defaultOrder: desc.defaultOrder === 'desc' ? 'desc' : 'asc',
      order: desc.order === 'desc' ? 'desc' : 'asc',
      supportsOrder: Boolean(desc.supportsOrder),
      supportsFulltext: Boolean(desc.supportsFulltext),
      fulltext: Boolean(desc.fulltext),
      supportsStarred: Boolean(desc.supportsStarred),
      starred: Boolean(desc.starred),
      supportsTag: Boolean(desc.supportsTag && desc.tag),
      tag: desc.tag || '',
      includeTag: Boolean(desc.tag),
      supportsView: Boolean(desc.supportsView),
      view: desc.view || desc.defaultView || 'grid',
      defaultView: desc.defaultView || 'grid',
    };
    renderModal();
  }

  function openNoteShare(note) {
    const tagIsPublic = typeof getTagIsPublic === 'function' ? getTagIsPublic(note) : null;
    if (!canShareNote(note, { tagIsPublic })) return;
    const { url, tagName, isRedirectedToTopic } = buildCanonicalNoteShareUrl(note, {
      fallbackPath: window.location.pathname,
    });
    const plain = stripMarkdownToPlainText(note.content || '');
    const excerpt = truncatePlainText(plain, 84);
    const authorPart = note.author?.name ? `${note.author.name}` : '';
    const tagPart = tagName ? `主题「${tagName}」` : '';
    const metaLine = [authorPart, tagPart].filter(Boolean).join(' · ') || SITE_NAME;
    const showFirstTimeTopicHint = Boolean(isRedirectedToTopic && !hasSeenTopicRedirectHint());
    currentMode = 'note';
    pageDraft = null;
    noteDraft = {
      id: note.id,
      url,
      tagName,
      excerpt,
      metaLine,
      showFirstTimeTopicHint,
    };
    renderModal();
  }

  function syncButton() {
    if (!buttonEl) return;
    if (isSitePrivate()) {
      buttonEl.classList.add('hidden');
      return;
    }
    const desc = getPageShareDescriptor?.();
    const visible = Boolean(desc && !desc.disabled);
    buttonEl.classList.toggle('hidden', !visible);
  }

  buttonEl?.addEventListener('click', () => {
    openPageShare();
  });

  appEl?.addEventListener('click', (e) => {
    const target = e.target;
    const el = target && typeof target.closest === 'function' ? target : target?.parentElement;
    const btn = el?.closest?.('[data-share-note]');
    if (!btn) return;
    const id = Number(btn.dataset.shareNote || 0);
    if (!id) return;
    const list = typeof getNotes === 'function' ? getNotes() : [];
    const note = (list || []).find((n) => Number(n?.id) === id);
    if (!note) return;
    openNoteShare(note);
  });

  return {
    syncButton,
    openPageShare,
    openNoteShare,
    close,
  };
}

function createNoteNavigation(collapseButton, isBlocked, upIcon, downIcon) {
  const nav = document.createElement('nav');
  nav.className = 'note-navigation';
  nav.setAttribute('aria-label', '笔记跳转');
  nav.innerHTML = `
    <button type="button" aria-label="上一条笔记" aria-keyshortcuts="ArrowUp" title="上一条笔记（↑）">${upIcon}</button>
    <button type="button" aria-label="下一条笔记" aria-keyshortcuts="ArrowDown" title="下一条笔记（↓）">${downIcon}</button>`;
  const [previous, next] = nav.querySelectorAll('button');
  let items = [];
  let landedOn = null;
  let landingY = 0;

  function mount(articles) {
    items = articles;
    if (items.length < 2) {
      if (nav.contains(collapseButton)) document.body.appendChild(collapseButton);
      nav.remove();
      landedOn = null;
      return;
    }
    const stream = items[0].parentElement;
    if (nav.parentElement !== stream) {
      stream.prepend(nav);
      nav.prepend(collapseButton);
      landedOn = null;
    }
  }

  function readingIndex() {
    // Near the end of a short page several targets can share the same scroll position.
    if (landedOn !== null && Math.abs(window.scrollY - landingY) < 1) return landedOn;
    landedOn = null;
    const line = nav.getBoundingClientRect().bottom + 9;
    let low = 0;
    let high = items.length;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (items[mid].getBoundingClientRect().top <= line) low = mid + 1;
      else high = mid;
    }
    return Math.max(0, low - 1);
  }

  function sync(blocked) {
    if (!nav.isConnected) return;
    nav.hidden = blocked;
    if (blocked) return;
    const index = readingIndex();
    previous.disabled = index === 0;
    next.disabled = index === items.length - 1;
  }

  function jump(step) {
    if (!nav.isConnected || nav.hidden || isBlocked?.()) return false;
    const index = readingIndex() + step;
    const target = items[index];
    if (!target) return false;
    window.scrollTo({
      top: window.scrollY + target.getBoundingClientRect().top - nav.offsetHeight - 8,
      behavior: 'instant',
    });
    landedOn = index;
    landingY = window.scrollY;
    target.tabIndex = -1;
    target.focus({ preventScroll: true });
    sync(false);
    return true;
  }

  previous.addEventListener('click', () => jump(-1));
  next.addEventListener('click', () => jump(1));
  document.addEventListener('keydown', event => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229 ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        !nav.isConnected || nav.hidden || isBlocked?.()) return;
    if (event.target.isContentEditable || event.target.closest?.(
      'input, textarea, select, [role="textbox"], [role="dialog"], [role="slider"], [role="listbox"], .typo-bar, .tag-manage-panel'
    ) || window.getSelection()?.isCollapsed === false) return;
    const shareModal = document.getElementById('share-modal');
    if (shareModal && !shareModal.classList.contains('hidden')) return;
    const rect = nav.getBoundingClientRect();
    if (rect.bottom <= 0 || rect.top >= window.innerHeight) return;
    if (jump(event.key === 'ArrowDown' ? 1 : -1)) event.preventDefault();
  });
  return { mount, sync };
}

/**
 * Long-entry folding controller shared by /nian/:tag, /dates/:date, and /authors/:author.
 * Visual style: Paper-mist fade + centered hairline button with remaining character count
 * (Proposal A) paired with a subtle mid-read floating collapse button (Proposal D).
 */
export function createLongEntryFoldController({ rootEl, isBlocked } = {}) {
  const manualExpansion = new Map();
  let expandedArticles = [];
  let activeFloatingNoteId = null;
  let rafId = 0;
  let resizeTimer = null;

  const ICON_CHEVRON_DOWN = `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <polyline points="6 9 12 15 18 9" />
    </svg>
  `;
  const ICON_CHEVRON_UP = `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <polyline points="18 15 12 9 6 15" />
    </svg>
  `;

  let floatingBtn = document.getElementById('floating-collapse-btn');
  if (!floatingBtn) {
    floatingBtn = document.createElement('button');
    floatingBtn.id = 'floating-collapse-btn';
    floatingBtn.type = 'button';
    floatingBtn.className = 'floating-collapse-btn';
    floatingBtn.setAttribute('aria-label', '收起当前长文');
    floatingBtn.innerHTML = `${ICON_CHEVRON_UP}<span>收起长文</span>`;
    document.body.appendChild(floatingBtn);
  }
  const navigation = createNoteNavigation(floatingBtn, isBlocked, ICON_CHEVRON_UP, ICON_CHEVRON_DOWN);

  function getFoldHeightPx() {
    const vh = window.innerHeight || 780;
    return Math.round(Math.min(620, Math.max(380, vh * 0.66)));
  }

  function countParagraphChars(p) {
    const textChars = Array.from(String(p.textContent || '').replace(/\s+/g, '')).length;
    const emojiChars = p.querySelectorAll('.inline-emoji').length;
    return textChars + emojiChars;
  }

  function computeRemainingChars(contentEl, foldHeight) {
    const ps = contentEl.querySelectorAll('p');
    let totalChars = 0;
    let visibleChars = 0;
    const effectiveReadableHeight = Math.max(120, foldHeight - 36);

    for (const p of ps) {
      const c = countParagraphChars(p);
      totalChars += c;
      const top = p.offsetTop;
      const h = p.offsetHeight || 1;
      const bottom = top + h;
      if (bottom <= effectiveReadableHeight) {
        visibleChars += c;
      } else if (top < effectiveReadableHeight) {
        const ratio = Math.max(0, Math.min(1, (effectiveReadableHeight - top) / h));
        visibleChars += Math.floor(c * ratio);
      }
    }

    return Math.max(0, totalChars - visibleChars);
  }

  function ensureFoldStructure(article) {
    if (article.querySelector('.paragraph-edit-context')) return null;
    const contentEl = article.querySelector('.entry-content');
    if (!contentEl) return null;

    let viewport = article.querySelector('.entry-fold-viewport');
    if (!viewport) {
      viewport = document.createElement('div');
      viewport.className = 'entry-fold-viewport';
      contentEl.parentNode.insertBefore(viewport, contentEl);
      viewport.appendChild(contentEl);

      const fade = document.createElement('div');
      fade.className = 'entry-fold-fade';
      fade.setAttribute('aria-hidden', 'true');
      viewport.appendChild(fade);
    }

    let slot = article.querySelector('.entry-fold-slot');
    if (!slot) {
      slot = document.createElement('div');
      slot.className = 'entry-fold-slot';
      viewport.insertAdjacentElement('afterend', slot);
    }

    const footer = article.querySelector('.entry-footer');
    let collapseBtn = article.querySelector('[data-fold-collapse]');
    if (footer && !collapseBtn) {
      let leftBox = footer.querySelector('.entry-footer-left');
      if (!leftBox) {
        leftBox = document.createElement('div');
        leftBox.className = 'entry-footer-left';
        footer.insertBefore(leftBox, footer.firstChild);
      }
      collapseBtn = document.createElement('button');
      collapseBtn.type = 'button';
      collapseBtn.className = 'entry-collapse-inline hidden';
      collapseBtn.dataset.foldCollapse = article.dataset.noteId || '';
      collapseBtn.innerHTML = `${ICON_CHEVRON_UP}<span>收起</span>`;
      collapseBtn.addEventListener('click', () => {
        collapse(article.dataset.noteId || '');
      });
      leftBox.appendChild(collapseBtn);
    }

    return { contentEl, viewport, slot, footer, collapseBtn };
  }

  function updateFloating() {
    const blocked = Boolean(isBlocked?.());
    navigation.sync(blocked);
    if (!rootEl || blocked || !expandedArticles.length) {
      floatingBtn.classList.remove('is-visible');
      activeFloatingNoteId = null;
      return;
    }

    const vh = window.innerHeight || 780;
    let foundId = null;
    // Expanded articles are in reading order. Only one can surround the viewport.
    let low = 0;
    let high = expandedArticles.length;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (expandedArticles[mid].getBoundingClientRect().top < -120) low = mid + 1;
      else high = mid;
    }
    const article = expandedArticles[low - 1];
    if (article?.isConnected && article.getBoundingClientRect().bottom > vh + 80) {
      foundId = article.dataset.noteId;
    }

    activeFloatingNoteId = foundId;
    floatingBtn.classList.toggle('is-visible', Boolean(foundId));
  }

  function apply() {
    if (!rootEl) return;
    expandedArticles = [];
    const fullText = Boolean(fullTextQuery());
    const articles = rootEl.querySelectorAll('.entry-block[data-note-id]');
    navigation.mount(articles);
    if (!articles.length) {
      updateFloating();
      return;
    }

    const foldHeight = getFoldHeightPx();
    const foldThreshold = foldHeight + 150;

    // Pass 1 (DOM writes): prepare fold wrappers and CSS variable for every article
    const items = [];
    for (const article of articles) {
      const noteId = String(article.dataset.noteId || '');
      if (!noteId) continue;
      const parts = ensureFoldStructure(article);
      if (!parts) continue;
      article.style.setProperty('--fold-height', `${foldHeight}px`);
      items.push({ article, noteId, ...parts });
    }

    // Pass 2 (DOM reads): batch all layout measurements to avoid layout thrashing
    const measurements = items.map((item) => {
      const fullHeight = item.contentEl.scrollHeight;
      const remaining =
        fullHeight > foldThreshold ? computeRemainingChars(item.contentEl, foldHeight) : 0;
      const isLong = fullHeight > foldThreshold && remaining >= 80;
      const folded = isLong && !(manualExpansion.get(item.noteId) ?? fullText);
      const pens = item.contentEl.querySelectorAll('.paragraph-pen');
      const readableBottom = folded && pens.length
        ? item.viewport.getBoundingClientRect().top + foldHeight -
          parseFloat(getComputedStyle(item.viewport).getPropertyValue('--fold-fade-height'))
        : Infinity;
      return {
        ...item,
        remaining, isLong, folded,
        pens: Array.from(pens, pen => ({
          pen, clipped: folded && pen.parentElement.getBoundingClientRect().bottom > readableBottom,
        })),
      };
    });

    // Pass 3 (DOM writes): apply fold/expanded states and buttons
    for (const item of measurements) {
      const { article, noteId, slot, footer, collapseBtn, remaining, isLong } = item;
      for (const { pen, clipped } of item.pens) {
        pen.hidden = clipped;
        if (clipped) {
          pen.parentElement?.classList.remove('is-pen-open');
          pen.parentElement?.style?.removeProperty('--pen-top');
        }
      }
      if (!isLong) {
        article.classList.remove('is-folded');
        slot.innerHTML = '';
        collapseBtn?.classList.add('hidden');
        footer?.classList.remove('has-collapse-left');
        continue;
      }

      if (!item.folded) {
        expandedArticles.push(article);
        article.classList.remove('is-folded');
        slot.innerHTML = '';
        collapseBtn?.classList.remove('hidden');
        footer?.classList.add('has-collapse-left');
      } else {
        article.classList.add('is-folded');
        collapseBtn?.classList.add('hidden');
        footer?.classList.remove('has-collapse-left');
        slot.innerHTML = `
          <div class="entry-fold-bar">
            <button type="button" class="entry-fold-btn" data-fold-expand="${escapeHtml(noteId)}">
              <span>展开全文</span>
              <span class="entry-fold-sep" aria-hidden="true">·</span>
              <span class="entry-fold-rem">余 ${formatCharCount(remaining)}</span>
              ${ICON_CHEVRON_DOWN}
            </button>
          </div>
        `;
        slot.querySelector('[data-fold-expand]')?.addEventListener('click', () => {
          manualExpansion.set(noteId, true);
          apply();
        });
      }
    }

    updateFloating();
  }

  function collapse(noteId) {
    const id = String(noteId || '');
    if (!id) return;
    manualExpansion.set(id, false);
    apply();
    const article = rootEl?.querySelector(`.entry-block[data-note-id="${id}"]`);
    if (article) {
      const rect = article.getBoundingClientRect();
      if (rect.top < 72) {
        const targetY = window.scrollY + rect.top - 84;
        window.scrollTo({ top: Math.max(0, targetY), behavior: 'smooth' });
      }
    }
    updateFloating();
  }

  function refresh() {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(() => {
      rafId = 0;
      apply();
    });
  }

  function reset() {
    navigation.mount([]);
    manualExpansion.clear();
    expandedArticles = [];
    activeFloatingNoteId = null;
    floatingBtn.classList.remove('is-visible');
  }

  floatingBtn.addEventListener('click', () => {
    if (activeFloatingNoteId) {
      collapse(activeFloatingNoteId);
    }
  });

  window.addEventListener('scroll', updateFloating, { passive: true });
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(apply, 120);
  });
  document.fonts?.addEventListener('loadingdone', refresh);

  return {
    apply,
    refresh,
    reset,
    collapse,
    updateFloating,
  };
}

/**
 * Aggregates an array of notes into daily Beijing-time activity buckets
 * `[{ date: 'YYYY-MM-DD', count, charCount }]`.
 */
export function aggregateNotesToDailyActivity(notes) {
  const byDate = new Map();
  for (const n of notes || []) {
    const key = getBeijingDateKey(n.createdAt);
    if (!key) continue;
    const prev = byDate.get(key) || { date: key, count: 0, charCount: 0 };
    prev.count += 1;
    prev.charCount += String(n.content || '').replace(/\s+/g, '').length;
    byDate.set(key, prev);
  }
  return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
}

function getHeatmapLevel(val, maxVal) {
  if (!val || val <= 0 || !maxVal || maxVal <= 0) return 0;
  if (maxVal <= 4) return Math.min(4, Math.max(1, Math.ceil((val / maxVal) * 4)));
  const r = val / maxVal;
  if (r <= 0.25) return 1;
  if (r <= 0.52) return 2;
  if (r <= 0.78) return 3;
  return 4;
}

function formatUtcDateKey(utcDate) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${utcDate.getUTCFullYear()}-${pad(utcDate.getUTCMonth() + 1)}-${pad(utcDate.getUTCDate())}`;
}

/**
 * Renders a restrained, GitHub-style stationery activity heatmap.
 * Supports two metrics: `'count'` (default, 条数) and `'chars'` (字数).
 */
export function renderActivityHeatmapHtml({
  id = 'heatmap',
  activity = [],
  metric = 'count',
  weeks = 26,
  selectedDate = '',
  accentStyle = '',
  compact = false,
} = {}) {
  const mode = metric === 'chars' ? 'chars' : 'count';
  const actMap = new Map();
  let latestActDate = '';
  for (const item of activity || []) {
    if (!item || !item.date) continue;
    actMap.set(item.date, {
      count: Number(item.count || 0),
      charCount: Number(item.charCount || 0),
    });
    if (item.date > latestActDate) latestActDate = item.date;
  }

  // Anchor end date to Beijing today (or latest activity date if later)
  const todayKey = getBeijingDateKey(Date.now());
  const anchorKey = latestActDate && latestActDate > todayKey ? latestActDate : todayKey;
  const m = String(anchorKey || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const endUtc = m
    ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
    : new Date();

  // Align rightmost column to end on Sunday of the anchor week; start on Monday `weeks - 1` weeks earlier
  const endDowMon = (endUtc.getUTCDay() + 6) % 7; // Mon=0 .. Sun=6
  const endSundayUtc = new Date(endUtc.getTime() + (6 - endDowMon) * 86400000);
  const totalCols = Math.max(12, Math.min(52, Number(weeks) || 26));
  const startMondayUtc = new Date(endSundayUtc.getTime() - (totalCols * 7 - 1) * 86400000);

  let maxVal = 0;
  let rangeDays = 0;
  let rangeCount = 0;
  let rangeChars = 0;

  const colDays = [];
  for (let col = 0; col < totalCols; col++) {
    const days = [];
    for (let row = 0; row < 7; row++) {
      const cellUtc = new Date(startMondayUtc.getTime() + (col * 7 + row) * 86400000);
      const key = formatUtcDateKey(cellUtc);
      const isFuture = cellUtc.getTime() > endUtc.getTime();
      const rec = !isFuture ? actMap.get(key) : null;
      const count = rec ? rec.count : 0;
      const charCount = rec ? rec.charCount : 0;
      const val = mode === 'chars' ? charCount : count;
      if (val > maxVal) maxVal = val;
      if (count > 0) {
        rangeDays += 1;
        rangeCount += count;
        rangeChars += charCount;
      }
      days.push({
        key,
        month: cellUtc.getUTCMonth() + 1,
        day: cellUtc.getUTCDate(),
        isFuture,
        count,
        charCount,
        val,
      });
    }
    colDays.push(days);
  }

  // Month labels above columns where a new month starts (minimum 3-col spacing to avoid collision)
  const monthLabels = new Array(totalCols).fill('');
  let prevMonth = -1;
  let lastLabelCol = -4;
  for (let col = 0; col < totalCols; col++) {
    const firstValid = colDays[col].find((d) => !d.isFuture) || colDays[col][0];
    const mon = firstValid.month;
    if (mon !== prevMonth && col - lastLabelCol >= 3) {
      monthLabels[col] = `${mon}月`;
      lastLabelCol = col;
    }
    prevMonth = mon;
  }

  const monthsHtml = monthLabels
    .map((lbl) => `<span class="hm-month-cell">${escapeHtml(lbl)}</span>`)
    .join('');

  const colsHtml = colDays
    .map((days) => {
      const cellsHtml = days
        .map((d) => {
          if (d.isFuture) {
            return '<span class="hm-cell is-future" aria-hidden="true"></span>';
          }
          const level = getHeatmapLevel(d.val, maxVal);
          const weekday = getWeekdayFromDateKey(d.key);
          const dots = formatDateDots(d.key);
          const tip =
            d.count > 0
              ? `${dots} ${weekday} · ${d.count} 条 · ${formatCharCount(d.charCount)}`
              : `${dots} ${weekday} · 无更新`;
          const isSelected = Boolean(selectedDate && selectedDate === d.key);
          if (d.count > 0) {
            return `<button type="button" class="hm-cell is-lvl-${level} ${isSelected ? 'is-selected' : ''}" data-hm-date="${escapeHtml(d.key)}" data-hm-tip="${escapeHtml(tip)}" title="${escapeHtml(tip)}" aria-label="${escapeHtml(tip)}"></button>`;
          }
          return `<span class="hm-cell is-lvl-0" data-hm-tip="${escapeHtml(tip)}" title="${escapeHtml(tip)}"></span>`;
        })
        .join('');
      return `<div class="hm-col">${cellsHtml}</div>`;
    })
    .join('');

  const summaryText =
    mode === 'chars'
      ? `${rangeDays} 天更新 · ${formatCharCount(rangeChars)}`
      : `${rangeDays} 天更新 · ${rangeCount} 条`;

  let initialReadout = '轻触或悬停色块查看当日更新';
  if (selectedDate && actMap.has(selectedDate)) {
    const r = actMap.get(selectedDate);
    initialReadout = `${formatDateDots(selectedDate)} ${getWeekdayFromDateKey(selectedDate)} · ${r.count} 条 · ${formatCharCount(r.charCount)}`;
  }

  return `
    <section
      class="activity-heatmap ${compact ? 'is-compact' : ''}"
      data-heatmap-id="${escapeHtml(id)}"
      ${accentStyle ? `style="${accentStyle}"` : ''}
      aria-label="更新热力图"
    >
      <div class="hm-head">
        <span class="hm-summary">${escapeHtml(summaryText)}</span>
        <div class="hm-metric-switch" role="group" aria-label="统计维度">
          <button
            type="button"
            class="hm-metric-btn ${mode === 'count' ? 'is-active' : ''}"
            data-hm-metric="count"
            aria-pressed="${mode === 'count' ? 'true' : 'false'}"
          >按条数</button>
          <button
            type="button"
            class="hm-metric-btn ${mode === 'chars' ? 'is-active' : ''}"
            data-hm-metric="chars"
            aria-pressed="${mode === 'chars' ? 'true' : 'false'}"
          >按字数</button>
        </div>
      </div>

      <div class="hm-body">
        <div class="hm-weekdays" aria-hidden="true">
          <span>一</span>
          <span></span>
          <span>三</span>
          <span></span>
          <span>五</span>
          <span></span>
          <span></span>
        </div>
        <div class="hm-scroll" data-hm-scroll>
          <div class="hm-months" style="--hm-cols: ${totalCols};">${monthsHtml}</div>
          <div class="hm-grid" style="--hm-cols: ${totalCols};">${colsHtml}</div>
        </div>
      </div>

      <div class="hm-foot">
        <span class="hm-readout" data-hm-readout>${escapeHtml(initialReadout)}</span>
        <div class="hm-legend" aria-hidden="true">
          <span>少</span>
          <span class="hm-cell is-lvl-0"></span>
          <span class="hm-cell is-lvl-1"></span>
          <span class="hm-cell is-lvl-2"></span>
          <span class="hm-cell is-lvl-3"></span>
          <span class="hm-cell is-lvl-4"></span>
          <span>多</span>
        </div>
      </div>
    </section>
  `;
}

export function buildNoteQuoteHref(ref) {
  if (!ref || !ref.id) return '/nian';
  if (ref.tag) {
    return `/nian/${encodeURIComponent(ref.tag)}#note-${ref.id}`;
  }
  const dateKey = getBeijingDateKey(ref.createdAt);
  if (dateKey) {
    return `/nian/dates/${encodeURIComponent(dateKey)}#note-${ref.id}`;
  }
  return `/nian#note-${ref.id}`;
}

export function buildNoteReplyWriteHref(note, fallbackTag = '') {
  const params = new URLSearchParams();
  params.set('replyTo', String(note.id));
  const tag = (note.tags && note.tags[0]) || fallbackTag || '';
  if (tag) params.set('presetTag', tag);
  params.set('new', '1');
  return `/nian/write/?${params.toString()}`;
}

export function renderNoteQuoteLinksHtml(note) {
  const replyTo = note?.replyTo || null;
  const replies = Array.isArray(note?.replies) ? note.replies : [];
  if (!replyTo && !replies.length) return '';

  const blocks = [];

  if (replyTo && replyTo.id) {
    const href = buildNoteQuoteHref(replyTo);
    const metaParts = [];
    const parentAuthor = replyTo.authorName || replyTo.author?.name || '';
    if (parentAuthor) metaParts.push(parentAuthor);
    if (replyTo.tag) metaParts.push(`# ${replyTo.tag}`);
    const metaHtml = metaParts.length
      ? `<span class="entry-quote-meta">${escapeHtml(metaParts.join(' · '))}</span>`
      : '';

    blocks.push(`
      <div class="entry-quote-group entry-quote-group--parent">
        <span class="entry-quote-label">引自原文</span>
        <a class="entry-quote-link" href="${href}" data-quote-note-id="${replyTo.id}">
          <span class="entry-quote-snippet">${renderCustomEmojis(escapeHtml(replyTo.snippet || '（查看原文）'))}</span>
          ${metaHtml}
        </a>
      </div>
    `);
  }

  if (replies.length) {
    const itemsHtml = replies
      .map((r) => {
        const href = buildNoteQuoteHref(r);
        const metaParts = [];
        const replyAuthor = r.authorName || r.author?.name || '';
        if (replyAuthor) metaParts.push(replyAuthor);
        if (r.tag) metaParts.push(`# ${r.tag}`);
        const metaHtml = metaParts.length
          ? `<span class="entry-quote-meta">${escapeHtml(metaParts.join(' · '))}</span>`
          : '';
        return `
          <a class="entry-quote-link" href="${href}" data-quote-note-id="${r.id}">
            <span class="entry-quote-snippet">${renderCustomEmojis(escapeHtml(r.snippet || '（查看引用笔记）'))}</span>
            ${metaHtml}
          </a>
        `;
      })
      .join('');

    blocks.push(`
      <div class="entry-quote-group entry-quote-group--children">
        <span class="entry-quote-label">被引用 · ${replies.length}</span>
        <div class="entry-quote-list">${itemsHtml}</div>
      </div>
    `);
  }

  return `<aside class="entry-quote-links" aria-label="笔记引用关联">${blocks.join('')}</aside>`;
}

export function bindQuoteLinkClicks(container, { onNavigate } = {}) {
  if (!container) return;
  for (const link of container.querySelectorAll('[data-quote-note-id]')) {
    link.addEventListener('click', (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const noteId = link.dataset.quoteNoteId;
      const href = link.getAttribute('href') || '';
      const samePageTarget = noteId ? document.getElementById(`note-${noteId}`) : null;
      if (samePageTarget) {
        e.preventDefault();
        try {
          window.history.replaceState({}, '', `#note-${noteId}`);
        } catch {
          // ignore
        }
        samePageTarget.scrollIntoView({ behavior: 'smooth', block: 'center' });
        samePageTarget.classList.remove('is-anchor-highlight');
        void samePageTarget.offsetWidth;
        samePageTarget.classList.add('is-anchor-highlight');
        setTimeout(() => samePageTarget.classList.remove('is-anchor-highlight'), 2200);
        return;
      }
      if (typeof onNavigate === 'function' && href) {
        const handled = onNavigate(href);
        if (handled) {
          e.preventDefault();
        }
      }
    });
  }
}

export function bindActivityHeatmaps(container, { onMetricChange, onSelectDate } = {}) {
  if (!container) return;
  for (const hm of container.querySelectorAll('[data-heatmap-id]')) {
    const hmId = hm.dataset.heatmapId || '';
    const scrollEl = hm.querySelector('[data-hm-scroll]');
    if (scrollEl) {
      scrollEl.scrollLeft = scrollEl.scrollWidth;
    }

    const readoutEl = hm.querySelector('[data-hm-readout]');

    for (const btn of hm.querySelectorAll('[data-hm-metric]')) {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const nextMetric = btn.dataset.hmMetric === 'chars' ? 'chars' : 'count';
        if (typeof onMetricChange === 'function') {
          onMetricChange(nextMetric, hmId);
        }
      });
    }

    for (const cell of hm.querySelectorAll('[data-hm-tip]')) {
      const showTip = () => {
        if (readoutEl && cell.dataset.hmTip) {
          readoutEl.textContent = cell.dataset.hmTip;
        }
      };
      cell.addEventListener('mouseenter', showTip);
      cell.addEventListener('focus', showTip);
      if (cell.dataset.hmDate) {
        cell.addEventListener('click', (e) => {
          e.stopPropagation();
          showTip();
          if (typeof onSelectDate === 'function') {
            onSelectDate(cell.dataset.hmDate, hmId);
          }
        });
      }
    }
  }
}

/**
 * Restrained serendipitous ambient micro-effects confined strictly to the index topbar + 「念」 header area.
 * Zero idle CPU, zero external dependencies, GPU transform/opacity only, pauses in background tabs,
 * respects prefers-reduced-motion, and clears immediately when leaving an index view.
 */
export function createAmbientHeaderController({ shellEl } = {}) {
  const prefersReduced = () =>
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);

  let active = false;
  let stageEl = null;
  let activeContainer = null;
  let nextTimer = null;
  let lastTriggerAt = 0;
  let lastFxName = '';

  function ensureStage(container) {
    if (container) activeContainer = container;
    const root = activeContainer || shellEl;
    const headerEl = root?.querySelector?.('.index-header') || null;
    if (!headerEl) {
      stageEl = null;
      return null;
    }
    if (stageEl && headerEl.contains(stageEl)) return stageEl;
    stageEl = document.createElement('div');
    stageEl.className = 'ambient-stage';
    stageEl.setAttribute('aria-hidden', 'true');
    headerEl.prepend(stageEl);
    return stageEl;
  }

  function clearParticles() {
    if (stageEl) stageEl.innerHTML = '';
  }

  function spawn(el, lifetimeMs) {
    if (!active || !stageEl) return;
    stageEl.appendChild(el);
    setTimeout(() => el.remove(), lifetimeMs + 140);
  }

  function getLogoSvg() {
    return shellEl?.querySelector('.index-title .nian-logo-svg') || null;
  }

  function triggerLogoBreeze() {
    const svg = getLogoSvg();
    if (!svg) return;
    svg.classList.remove('is-breezed');
    void svg.offsetWidth;
    svg.classList.add('is-breezed');
    setTimeout(() => svg.classList.remove('is-breezed'), 2000);
  }

  function triggerHeartPulse() {
    const svg = getLogoSvg();
    if (!svg) return;
    svg.classList.remove('is-heart-pulse');
    void svg.offsetWidth;
    svg.classList.add('is-heart-pulse');
    setTimeout(() => svg.classList.remove('is-heart-pulse'), 1950);
  }

  function stageW() {
    return stageEl?.clientWidth || shellEl?.clientWidth || 640;
  }

  function stageH() {
    return stageEl?.clientHeight || 72;
  }

  // 1. Soft moss/apricot colored-pencil leaf (~3.1s, larger silhouette with hairline veins)
  function playLeaf() {
    const w = stageW();
    const h = stageH();
    const count = Math.random() < 0.25 ? 2 : 1;
    const fills = ['#b6c89c', '#dfb88d', '#a8c7b3'];
    for (let i = 0; i < count; i++) {
      const el = document.createElement('div');
      el.className = 'amb-leaf';
      const fill = fills[(Math.floor(Math.random() * fills.length) + i) % fills.length];
      const x0 = Math.round(w * (0.04 + Math.random() * 0.2));
      const y0 = Math.round(4 + Math.random() * 8);
      const x1 = Math.round(x0 + 96 + Math.random() * 58);
      const y1 = Math.round(Math.min(h - 26, y0 + 16 + Math.random() * 12));
      const x2 = Math.round(x1 + 104 + Math.random() * 64);
      const y2 = Math.round(Math.min(h - 16, y1 + 16 + Math.random() * 12));
      const dur = 3100 + i * 360;
      const delay = i * 360;
      el.style.setProperty('--x0', `${x0}px`);
      el.style.setProperty('--y0', `${y0}px`);
      el.style.setProperty('--x1', `${x1}px`);
      el.style.setProperty('--y1', `${y1}px`);
      el.style.setProperty('--x2', `${x2}px`);
      el.style.setProperty('--y2', `${y2}px`);
      el.style.setProperty('--r0', `${-16 + Math.random() * 16}deg`);
      el.style.setProperty('--r1', `${20 + Math.random() * 22}deg`);
      el.style.setProperty('--r2', `${52 + Math.random() * 24}deg`);
      el.style.setProperty('--alpha', '0.52');
      el.style.setProperty('--dur', `${dur}ms`);
      el.style.setProperty('--delay', `${delay}ms`);
      el.innerHTML = `
        <svg width="24" height="16" viewBox="0 0 28 18" fill="none">
          <path d="M2.2 14.2C6.4 3.8 17.2 1.6 25.8 3.6C21.8 12.2 13.4 16.4 2.2 14.2Z" fill="${fill}" fill-opacity="0.62" stroke="#7d7466" stroke-opacity="0.38" stroke-width="0.68" stroke-linejoin="round"/>
          <path d="M3.4 13.6C9.8 10 16.6 7 24 4.2" stroke="#7d7466" stroke-opacity="0.34" stroke-width="0.55" stroke-linecap="round"/>
        </svg>
      `;
      spawn(el, dur + delay);
    }
    setTimeout(triggerLogoBreeze, 260);
  }

  // 2. Sunflower petal (~3.0s, larger silhouette with hairline outline)
  function playPetal() {
    const w = stageW();
    const h = stageH();
    const count = Math.random() < 0.35 ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const el = document.createElement('div');
      el.className = 'amb-leaf';
      const x0 = Math.round(w * (0.04 + i * 0.14 + Math.random() * 0.16));
      const y0 = Math.round(4 + i * 6);
      const x1 = Math.round(x0 + 88 + Math.random() * 48);
      const y1 = Math.round(Math.min(h - 24, y0 + 16 + Math.random() * 10));
      const x2 = Math.round(x1 + 96 + Math.random() * 52);
      const y2 = Math.round(Math.min(h - 14, y1 + 18 + Math.random() * 10));
      const dur = 2950 + i * 320;
      const delay = i * 300;
      el.style.setProperty('--x0', `${x0}px`);
      el.style.setProperty('--y0', `${y0}px`);
      el.style.setProperty('--x1', `${x1}px`);
      el.style.setProperty('--y1', `${y1}px`);
      el.style.setProperty('--x2', `${x2}px`);
      el.style.setProperty('--y2', `${y2}px`);
      el.style.setProperty('--r0', `${-12 + i * 20}deg`);
      el.style.setProperty('--r1', `${36 + i * 16}deg`);
      el.style.setProperty('--r2', `${82 + i * 20}deg`);
      el.style.setProperty('--alpha', '0.54');
      el.style.setProperty('--dur', `${dur}ms`);
      el.style.setProperty('--delay', `${delay}ms`);
      el.innerHTML = `
        <svg width="22" height="13" viewBox="0 0 26 15" fill="none">
          <path d="M1.8 8C6.8 1.8 16.8 1.2 24.4 7.3C17.4 13.6 7.2 13.1 1.8 8Z" fill="#e9c46a" fill-opacity="0.64" stroke="#b98b34" stroke-opacity="0.38" stroke-width="0.65"/>
          <path d="M4.2 7.9C10.5 7.4 16.2 7.3 21.8 7.4" stroke="#b98b34" stroke-opacity="0.28" stroke-width="0.5" stroke-linecap="round"/>
        </svg>
      `;
      spawn(el, dur + delay);
    }
    setTimeout(triggerLogoBreeze, 220);
  }

  // 3. Dandelion fluff (~3.4s, larger fine-line parachute inside .index-header)
  function playDandelion() {
    const w = stageW();
    const h = stageH();
    const count = Math.random() < 0.3 ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const el = document.createElement('div');
      el.className = 'amb-seed';
      const x0 = Math.round(w * (0.08 + i * 0.14 + Math.random() * 0.1));
      const y0 = Math.round(Math.max(12, Math.min(h - 36, h * 0.32 + i * 8)));
      const dur = 3350 + i * 360;
      const delay = i * 340;
      el.style.setProperty('--x0', `${x0}px`);
      el.style.setProperty('--y0', `${y0}px`);
      el.style.setProperty('--x1', `${x0 + 72}px`);
      el.style.setProperty('--y1', `${Math.max(4, y0 - 11)}px`);
      el.style.setProperty('--x2', `${x0 + 154}px`);
      el.style.setProperty('--y2', `${Math.min(h - 32, y0 + 6)}px`);
      el.style.setProperty('--x3', `${x0 + 228}px`);
      el.style.setProperty('--y3', `${Math.max(4, y0 - 8)}px`);
      el.style.setProperty('--dur', `${dur}ms`);
      el.style.setProperty('--delay', `${delay}ms`);
      el.innerHTML = `
        <svg width="24" height="31" viewBox="0 0 24 32" fill="none" stroke="currentColor" stroke-opacity="0.48" stroke-width="0.68" stroke-linecap="round">
          <path d="M12 12.8V28.4" />
          <ellipse cx="12" cy="29.1" rx="0.95" ry="1.35" fill="currentColor" fill-opacity="0.46" stroke="none" />
          <path d="M12 12.8L3.8 6.4M12 12.8L6.2 4.1M12 12.8L9.2 2.9M12 12.8V2.4M12 12.8L14.8 2.9M12 12.8L17.8 4.1M12 12.8L20.2 6.4" />
        </svg>
      `;
      spawn(el, dur + delay);
    }
  }

  // 4. Whisper-thin sweeping pencil wind streak (larger span, razor-thin 0.75px line, ~1.8s)
  function playWind() {
    const w = stageW();
    const wrap = document.createElement('div');
    const left = Math.round(w * (0.06 + Math.random() * 0.14));
    const width = Math.min(340, Math.round(w * 0.56));
    wrap.innerHTML = `
      <svg class="amb-wind" style="--top:${4 + Math.round(Math.random() * 10)}px;--left:${left}px;--w:${width}px;" viewBox="0 0 340 56">
        <path class="amb-wind-main" d="M8 36 C86 14, 166 46, 252 22 C288 12, 314 16, 322 27 C327 35, 316 42, 302 38" vector-effect="non-scaling-stroke" />
        <path class="amb-wind-sub" d="M46 44 C118 32, 188 50, 266 36" vector-effect="non-scaling-stroke" />
      </svg>
    `;
    const svgNode = wrap.firstElementChild;
    if (svgNode) spawn(svgNode, 1950);
    setTimeout(triggerLogoBreeze, 180);
  }

  // 5. Sparse passing drizzle (4-5 longer hairline drops + larger fine-line ripples, ~1.5s)
  function playRain() {
    const w = stageW();
    const h = stageH();
    const drops = 4 + (Math.random() < 0.5 ? 1 : 0);
    const rippleSlots = new Set([1, drops - 2]);
    for (let i = 0; i < drops; i++) {
      const drop = document.createElement('span');
      drop.className = 'amb-raindrop';
      const x = Math.round(w * (0.08 + (i / drops) * 0.78) + (Math.random() * 24 - 12));
      const delay = Math.round(i * 160 + Math.random() * 130);
      const dur = Math.round(480 + Math.random() * 160);
      drop.style.setProperty('--x', `${x}px`);
      drop.style.setProperty('--len', `${22 + Math.round(Math.random() * 8)}px`);
      drop.style.setProperty('--delay', `${delay}ms`);
      drop.style.setProperty('--dur', `${dur}ms`);
      spawn(drop, delay + dur);

      if (rippleSlots.has(i)) {
        const rip = document.createElement('span');
        rip.className = 'amb-ripple';
        rip.style.setProperty('--x', `${Math.max(14, x - 20)}px`);
        rip.style.setProperty('--y', `${Math.max(40, h - 15)}px`);
        rip.style.setProperty('--delay', `${delay + dur - 95}ms`);
        spawn(rip, delay + dur + 820);
      }
    }
  }

  // 6. Sparse gentle snow (3-4 larger ultra-fine snowflake crystals, ~1.8s)
  function playSnow() {
    const w = stageW();
    const flakes = 3 + (Math.random() < 0.5 ? 1 : 0);
    for (let i = 0; i < flakes; i++) {
      const el = document.createElement('div');
      el.className = 'amb-snow';
      const x = Math.round(w * (0.1 + (i / flakes) * 0.76) + (Math.random() * 24 - 12));
      const delay = Math.round(i * 170 + Math.random() * 150);
      const dur = Math.round(1450 + Math.random() * 340);
      const sway = (Math.random() < 0.5 ? -1 : 1) * (8 + Math.round(Math.random() * 8));
      el.style.setProperty('--x', `${x}px`);
      el.style.setProperty('--delay', `${delay}ms`);
      el.style.setProperty('--dur', `${dur}ms`);
      el.style.setProperty('--sway', `${sway}px`);
      el.style.setProperty('--sway2', `${-Math.round(sway * 0.55)}px`);
      el.style.setProperty('--alpha', `${0.38 + Math.random() * 0.2}`);
      if (i % 2 === 0) {
        el.innerHTML = `
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="0.68" stroke-linecap="round">
            <line x1="12" y1="2.2" x2="12" y2="21.8" />
            <line x1="3.5" y1="7.1" x2="20.5" y2="16.9" />
            <line x1="20.5" y1="7.1" x2="3.5" y2="16.9" />
            <path d="M10.1 4.6L12 6.4L13.9 4.6M10.1 19.4L12 17.6L13.9 19.4M5.1 9.9L7.4 9.3L6.8 6.9M18.9 14.1L16.6 14.7L17.2 17.1M17.2 6.9L16.6 9.3L18.9 9.9M6.8 17.1L7.4 14.7L5.1 14.1" />
          </svg>
        `;
      } else {
        el.innerHTML = `
          <svg width="12" height="12" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="0.65" stroke-linecap="round">
            <line x1="9" y1="2" x2="9" y2="16" />
            <line x1="2.9" y1="5.5" x2="15.1" y2="12.5" />
            <line x1="15.1" y1="5.5" x2="2.9" y2="12.5" />
          </svg>
        `;
      }
      spawn(el, delay + dur);
    }
  }

  // 7. Quiet night firefly motes (1-2 larger soft amber glows, ~3.6s)
  function playFirefly() {
    const w = stageW();
    const h = stageH();
    const count = Math.random() < 0.45 ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const el = document.createElement('span');
      el.className = 'amb-firefly';
      const x0 = Math.round(w * (0.14 + i * 0.32 + Math.random() * 0.16));
      const y0 = Math.round(Math.max(42, h - 14));
      const dur = 3500 + i * 380;
      const delay = i * 380;
      el.style.setProperty('--size', `${8 + (i % 2) * 2}px`);
      el.style.setProperty('--x0', `${x0}px`);
      el.style.setProperty('--y0', `${y0}px`);
      el.style.setProperty('--x1', `${x0 + (i % 2 ? 18 : -16)}px`);
      el.style.setProperty('--y1', `${Math.max(18, y0 - 16)}px`);
      el.style.setProperty('--x2', `${x0 + (i % 2 ? -10 : 20)}px`);
      el.style.setProperty('--y2', `${Math.max(10, y0 - 32)}px`);
      el.style.setProperty('--x3', `${x0 + 6}px`);
      el.style.setProperty('--y3', `${Math.max(4, y0 - 46)}px`);
      el.style.setProperty('--dur', `${dur}ms`);
      el.style.setProperty('--delay', `${delay}ms`);
      spawn(el, dur + delay);
    }
  }

  const FX = {
    leaf: playLeaf,
    petal: playPetal,
    dandelion: playDandelion,
    wind: playWind,
    rain: playRain,
    snow: playSnow,
    firefly: playFirefly,
    heart: triggerHeartPulse,
  };

  function playRandom({ manual = false } = {}) {
    if (!active || prefersReduced() || document.hidden) return;
    const now = Date.now();
    if (manual && now - lastTriggerAt < 1100) return;
    lastTriggerAt = now;
    ensureStage();

    const isDark = document.documentElement.dataset.theme === 'dark';
    const pool = isDark
      ? ['firefly', 'firefly', 'snow', 'rain', 'wind', 'heart']
      : ['leaf', 'leaf', 'dandelion', 'wind', 'petal', 'rain', 'snow', 'heart'];

    // Avoid repeating the exact same effect back-to-back
    const candidates = pool.filter((k) => k !== lastFxName);
    const pick = (candidates.length ? candidates : pool)[
      Math.floor(Math.random() * (candidates.length || pool.length))
    ];
    lastFxName = pick;
    FX[pick]?.();
  }

  function scheduleNext(delayMs) {
    clearTimeout(nextTimer);
    if (!active || prefersReduced()) return;
    nextTimer = setTimeout(() => {
      if (!active) return;
      if (!document.hidden) {
        playRandom();
      }
      // Serendipitous calm cadence: 28s ~ 58s between moments
      scheduleNext(28000 + Math.round(Math.random() * 30000));
    }, delayMs);
  }

  document.addEventListener('visibilitychange', () => {
    if (!active) return;
    if (document.hidden) {
      clearTimeout(nextTimer);
      clearParticles();
    } else {
      scheduleNext(6000 + Math.round(Math.random() * 12000));
    }
  });

  function bindLogoInteraction(container) {
    const titleEl = container?.querySelector?.('.index-title');
    if (!titleEl || titleEl.dataset.ambientBound === '1') return;
    titleEl.dataset.ambientBound = '1';
    titleEl.classList.add('is-ambient-interactive');
    titleEl.addEventListener('click', () => {
      playRandom({ manual: true });
    });
  }

  return {
    start(container) {
      if (SITE_CONFIG.features?.ambientHeader === false || prefersReduced()) return;
      const wasActive = active;
      active = true;
      ensureStage(container || shellEl);
      bindLogoInteraction(container || shellEl);
      if (!wasActive) {
        // One quiet subtle moment 3.5–5.5s after opening index, then calm 28–58s cadence
        scheduleNext(3500 + Math.round(Math.random() * 2000));
      }
    },
    stop() {
      active = false;
      clearTimeout(nextTimer);
      clearParticles();
    },
  };
}

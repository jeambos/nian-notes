import { getAuthorColor } from './colors.js';

const DEFAULT_LOGO_SVG =
  '<svg class="nian-logo-svg" viewBox="0 0 56 48" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
  '<g stroke="currentColor" stroke-width="2.15" stroke-linecap="round" stroke-linejoin="round">' +
  '<path d="M23.5 5.4 C18.4 12.4 11.8 17.8 4.8 21.0" />' +
  '<path d="M23.5 5.4 C28.8 12.0 35.2 17.2 42.0 20.4" />' +
  '<path d="M13.6 21.4 L32.2 21.4 L25.0 29.0" />' +
  '<path d="M15.4 32.4 C15.4 38.6 18.6 40.8 26.2 40.8 C30.6 40.8 32.3 39.5 32.8 36.8" />' +
  '</g>' +
  '<g stroke="currentColor" stroke-width="2.0" stroke-linecap="round" stroke-linejoin="round">' +
  '<path d="M21.8 14.4 C23.0 15.3 24.0 16.2 24.8 17.1" />' +
  '<path d="M10.4 33.8 C9.5 36.5 8.4 38.5 6.8 39.9" />' +
  '<path d="M36.6 33.0 C38.5 35.1 40.1 37.3 41.0 39.2" />' +
  '</g>' +
  '<circle cx="23.8" cy="33.4" r="2.35" fill="var(--accent)" />' +
  '<circle cx="49.2" cy="38.4" r="2.65" stroke="var(--accent)" stroke-width="1.25" opacity="0.76" />' +
  '</svg>';

const ICON_STAR_OUTLINE =
  '<svg class="icon-star-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<path d="M12 1.75l3.15 6.38 7.04 1.02-5.1 4.97 1.2 7.02L12 17.83l-6.29 3.31 1.2-7.02-5.1-4.97 7.04-1.02L12 1.75z" />' +
  '</svg>';

const ICON_STAR_FILLED =
  '<svg class="icon-star-svg" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<path d="M12 1.75l3.15 6.38 7.04 1.02-5.1 4.97 1.2 7.02L12 17.83l-6.29 3.31 1.2-7.02-5.1-4.97 7.04-1.02L12 1.75z" />' +
  '</svg>';

const WEEKDAYS_ZH = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeSafeHref(raw, fallback = '/') {
  const s = String(raw || '').trim();
  if (!s) return fallback;
  if ((s.startsWith('/') && !s.startsWith('//')) || /^https?:\/\//i.test(s)) {
    return s;
  }
  return fallback;
}

function sanitizeInlineSvg(rawSvg) {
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

function getTzOffsetMs(siteConfig) {
  const mins = Number(siteConfig?.timezone?.offsetMinutes);
  return (Number.isFinite(mins) ? mins : 480) * 60 * 1000;
}

function formatShortDate(ms, tzOffsetMs) {
  if (!ms) return '';
  const d = new Date(Number(ms) + tzOffsetMs);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}.${pad(d.getUTCMonth() + 1)}.${pad(d.getUTCDate())}`;
}

function formatTimestamp(ms, tzOffsetMs) {
  if (!ms) return '';
  const d = new Date(Number(ms) + tzOffsetMs);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}.${pad(d.getUTCMonth() + 1)}.${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

function formatTimeHm(ms, tzOffsetMs) {
  if (!ms) return '';
  const d = new Date(Number(ms) + tzOffsetMs);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

function formatIsoTime(ms) {
  if (!ms) return '';
  const d = new Date(Number(ms));
  return Number.isNaN(d.getTime()) ? '' : d.toISOString();
}

function getYearInTz(ms, tzOffsetMs) {
  if (!ms) return null;
  const d = new Date(Number(ms) + tzOffsetMs);
  return Number.isNaN(d.getTime()) ? null : d.getUTCFullYear();
}

function formatCharCount(n) {
  const num = Number(n || 0);
  if (!Number.isFinite(num) || num <= 0) return '0 字';
  return `${num.toLocaleString('en-US')} 字`;
}

function countNoteChars(content) {
  return String(content || '').replace(/\s+/g, '').length;
}

function getWeekdayFromDateKey(dateKey) {
  const m = String(dateKey || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return WEEKDAYS_ZH[dt.getUTCDay()] || '';
}

function formatMonthLabel(ym) {
  const m = String(ym || '').match(/^(\d{4})-(\d{2})$/);
  if (!m) return ym || '';
  return `${m[1]} 年 ${Number(m[2])} 月`;
}

function renderInlineMarkdownServer(rawLine) {
  const escapedLine = escapeHtml(rawLine);
  const quotes = [];
  let text = escapedLine.replace(/`([^`\n]+?)`/g, (_, inner) => {
    const idx = quotes.length;
    quotes.push(`<span class="inline-quote">${inner}</span>`);
    return `\u0000Q${idx}\u0000`;
  });
  text = text.replace(/\*\*\*([^*\n]+?)\*\*\*/g, '<strong><em>$1</em></strong>');
  text = text.replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>');
  text = text.replace(/(^|[^*])\*([^*\n]+?)\*(?!\*)/g, '$1<em>$2</em>');
  text = text.replace(/\u0000Q(\d+)\u0000/g, (_, idx) => quotes[Number(idx)] || '');
  return text;
}

function parseHeadingLineServer(line) {
  const m = /^(#{1,6})[ \t]+(.+)$/.exec(line);
  if (!m) return null;
  let text = m[2].trim();
  const stripped = text.replace(/[ \t]+#+$/, '').trim();
  if (stripped) text = stripped;
  if (!text) return null;
  return { level: m[1].length, text };
}

function parseUnorderedListLineServer(line) {
  const m = /^-[ \t]+(.+)$/.exec(line);
  if (!m) return null;
  const text = m[1].trim();
  return text ? { text } : null;
}

function splitTableRowServer(line) {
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

function parseTableDelimiterRowServer(line, expectedCols) {
  const cells = splitTableRowServer(line);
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

export function isTableDelimiterLineServer(line) {
  const cells = splitTableRowServer(line);
  if (!cells || !cells.length) return false;
  return cells.every((cell) => /^:?-{1,}:?$/.test(cell));
}

export function parseNoteBlocksServer(rawText) {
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

    const heading = parseHeadingLineServer(line);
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

    const listItem = parseUnorderedListLineServer(line);
    if (listItem) {
      const items = [{ text: listItem.text, lineIndex: i }];
      let j = i + 1;
      while (j < lines.length) {
        const nextItem = parseUnorderedListLineServer(lines[j]);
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
      const headerCells = splitTableRowServer(line);
      if (headerCells) {
        const alignments = parseTableDelimiterRowServer(lines[i + 1], headerCells.length);
        if (alignments) {
          const rows = [];
          let j = i + 2;
          while (j < lines.length) {
            const nextLine = lines[j];
            if (parseHeadingLineServer(nextLine) || parseUnorderedListLineServer(nextLine)) break;
            const rowCells = splitTableRowServer(nextLine);
            if (!rowCells) break;
            if (j + 1 < lines.length && parseTableDelimiterRowServer(lines[j + 1], rowCells.length)) {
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

export function renderNoteMarkdownServer(rawText) {
  const blocks = parseNoteBlocksServer(rawText);
  if (!blocks.length) return '';

  return blocks
    .map((block) => {
      if (block.type === 'heading') {
        return `<p><strong>${renderInlineMarkdownServer(block.text)}</strong></p>`;
      }
      if (block.type === 'list') {
        return `<ul class="md-list">${block.items
          .map((item) => `<li>${renderInlineMarkdownServer(item.text)}</li>`)
          .join('')}</ul>`;
      }
      if (block.type === 'table') {
        const alignAttr = (idx) =>
          block.alignments[idx] ? ` style="text-align:${block.alignments[idx]}"` : '';
        const headHtml = `<thead><tr>${block.headers
          .map((cell, idx) => `<th${alignAttr(idx)}>${renderInlineMarkdownServer(cell)}</th>`)
          .join('')}</tr></thead>`;
        const bodyHtml = block.rows.length
          ? `<tbody>${block.rows
              .map(
                (row) =>
                  `<tr>${row
                    .map((cell, idx) => `<td${alignAttr(idx)}>${renderInlineMarkdownServer(cell)}</td>`)
                    .join('')}</tr>`
              )
              .join('')}</tbody>`
          : '';
        return `<div class="md-table-wrap"><table class="md-table">${headHtml}${bodyHtml}</table></div>`;
      }
      return `<p>${renderInlineMarkdownServer(block.text)}</p>`;
    })
    .join('');
}

function renderLogoMarkup(siteConfig) {
  const siteName = siteConfig?.name || '念';
  const logo = siteConfig?.logo || {};
  const safeImg = sanitizeSafeHref(logo.imageUrl, '');
  if (logo.mode === 'image' && safeImg) {
    return `<img class="site-logo-img${logo.invertInDark ? ' is-invert-dark' : ''}" src="${escapeHtml(safeImg)}" alt="${escapeHtml(siteName)}" />`;
  }
  const safeSvg = sanitizeInlineSvg(logo.customSvg);
  if (safeSvg) return safeSvg;
  if (logo.mode === 'text') {
    return `<span class="site-logo-text">${escapeHtml(siteName)}</span>`;
  }
  return DEFAULT_LOGO_SVG;
}

function renderIndexHeader(siteConfig) {
  const siteName = siteConfig?.name || '念';
  return `<section class="index-header"><h1 class="index-title" aria-label="${escapeHtml(siteName)}">${renderLogoMarkup(siteConfig)}</h1></section>`;
}

function renderBrowseTabs(active, activeCount = null) {
  const starActive = active === 'stars';
  const starCountHtml =
    starActive && typeof activeCount === 'number'
      ? `<span class="browse-tab-count">${activeCount}</span>`
      : '';
  return (
    '<nav class="browse-tabs" aria-label="浏览维度">' +
    `<a class="browse-tab${active === 'tags' ? ' is-active' : ''}" href="/nian">主题</a>` +
    `<a class="browse-tab${active === 'dates' ? ' is-active' : ''}" href="/nian/dates">日期</a>` +
    `<a class="browse-tab${active === 'authors' ? ' is-active' : ''}" href="/nian/authors">作者</a>` +
    `<a class="browse-tab browse-tab--star${starActive ? ' is-active' : ''}" href="/nian/stars">` +
    `<span class="browse-tab-icon browse-tab-icon--star">${starActive ? ICON_STAR_FILLED : ICON_STAR_OUTLINE}</span>` +
    `<span>星标</span>${starCountHtml}</a>` +
    '</nav>'
  );
}

function renderIndexFooter(siteConfig) {
  const footer = siteConfig?.footer || {};
  const showHome =
    footer.showHomeLink === true ||
    (footer.showHomeLink !== false && siteConfig?.routing?.rootMode === 'landing');
  const homeText = footer.homeLinkText || '回到全站首页';
  const homeUrl = sanitizeSafeHref(footer.homeLinkUrl, '/');
  const customText = String(footer.customText || '').trim();
  const parts = [];
  if (showHome) {
    parts.push(`<a class="site-home-link" href="${escapeHtml(homeUrl)}">${escapeHtml(homeText)}</a>`);
  }
  if (customText) {
    parts.push(`<span class="site-footer-note">${escapeHtml(customText)}</span>`);
  }
  if (!parts.length) return '';
  return `<footer class="site-index-footer">${parts.join('<span class="site-footer-sep" aria-hidden="true">·</span>')}</footer>`;
}

function renderPrivateDoorway(siteConfig) {
  const siteName = siteConfig?.name || '念';
  return (
    renderIndexHeader(siteConfig) +
    `<div class="state-message"><p>「${escapeHtml(siteName)}」当前为私密思考空间，请先登录后阅读。</p>` +
    '<div class="collection-empty-action"><a class="collection-empty-btn" href="/nian/write/">前往登录</a></div></div>'
  );
}

function renderQuoteLinks(note) {
  const parts = [];
  if (note?.replyTo && note.replyTo.id) {
    const targetTag = note.replyTo.tag || '';
    const href = targetTag
      ? `/nian/${encodeURIComponent(targetTag)}#note-${note.replyTo.id}`
      : `#note-${note.replyTo.id}`;
    const label = note.replyTo.snippet || '原笔记';
    parts.push(
      `<div class="entry-quote-ref">引用 <a href="${href}">${escapeHtml(label)}</a></div>`
    );
  }
  if (Array.isArray(note?.replies) && note.replies.length) {
    const items = note.replies
      .map((r) => {
        const href = r.tag ? `/nian/${encodeURIComponent(r.tag)}#note-${r.id}` : `#note-${r.id}`;
        return `<a href="${href}">${escapeHtml(r.snippet || '回响')}</a>`;
      })
      .join(' · ');
    parts.push(`<div class="entry-quote-replies">回响：${items}</div>`);
  }
  return parts.length ? `<aside class="entry-quotes">${parts.join('')}</aside>` : '';
}

function renderNoteArticle(note, { tzOffsetMs, showAuthor = true, showTagPill = false, timeOnly = false } = {}) {
  const c = getAuthorColor(note?.author?.color);
  const authorName = note?.author?.name || '';
  const authorHref = note?.author?.id ? `/nian/authors/${encodeURIComponent(note.author.id)}` : '/nian/authors';
  const timeText = timeOnly
    ? formatTimeHm(note?.createdAt, tzOffsetMs)
    : formatTimestamp(note?.createdAt, tzOffsetMs);
  const iso = formatIsoTime(note?.createdAt);
  const primaryTag = Array.isArray(note?.tags) && note.tags.length ? note.tags[0] : '';
  const tagPillHtml =
    showTagPill && primaryTag
      ? `<a class="entry-tag-pill" href="/nian/${encodeURIComponent(primaryTag)}"># ${escapeHtml(primaryTag)}</a>`
      : '';
  const starBadge = note?.isStarred
    ? `<span class="entry-star-readonly" aria-label="星标">${ICON_STAR_FILLED}</span>`
    : '';
  const authorHtml =
    showAuthor && authorName
      ? `<a class="sig-author-link" href="${authorHref}">${escapeHtml(authorName)}</a><span class="sig-sep">·</span>`
      : '';
  const timeHtml = iso
    ? `<time datetime="${escapeHtml(iso)}">${escapeHtml(timeText)}</time>`
    : `<span>${escapeHtml(timeText)}</span>`;

  return (
    `<article class="entry-block" id="note-${Number(note.id)}" data-note-id="${Number(note.id)}">` +
    `<div class="entry-content">${renderNoteMarkdownServer(note.content)}</div>` +
    '<footer class="entry-footer">' +
    `<div class="entry-footer-left">${tagPillHtml}</div>` +
    '<div class="entry-footer-right">' +
    `<div class="entry-signature" style="--sig-dot:${c.dot};--sig-text:${c.text};--sig-text-dark:${c.darkText};">` +
    `${authorHtml}${timeHtml}</div>` +
    (starBadge ? `<span class="entry-actions entry-actions--manage">${starBadge}</span>` : '') +
    '</div></footer>' +
    renderQuoteLinks(note) +
    '</article>'
  );
}

function renderNotesStream(notes, opts) {
  if (!Array.isArray(notes) || !notes.length) return '';
  const { tzOffsetMs, showYearDivider = true } = opts;
  const parts = [];
  let prevYear = null;
  for (let i = 0; i < notes.length; i++) {
    const note = notes[i];
    const curYear = showYearDivider ? getYearInTz(note.createdAt, tzOffsetMs) : null;
    if (i > 0) {
      if (showYearDivider && curYear && prevYear && curYear !== prevYear) {
        parts.push(
          `<div class="entry-divider entry-divider--year" aria-label="${curYear} 年"><span class="entry-divider-year">${curYear}</span></div>`
        );
      } else {
        parts.push('<div class="entry-divider" aria-hidden="true"><span class="entry-divider-mark"></span></div>');
      }
    }
    prevYear = curYear;
    parts.push(renderNoteArticle(note, opts));
  }
  return `<section class="essay-stream">${parts.join('')}</section>`;
}

function renderCompactTagFooter(allTags, currentTag = '') {
  if (!Array.isArray(allTags) || !allTags.length) return '';
  const cards = allTags
    .map((tag) => {
      const href = `/nian/${encodeURIComponent(tag.name)}`;
      const isCurrent = currentTag && tag.name === currentTag;
      const charText = typeof tag.charCount === 'number' ? ` · ${formatCharCount(tag.charCount)}` : '';
      return (
        `<a class="tag-card${isCurrent ? ' is-current' : ''}" href="${href}">` +
        `<div class="tag-card-head"><span class="tag-card-name">${escapeHtml(tag.name)}</span>` +
        `<span class="tag-card-count">${Number(tag.count || 0)} 段${charText}</span></div></a>`
      );
    })
    .join('');
  return (
    '<section class="essay-tag-footer" aria-label="全部主题">' +
    '<h2 class="essay-tag-footer-title">全部主题</h2>' +
    `<div class="tag-grid tag-grid--compact">${cards}</div></section>`
  );
}

function renderNianIndex(bootstrap, siteConfig, tzOffsetMs) {
  const tags = Array.isArray(bootstrap.tags) ? bootstrap.tags : [];
  const header = renderIndexHeader(siteConfig) + renderBrowseTabs('tags');
  const footer = renderIndexFooter(siteConfig);
  if (!tags.length) {
    return `${header}<div class="state-message">这里还是一片空白，等待第一段念头。</div>${footer}`;
  }
  const cards = tags
    .map((tag) => {
      const href = `/nian/${encodeURIComponent(tag.name)}`;
      const dateStr = formatShortDate(tag.latestAt, tzOffsetMs);
      const charText = typeof tag.charCount === 'number' ? formatCharCount(tag.charCount) : '';
      const previews = Array.isArray(tag.previews) ? tag.previews.slice(0, 3) : [];
      const previewsHtml = previews.length
        ? `<ul class="tag-card-previews">${previews.map((l) => `<li class="tag-card-preview-line">${escapeHtml(l)}</li>`).join('')}</ul>`
        : '';
      return (
        `<a class="tag-card" href="${href}">` +
        `<div class="tag-card-head"><span class="tag-card-name">${escapeHtml(tag.name)}</span>` +
        `<span class="tag-card-count">${Number(tag.count || 0)}</span></div>` +
        previewsHtml +
        `<div class="tag-card-foot"><span>${escapeHtml(dateStr)}</span>${charText ? `<span>${escapeHtml(charText)}</span>` : ''}</div>` +
        '</a>'
      );
    })
    .join('');
  return `${header}<div class="tag-grid">${cards}</div>${footer}`;
}

function renderNianTag(bootstrap, siteConfig, tzOffsetMs) {
  const tagName = bootstrap.tag?.name || bootstrap.requestedTag || '';
  const notes = Array.isArray(bootstrap.notes) ? bootstrap.notes : [];
  const allTags = Array.isArray(bootstrap.allTags) ? bootstrap.allTags : [];
  if (!bootstrap.found || !notes.length) {
    return (
      `<header class="essay-header"><div class="essay-title-row"><div class="essay-title-group">` +
      `<h1 class="essay-title">${escapeHtml(tagName)}</h1></div></div></header>` +
      '<div class="state-message">这个主题下还没有内容。</div>' +
      renderCompactTagFooter(allTags, tagName)
    );
  }
  const totalChars = notes.reduce((s, n) => s + countNoteChars(n.content), 0);
  return (
    '<header class="essay-header">' +
    `<div class="essay-title-row"><div class="essay-title-group"><h1 class="essay-title">${escapeHtml(tagName)}</h1></div></div>` +
    `<div class="essay-meta-row"><p class="essay-subtitle">${notes.length} 段思考 · ${formatCharCount(totalChars)}</p></div>` +
    '</header>' +
    renderNotesStream(notes, { tzOffsetMs, showAuthor: true, showTagPill: false, showYearDivider: true }) +
    renderCompactTagFooter(allTags, tagName)
  );
}

function renderDatesIndex(bootstrap, siteConfig, tzOffsetMs) {
  const dates = Array.isArray(bootstrap.dates) ? bootstrap.dates : [];
  const header = renderIndexHeader(siteConfig) + renderBrowseTabs('dates');
  const footer = renderIndexFooter(siteConfig);
  if (!dates.length) {
    return `${header}<div class="state-message">时间轴上还是一片空白，等待第一天落笔。</div>${footer}`;
  }
  const totalNotes = dates.reduce((s, d) => s + Number(d.count || 0), 0);
  const totalChars = dates.reduce((s, d) => s + Number(d.charCount || 0), 0);

  const monthGroups = [];
  const groupMap = new Map();
  for (const item of dates) {
    const ym = String(item.date || '').slice(0, 7) || '未知';
    let g = groupMap.get(ym);
    if (!g) {
      g = { ym, items: [], noteCount: 0, charCount: 0 };
      groupMap.set(ym, g);
      monthGroups.push(g);
    }
    g.items.push(item);
    g.noteCount += Number(item.count || 0);
    g.charCount += Number(item.charCount || 0);
  }

  const monthsHtml = monthGroups
    .map((g) => {
      const rowsHtml = g.items
        .map((item) => {
          const href = `/nian/dates/${encodeURIComponent(item.date)}`;
          const dayNum = String(item.date || '').slice(8, 10);
          const wk = getWeekdayFromDateKey(item.date);
          const tagsHtml = Array.isArray(item.tags) && item.tags.length
            ? `<div class="chronicle-tags">${item.tags
                .map((t) => `<a class="chronicle-tag" href="/nian/${encodeURIComponent(t)}"># ${escapeHtml(t)}</a>`)
                .join('')}</div>`
            : '';
          const items = Array.isArray(item.items) ? item.items : [];
          const snippetsHtml = items.length
            ? `<div class="chronicle-snippets">${items
                .map((it) => {
                  const tStr = it.createdAt ? formatTimeHm(it.createdAt, tzOffsetMs) : '';
                  const tagLabel = it.tag ? ` · #${escapeHtml(it.tag)}` : '';
                  return `<p class="chronicle-snippet-line"><a href="${href}#note-${Number(it.id)}">${tStr ? `<span>${escapeHtml(tStr)}</span> ` : ''}${escapeHtml(it.snippet || '')}${tagLabel}</a></p>`;
                })
                .join('')}</div>`
            : '';
          return (
            '<article class="chronicle-row">' +
            `<a class="chronicle-date-col" href="${href}"><span class="chronicle-day">${escapeHtml(dayNum)}</span><span class="chronicle-wk">${escapeHtml(wk)}</span></a>` +
            '<div class="chronicle-body">' +
            tagsHtml +
            snippetsHtml +
            `<div class="chronicle-foot"><a class="chronicle-total-link" href="${href}"><span>${escapeHtml(item.date)} · 共 ${Number(item.count || 0)} 条</span><span aria-hidden="true">→</span></a>` +
            `<span class="chronicle-stats"><span>${formatCharCount(item.charCount)}</span></span></div>` +
            '</div></article>'
          );
        })
        .join('');
      return (
        `<section class="chronicle-month" aria-label="${escapeHtml(formatMonthLabel(g.ym))}">` +
        `<header class="chronicle-month-head"><h2 class="chronicle-month-title">${escapeHtml(formatMonthLabel(g.ym))}</h2>` +
        `<span class="chronicle-month-rule" aria-hidden="true"></span>` +
        `<span class="chronicle-month-meta">${g.items.length} 天 · 共 ${g.noteCount} 条 · ${formatCharCount(g.charCount)}</span></header>` +
        `<div class="chronicle-list">${rowsHtml}</div></section>`
      );
    })
    .join('');

  return (
    `${header}` +
    `<div class="archive-summary-bar"><span class="archive-summary-text">共记录 ${dates.length} 天 · ${totalNotes} 段思考 · ${formatCharCount(totalChars)}</span></div>` +
    `<div class="chronicle">${monthsHtml}</div>` +
    footer
  );
}

function renderDatesDetail(bootstrap, siteConfig, tzOffsetMs) {
  const dateKey = bootstrap.date || '';
  const displayDate = dateKey.replace(/-/g, '.');
  const wk = getWeekdayFromDateKey(dateKey);
  const notes = Array.isArray(bootstrap.notes) ? bootstrap.notes : [];
  const f = bootstrap.footer || {};
  const adjacentParts = [];
  if (f.previous) {
    adjacentParts.push(`<a href="/nian/dates/${encodeURIComponent(f.previous)}">← ${escapeHtml(f.previous.replace(/-/g, '.'))}</a>`);
  }
  if (f.next) {
    adjacentParts.push(`<a href="/nian/dates/${encodeURIComponent(f.next)}">${escapeHtml(f.next.replace(/-/g, '.'))} →</a>`);
  }
  const recentHtml =
    Array.isArray(f.recent) && f.recent.length
      ? '<section class="essay-tag-footer" aria-label="近期日期"><h2 class="essay-tag-footer-title">近期日期</h2>' +
        '<div class="tag-grid tag-grid--compact">' +
        f.recent
          .map(
            (d) =>
              `<a class="tag-card${d.date === dateKey ? ' is-current' : ''}" href="/nian/dates/${encodeURIComponent(d.date)}">` +
              `<div class="tag-card-head"><span class="tag-card-name">${escapeHtml(d.date.replace(/-/g, '.'))}</span>` +
              `<span class="tag-card-count">${Number(d.count || 0)} 段</span></div></a>`
          )
          .join('') +
        '</div></section>'
      : '';
  const navHtml = adjacentParts.length
    ? `<nav class="date-adjacent-nav" aria-label="相邻日期">${adjacentParts.join(' · ')}</nav>`
    : '';

  if (!bootstrap.found || !notes.length) {
    return (
      `<header class="essay-header"><h1 class="essay-title">${escapeHtml(displayDate)}${wk ? ` · ${escapeHtml(wk)}` : ''}</h1></header>` +
      '<div class="state-message">这一天没有公开记录。</div>' +
      navHtml +
      recentHtml
    );
  }

  const totalChars = notes.reduce((s, n) => s + countNoteChars(n.content), 0);
  return (
    '<header class="essay-header">' +
    `<h1 class="essay-title">${escapeHtml(displayDate)}${wk ? ` <span class="essay-title-wk">${escapeHtml(wk)}</span>` : ''}</h1>` +
    `<div class="essay-meta-row"><p class="essay-subtitle">${notes.length} 段思考 · ${formatCharCount(totalChars)}</p></div>` +
    '</header>' +
    renderNotesStream(notes, { tzOffsetMs, showAuthor: true, showTagPill: true, timeOnly: true, showYearDivider: false }) +
    navHtml +
    recentHtml
  );
}

function renderAuthorsIndex(bootstrap, siteConfig, tzOffsetMs) {
  const authors = Array.isArray(bootstrap.authors) ? bootstrap.authors : [];
  const header = renderIndexHeader(siteConfig) + renderBrowseTabs('authors');
  const footer = renderIndexFooter(siteConfig);
  if (!authors.length) {
    return `${header}<div class="state-message">还没有作者留下公开思考。</div>${footer}`;
  }
  const totalNotes = authors.reduce((s, a) => s + Number(a.count || 0), 0);
  const totalChars = authors.reduce((s, a) => s + Number(a.charCount || 0), 0);

  const cardsHtml = authors
    .map((a) => {
      const c = getAuthorColor(a.color);
      const href = `/nian/authors/${encodeURIComponent(a.id)}`;
      const topTags = Array.isArray(a.topTags) ? a.topTags : [];
      const topTagsHtml = topTags.length
        ? `<div class="bookplate-tags">${topTags
            .map((t) => `<a class="bookplate-tag" href="/nian/${encodeURIComponent(t.name)}"># ${escapeHtml(t.name)} (${Number(t.count || 0)})</a>`)
            .join('')}</div>`
        : '';
      const recentNotes = Array.isArray(a.recentNotes) ? a.recentNotes : [];
      const recentHtml = recentNotes.length
        ? '<div class="bookplate-recent"><div class="bookplate-recent-list">' +
          recentNotes
            .map((n) => {
              const noteHref = n.id ? `${href}#note-${Number(n.id)}` : href;
              const tStr = n.createdAt ? formatTimestamp(n.createdAt, tzOffsetMs) : '';
              return (
                `<a class="bookplate-note-item" href="${noteHref}">` +
                `<p class="bookplate-note-excerpt">${escapeHtml(n.snippet || '')}</p>` +
                `<div class="bookplate-note-meta">${n.tag ? `<span class="bookplate-note-tag"># ${escapeHtml(n.tag)}</span>` : '<span></span>'}` +
                `${tStr ? `<span class="bookplate-note-time">${escapeHtml(tStr)}</span>` : ''}</div></a>`
              );
            })
            .join('') +
          '</div></div>'
        : '';
      return (
        `<article class="author-bookplate" style="--ac-dot:${c.dot};--ac-text:${c.text};--ac-text-dark:${c.darkText};">` +
        `<a class="bookplate-head" href="${href}"><div class="bookplate-identity"><span class="bookplate-seal" aria-hidden="true"></span>` +
        `<div class="bookplate-title-group"><h2 class="bookplate-name">${escapeHtml(a.name)}</h2></div></div>` +
        '<span class="bookplate-enter" aria-hidden="true">翻阅随记 →</span></a>' +
        `<dl class="bookplate-metrics">` +
        `<div class="bookplate-metric"><dt>思考</dt><dd>${Number(a.count || 0).toLocaleString('en-US')}<span>段</span></dd></div>` +
        `<div class="bookplate-metric"><dt>字数</dt><dd>${Number(a.charCount || 0).toLocaleString('en-US')}<span>字</span></dd></div>` +
        `<div class="bookplate-metric"><dt>主题</dt><dd>${Number(a.tagCount || 0).toLocaleString('en-US')}<span>个</span></dd></div>` +
        '</dl>' +
        topTagsHtml +
        recentHtml +
        '</article>'
      );
    })
    .join('');

  return (
    `${header}` +
    `<div class="archive-summary-bar"><span class="archive-summary-text">共 ${authors.length} 位执笔人 · ${totalNotes} 段思考 · ${formatCharCount(totalChars)}</span></div>` +
    `<div class="authors-bookplates">${cardsHtml}</div>` +
    footer
  );
}

function renderAuthorsDetail(bootstrap, siteConfig, tzOffsetMs) {
  const author = bootstrap.author;
  const notes = Array.isArray(bootstrap.notes) ? bootstrap.notes : [];
  const allAuthors = Array.isArray(bootstrap.allAuthors) ? bootstrap.allAuthors : [];
  const otherAuthorsHtml = allAuthors.length
    ? '<section class="essay-tag-footer" aria-label="全部作者"><h2 class="essay-tag-footer-title">全部作者</h2>' +
      '<div class="tag-grid tag-grid--compact">' +
      allAuthors
        .map(
          (a) =>
            `<a class="tag-card${author && a.id === author.id ? ' is-current' : ''}" href="/nian/authors/${encodeURIComponent(a.id)}">` +
            `<div class="tag-card-head"><span class="tag-card-name">${escapeHtml(a.name)}</span>` +
            `<span class="tag-card-count">${Number(a.count || 0)} 段</span></div></a>`
        )
        .join('') +
      '</div></section>'
    : '';

  if (!bootstrap.found || !author) {
    return (
      `<header class="essay-header"><h1 class="essay-title">${escapeHtml(bootstrap.authorKey || '作者')}</h1></header>` +
      '<div class="state-message">未找到该作者的公开记录。</div>' +
      otherAuthorsHtml
    );
  }

  const totalChars = notes.reduce((s, n) => s + countNoteChars(n.content), 0);
  const tags = Array.isArray(bootstrap.tags) ? bootstrap.tags : [];
  const tagsHtml = tags.length
    ? `<div class="collection-filter-bar">${tags
        .map((t) => `<a class="author-filter-chip" href="/nian/${encodeURIComponent(t.name)}"># ${escapeHtml(t.name)} <span class="chip-count">${Number(t.count || 0)}</span></a>`)
        .join('')}</div>`
    : '';

  return (
    '<header class="essay-header">' +
    `<h1 class="essay-title">${escapeHtml(author.name)}</h1>` +
    `<div class="essay-meta-row"><p class="essay-subtitle">${notes.length} 段思考 · ${formatCharCount(totalChars)}</p></div>` +
    tagsHtml +
    '</header>' +
    renderNotesStream(notes, { tzOffsetMs, showAuthor: false, showTagPill: true, showYearDivider: true }) +
    otherAuthorsHtml
  );
}

function renderStarsIndex(bootstrap, siteConfig, tzOffsetMs) {
  const notes = Array.isArray(bootstrap.notes) ? bootstrap.notes : [];
  const header = renderIndexHeader(siteConfig) + renderBrowseTabs('stars', notes.length);
  const footer = renderIndexFooter(siteConfig);
  if (!notes.length) {
    return `${header}<div class="state-message">还没有被点亮的星标思考。</div>${footer}`;
  }
  const totalChars = notes.reduce((s, n) => s + countNoteChars(n.content), 0);
  return (
    `${header}` +
    `<div class="archive-summary-bar"><span class="archive-summary-text">共 ${notes.length} 段星标思考 · ${formatCharCount(totalChars)}</span></div>` +
    renderNotesStream(notes, { tzOffsetMs, showAuthor: true, showTagPill: true, showYearDivider: true }) +
    footer
  );
}

/**
 * Renders clean, semantic SSR HTML for `<main id="app">` from the existing bootstrap payload.
 * Returns null if bootstrap is absent or unrecognized (leaving the static shell intact).
 */
export function renderBootstrapMainHtml(bootstrap, siteConfig = null) {
  if (!bootstrap || typeof bootstrap !== 'object' || !bootstrap.kind) return null;
  if (bootstrap.privateSite) {
    return renderPrivateDoorway(siteConfig);
  }
  const tzOffsetMs = getTzOffsetMs(siteConfig);
  switch (bootstrap.kind) {
    case 'nian-index':
      return renderNianIndex(bootstrap, siteConfig, tzOffsetMs);
    case 'nian-tag':
      return renderNianTag(bootstrap, siteConfig, tzOffsetMs);
    case 'dates-index':
      return renderDatesIndex(bootstrap, siteConfig, tzOffsetMs);
    case 'dates-detail':
      return renderDatesDetail(bootstrap, siteConfig, tzOffsetMs);
    case 'authors-index':
      return renderAuthorsIndex(bootstrap, siteConfig, tzOffsetMs);
    case 'authors-detail':
      return renderAuthorsDetail(bootstrap, siteConfig, tzOffsetMs);
    case 'stars-index':
      return renderStarsIndex(bootstrap, siteConfig, tzOffsetMs);
    default:
      return null;
  }
}

function resolveOriginPrefix(pageUrl) {
  try {
    const u = new URL(String(pageUrl || ''));
    return u.origin;
  } catch {
    return '';
  }
}

function renderNotesMarkdown(notes, { tzOffsetMs, showAuthor = true, showTag = false, origin = '' } = {}) {
  if (!Array.isArray(notes) || !notes.length) return '_暂无内容_\n';
  return notes
    .map((n) => {
      const metaParts = [];
      const ts = formatTimestamp(n.createdAt, tzOffsetMs);
      if (ts) metaParts.push(ts);
      if (showAuthor && n.author?.name) metaParts.push(n.author.name);
      if (showTag && Array.isArray(n.tags) && n.tags.length) {
        metaParts.push(n.tags.map((t) => `#${t}`).join(' '));
      }
      if (n.isStarred) metaParts.push('★');
      const heading = `## ${metaParts.join(' · ') || `#${n.id}`}`;
      const body = String(n.content || '').trim();
      const extra = [];
      if (n.replyTo?.id) {
        const refLink = n.replyTo.tag
          ? `${origin}/nian/${encodeURIComponent(n.replyTo.tag)}#note-${n.replyTo.id}`
          : `#note-${n.replyTo.id}`;
        extra.push(`> 引用：[${n.replyTo.snippet || '原笔记'}](${refLink})`);
      }
      return [heading, '', body, ...(extra.length ? ['', ...extra] : [])].join('\n');
    })
    .join('\n\n---\n\n');
}

/**
 * Renders a compact, pure UTF-8 Markdown representation of a public reading page
 * for `?format=md` / `?format=txt` (roughly 3–4x smaller than full HTML + JSON).
 */
export function renderBootstrapMarkdown(bootstrap, siteConfig = null, pageUrl = '') {
  if (!bootstrap || typeof bootstrap !== 'object' || !bootstrap.kind) return null;
  const siteName = siteConfig?.name || '念';
  if (bootstrap.privateSite) {
    return `# ${siteName}\n\n本站为私密思考空间，请先登录后阅读。\n`;
  }
  const tzOffsetMs = getTzOffsetMs(siteConfig);
  const origin = resolveOriginPrefix(pageUrl);

  switch (bootstrap.kind) {
    case 'nian-index': {
      const tags = Array.isArray(bootstrap.tags) ? bootstrap.tags : [];
      const totalNotes = tags.reduce((s, t) => s + Number(t.count || 0), 0);
      const lines = [
        `# ${siteName} · 全部主题`,
        '',
        `共 ${tags.length} 个主题、${totalNotes} 段思考。`,
        '',
      ];
      for (const t of tags) {
        const href = `${origin}/nian/${encodeURIComponent(t.name)}`;
        const mdHref = `${href}?format=md`;
        const dateStr = formatShortDate(t.latestAt, tzOffsetMs);
        lines.push(`- **[${t.name}](${href})**（${t.count} 段 · ${formatCharCount(t.charCount)} · ${dateStr} · [Markdown](${mdHref})）`);
        for (const p of (t.previews || []).slice(0, 3)) {
          lines.push(`  - ${p}`);
        }
      }
      return `${lines.join('\n')}\n`;
    }
    case 'nian-tag': {
      const tagName = bootstrap.tag?.name || bootstrap.requestedTag || '';
      const notes = Array.isArray(bootstrap.notes) ? bootstrap.notes : [];
      const totalChars = notes.reduce((s, n) => s + countNoteChars(n.content), 0);
      const header = [
        `# ${tagName} · ${siteName}`,
        '',
        `共 ${notes.length} 段思考 · ${formatCharCount(totalChars)}`,
        '',
      ].join('\n');
      if (!bootstrap.found || !notes.length) return `${header}这个主题下还没有内容。\n`;
      return `${header}\n${renderNotesMarkdown(notes, { tzOffsetMs, showAuthor: true, showTag: false, origin })}\n`;
    }
    case 'dates-index': {
      const dates = Array.isArray(bootstrap.dates) ? bootstrap.dates : [];
      const totalNotes = dates.reduce((s, d) => s + Number(d.count || 0), 0);
      const totalChars = dates.reduce((s, d) => s + Number(d.charCount || 0), 0);
      const lines = [
        `# 日期归档 · ${siteName}`,
        '',
        `共记录 ${dates.length} 天 · ${totalNotes} 段思考 · ${formatCharCount(totalChars)}`,
        '',
      ];
      for (const d of dates) {
        const href = `${origin}/nian/dates/${encodeURIComponent(d.date)}`;
        const tagText = Array.isArray(d.tags) && d.tags.length ? ` · ${d.tags.map((t) => `#${t}`).join(' ')}` : '';
        lines.push(`- **[${d.date}](${href})**（${d.count} 段 · ${formatCharCount(d.charCount)}${tagText} · [Markdown](${href}?format=md)）`);
        for (const it of (d.items || []).slice(0, 5)) {
          lines.push(`  - ${it.snippet || ''}`);
        }
      }
      return `${lines.join('\n')}\n`;
    }
    case 'dates-detail': {
      const dateKey = bootstrap.date || '';
      const wk = getWeekdayFromDateKey(dateKey);
      const notes = Array.isArray(bootstrap.notes) ? bootstrap.notes : [];
      const totalChars = notes.reduce((s, n) => s + countNoteChars(n.content), 0);
      const header = [
        `# ${dateKey.replace(/-/g, '.')}${wk ? ` ${wk}` : ''} · ${siteName}`,
        '',
        `共 ${notes.length} 段思考 · ${formatCharCount(totalChars)}`,
        '',
      ].join('\n');
      if (!bootstrap.found || !notes.length) return `${header}这一天没有公开记录。\n`;
      return `${header}\n${renderNotesMarkdown(notes, { tzOffsetMs, showAuthor: true, showTag: true, origin })}\n`;
    }
    case 'authors-index': {
      const authors = Array.isArray(bootstrap.authors) ? bootstrap.authors : [];
      const lines = [`# 作者目录 · ${siteName}`, ''];
      for (const a of authors) {
        const href = `${origin}/nian/authors/${encodeURIComponent(a.id)}`;
        lines.push(`## [${a.name}](${href})（${a.count} 段 · ${formatCharCount(a.charCount)} · [Markdown](${href}?format=md)）`);
        if (Array.isArray(a.topTags) && a.topTags.length) {
          lines.push(`常写主题：${a.topTags.map((t) => `#${t.name}(${t.count})`).join(' · ')}`);
        }
        for (const n of (a.recentNotes || []).slice(0, 10)) {
          lines.push(`- ${n.snippet || ''}${n.tag ? ` (#${n.tag})` : ''}`);
        }
        lines.push('');
      }
      return `${lines.join('\n')}\n`;
    }
    case 'authors-detail': {
      const author = bootstrap.author;
      const notes = Array.isArray(bootstrap.notes) ? bootstrap.notes : [];
      const totalChars = notes.reduce((s, n) => s + countNoteChars(n.content), 0);
      const name = author?.name || bootstrap.authorKey || '作者';
      const header = [
        `# ${name} · 作者 · ${siteName}`,
        '',
        `共 ${notes.length} 段思考 · ${formatCharCount(totalChars)}`,
        '',
      ].join('\n');
      if (!bootstrap.found || !author) return `${header}未找到该作者的公开记录。\n`;
      return `${header}\n${renderNotesMarkdown(notes, { tzOffsetMs, showAuthor: false, showTag: true, origin })}\n`;
    }
    case 'stars-index': {
      const notes = Array.isArray(bootstrap.notes) ? bootstrap.notes : [];
      const totalChars = notes.reduce((s, n) => s + countNoteChars(n.content), 0);
      const header = [
        `# 星标思考 · ${siteName}`,
        '',
        `共 ${notes.length} 段星标思考 · ${formatCharCount(totalChars)}`,
        '',
      ].join('\n');
      if (!notes.length) return `${header}还没有被点亮的星标思考。\n`;
      return `${header}\n${renderNotesMarkdown(notes, { tzOffsetMs, showAuthor: true, showTag: true, origin })}\n`;
    }
    default:
      return null;
  }
}

import { getAuthorColor } from './colors.js';
import {
  apiFetch,
  escapeHtml,
  getCachedUser,
  getStoredPrefs,
  getStoredToken,
  renderCustomEmojis,
  setCachedUser,
  setStoredToken,
} from './markdown.js';
import {
  bindActivityHeatmaps,
  bindEntryMarkActions,
  bindFeaturedNoteCard,
  bindQuoteLinkClicks,
  buildNoteReplyWriteHref,
  buildPageQueryString,
  buildViewerCacheScope,
  canShareNote,
  clearAllReadingSwrCaches,
  consumeBootstrapData,
  copyCanonicalNoteLink,
  createAmbientHeaderController,
  createInlineEditController,
  createLongEntryFoldController,
  createShareController,
  createStarFilterController,
  createToastController,
  formatCharCount,
  formatDateDots,
  formatTimeHm,
  getWeekdayFromDateKey,
  hydrateViewerFromBootstrap,
  ICON_BACK,
  ICON_PEN_NIB,
  ICON_SORT_ASC,
  ICON_SORT_DESC,
  ICON_STAR_FILLED,
  initReadingTopbarAndSearch,
  readPageQueryParams,
  readSessionSwrCache,
  registerAppServiceWorker,
  SITE_LOGO_HTML,
  renderActivityHeatmapHtml,
  renderBrowseTabsHtml,
  renderDetailSkeletonHtml,
  renderEntryFooterHtml,
  renderFeaturedNoteCardHtml,
  renderIndexFooterHtml,
  renderIndexSkeletonHtml,
  renderNoteQuoteLinksHtml,
  renderPrivateSiteDoorwayHtml,
  scrollToHashAnchor,
  syncPageUrlQuery,
  toPlainCaption,
  writeSessionSwrCache,
} from './reading-shared.js';
import { formatPageTitle, SITE_NAME } from './site-config.js';
import { initWeChatRuntime, updateShareMeta } from './wechat.js';

const shellEl = document.querySelector('.garden-shell');
const appEl = document.getElementById('app');
const primaryNavLinkEl = document.getElementById('primary-nav-link');
const orderToggleEl = document.getElementById('order-toggle');
const starFilterToggleEl = document.getElementById('star-filter-toggle');
const shareTriggerEl = document.getElementById('share-trigger');
const toastEl = document.getElementById('toast');

const state = {
  user: null,
  isolationEnabled: true,
  lastDataIsolated: null,
  prefs: getStoredPrefs(),
  listOrder: 'desc', // 'desc' (newest day first) | 'asc' (oldest day first)
  detailOrder: 'asc', // 'asc' (chronological within the day) | 'desc'
  fulltext: false,
  featuredNoteId: null,
  heatmapMetric: 'count', // 'count' (default) | 'chars'
  calendarMonth: '', // 'YYYY-MM' displayed in the stationery mini calendar
  selectedDate: null, // 'YYYY-MM-DD' selected in calendar (shows that day's full timeline without leaving /dates)
  selectedDayNotes: [],
  selectedDayLoading: false,
  selectedDayError: '',
  dayNotesCache: new Map(), // dateKey -> notes[] (stored in asc order)
  currentDate: null,
  allDates: [],
  footer: null,
  allTags: [],
  notes: [],
  editingNoteId: null,
  editDraftContent: '',
  editTag: '',
  editTagTrayOpen: false,
  confirmDeleteId: null,
};

const showToast = createToastController(toastEl);

const starFilter = createStarFilterController({
  buttonEl: starFilterToggleEl,
  onChange: () => {
    if (!state.currentDate) return;
    if (state.editingNoteId) editor.resetEditState();
    syncDatesUrlQuery();
    renderDateDetailMarkup();
    updateDateDetailShareMeta(state.currentDate, formatDateDots(state.currentDate));
  },
});

const share = createShareController({
  buttonEl: shareTriggerEl,
  appEl,
  showToast,
  getNotes: () => state.notes,
  getPageShareDescriptor: () => {
    if (state.currentDate) {
      if (!state.notes.length) return { disabled: true };
      const dots = formatDateDots(state.currentDate);
      const totalChars = state.notes.reduce(
        (sum, n) => sum + String(n.content || '').replace(/\s+/g, '').length,
        0
      );
      return {
        title: formatPageTitle(dots),
        subtitle: `${state.notes.length} 段思考 · ${formatCharCount(totalChars)}`,
        path: `/nian/dates/${encodeURIComponent(state.currentDate)}`,
        defaultOrder: 'asc',
        order: state.detailOrder,
        supportsOrder: true,
        supportsFulltext: true,
        fulltext: state.fulltext,
        supportsStarred: true,
        starred: starFilter.isActive(),
      };
    }
    const totalNotes = state.allDates.reduce((s, d) => s + Number(d.count || 0), 0);
    return {
      title: formatPageTitle('日期'),
      subtitle: state.allDates.length
        ? `共 ${state.allDates.length} 天、${totalNotes} 段思考`
        : '按日期时间线回望每一天的思考碎片',
      path: '/nian/dates',
      defaultOrder: 'desc',
      order: state.listOrder,
      supportsOrder: true,
    };
  },
});

function syncDatesUrlQuery() {
  if (state.currentDate) {
    syncPageUrlQuery({
      defaultOrder: 'asc',
      order: state.detailOrder,
      fulltext: state.fulltext,
      starred: starFilter.isActive(),
      noteId: state.featuredNoteId,
    });
  } else {
    syncPageUrlQuery({
      defaultOrder: 'desc',
      order: state.listOrder,
    });
  }
}

let tagsLoadPromise = null;
function ensureAllTagsLoaded() {
  if (state.allTags.length) return Promise.resolve(state.allTags);
  if (tagsLoadPromise) return tagsLoadPromise;
  tagsLoadPromise = apiFetch('/nian/api/tags')
    .then((data) => {
      state.allTags = data?.tags || [];
      if (state.editingNoteId && state.editTagTrayOpen && state.currentDate) {
        renderDateDetailMarkup();
      }
      return state.allTags;
    })
    .catch(() => [])
    .finally(() => {
      tagsLoadPromise = null;
    });
  return tagsLoadPromise;
}

const editor = createInlineEditController({
  appEl,
  state,
  showToast,
  renderDetail: () => renderDateDetailMarkup(),
  onAfterMutate: async () => {
    if (state.currentDate) {
      const asc = state.detailOrder === 'desc' ? [...state.notes].reverse() : [...state.notes];
      state.dayNotesCache.set(state.currentDate, asc);
    }
    state.allDates = [];
    if (!state.editingNoteId && state.currentDate) {
      await renderDateDetail(state.currentDate, { forceRefresh: true, silent: true });
    }
  },
  getAllTags: () => state.allTags,
  onTagTrayOpen: () => ensureAllTagsLoaded(),
});

const ambientHeader = createAmbientHeaderController({ shellEl });

const fold = createLongEntryFoldController({
  rootEl: appEl,
  isBlocked: () => {
    const searchModal = document.getElementById('search-modal');
    return Boolean(state.editingNoteId) || Boolean(searchModal && !searchModal.classList.contains('hidden'));
  },
});

const shell = initReadingTopbarAndSearch({
  state,
  getAllTags: () => state.allTags,
  guardUnsavedEdit: editor.guardUnsavedEdit,
  onTypographyChange: () => fold.refresh(),
  onSearchOpen: () => {
    fold.updateFloating();
    return ensureAllTagsLoaded();
  },
  onSearchClose: () => fold.updateFloating(),
});

function getDateFromLocation() {
  const path = window.location.pathname.replace(/\/+$/, '');
  if (path === '/nian/dates' || path === '/nian/dates/index.html') return null;
  if (path.startsWith('/nian/dates/')) {
    const raw = path.slice('/nian/dates/'.length);
    try {
      return decodeURIComponent(raw).trim() || null;
    } catch {
      return raw.trim() || null;
    }
  }
  return null;
}

function navigateTo(url, replace = false) {
  if (replace) window.history.replaceState({}, '', url);
  else window.history.pushState({}, '', url);
  renderRoute();
}

function syncOrderToggle() {
  if (!orderToggleEl) return;
  orderToggleEl.classList.remove('hidden');
  if (state.currentDate) {
    orderToggleEl.innerHTML = state.detailOrder === 'asc' ? ICON_SORT_ASC : ICON_SORT_DESC;
    const label =
      state.detailOrder === 'asc'
        ? '当前：当日从早到晚（点击切换）'
        : '当前：当日从晚到早（点击切换）';
    orderToggleEl.title = label;
    orderToggleEl.setAttribute('aria-label', label);
  } else {
    orderToggleEl.innerHTML = state.listOrder === 'asc' ? ICON_SORT_ASC : ICON_SORT_DESC;
    const label =
      state.listOrder === 'asc'
        ? '当前：日期从旧到新（点击切换）'
        : '当前：日期从新到旧（点击切换）';
    orderToggleEl.title = label;
    orderToggleEl.setAttribute('aria-label', label);
  }
}

async function checkAuth() {
  const prevUserId = state.user?.id || null;
  try {
    const res = await apiFetch('/nian/api/auth/me');
    if (res?.authenticated && res?.user) {
      const enriched = {
        ...res.user,
        isolationEnabled: res.isolationEnabled !== false,
        multiUser: Boolean(res?.multiUser),
      };
      state.user = enriched;
      state.isolationEnabled = res.isolationEnabled !== false;
      setCachedUser(enriched);
      if (res.token) setStoredToken(res.token);
    } else {
      state.user = null;
      state.isolationEnabled = false;
      setCachedUser(null);
      setStoredToken('');
      if (prevUserId) clearAllReadingSwrCaches();
    }
  } catch {
    state.user = null;
    state.isolationEnabled = false;
  }
  shell.syncUserHeader();
  const nextUserId = state.user?.id || null;
  const expectedIsolated = Boolean(state.user && state.isolationEnabled);
  const isolationMismatch =
    state.lastDataIsolated !== null && state.lastDataIsolated !== expectedIsolated;
  const authChanged = prevUserId !== nextUserId;

  if (isolationMismatch || (authChanged && !state.editingNoteId)) {
    state.dayNotesCache.clear();
    state.footer = null;
    state.allDates = [];
    renderRoute({ forceRefresh: true, silent: true });
    return;
  }
  if (!state.currentDate && state.allDates.length) {
    renderDatesIndexMarkup();
  } else if (authChanged && state.currentDate && state.notes.length && !state.editingNoteId) {
    renderDateDetailMarkup();
  }
}

let datesListRequest = 0;
async function fetchAllDates(order = state.listOrder) {
  const seq = ++datesListRequest;
  const scope = buildViewerCacheScope(state);
  const data = await apiFetch(`/nian/api/dates?order=${encodeURIComponent(order)}`);
  if (seq !== datesListRequest || scope !== buildViewerCacheScope(state)) return state.allDates;
  state.listOrder = order;
  state.allDates = data?.dates || [];
  if (typeof data?.isolated === 'boolean') {
    state.lastDataIsolated = data.isolated;
  }
  writeSessionSwrCache(`nian-dates-${order}`, scope, state.allDates);
  return state.allDates;
}

function bindDateLinks(container) {
  for (const link of container.querySelectorAll('[data-date-link]')) {
    link.addEventListener('click', (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      const href = link.getAttribute('href');
      if (!editor.guardUnsavedEdit(`nav:${href}`, '当前编辑尚未保存，再次点击放弃并切换日期')) {
        return;
      }
      navigateTo(href);
      if (!href || !href.includes('#')) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });
  }
}

function formatMonthLabel(ym) {
  const m = String(ym || '').match(/^(\d{4})-(\d{2})$/);
  if (!m) return ym || '';
  return `${m[1]} 年 ${Number(m[2])} 月`;
}

function shiftYearMonth(ym, deltaMonths) {
  const m = String(ym || '').match(/^(\d{4})-(\d{2})$/);
  if (!m) return ym;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1 + deltaMonths, 1));
  const y = d.getUTCFullYear();
  const mon = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${mon}`;
}

function getLatestMonthKey(dates) {
  if (!dates.length) return '';
  let maxKey = '';
  for (const d of dates) {
    const ym = String(d.date || '').slice(0, 7);
    if (ym > maxKey) maxKey = ym;
  }
  return maxKey;
}

function getIntensityTier(charCount) {
  const n = Number(charCount || 0);
  if (n >= 2500) return 3;
  if (n >= 600) return 2;
  return 1;
}

function renderCalendarSheetHtml(dates) {
  const latestMonth = getLatestMonthKey(dates);
  if (!latestMonth) return '';

  const activeMonth = state.calendarMonth || latestMonth;
  state.calendarMonth = activeMonth;

  const dateMap = new Map(dates.map((item) => [item.date, item]));
  const monthEntries = dates.filter((item) => String(item.date || '').startsWith(`${activeMonth}-`));
  const monthChars = monthEntries.reduce((s, d) => s + Number(d.charCount || 0), 0);

  const m = activeMonth.match(/^(\d{4})-(\d{2})$/);
  const year = Number(m[1]);
  const monthIndex = Number(m[2]) - 1;
  const firstDayUtc = new Date(Date.UTC(year, monthIndex, 1));
  // Monday-start offset: Mon=0 .. Sun=6
  const startOffset = (firstDayUtc.getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();

  const cells = [];
  for (let i = 0; i < startOffset; i++) {
    cells.push('<span class="cal-cell is-pad" aria-hidden="true"></span>');
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const dayStr = String(day).padStart(2, '0');
    const dateKey = `${activeMonth}-${dayStr}`;
    const item = dateMap.get(dateKey);
    if (item) {
      const tier = getIntensityTier(item.charCount);
      const weekday = getWeekdayFromDateKey(dateKey);
      const isSelected = state.selectedDate === dateKey;
      const title = `${formatDateDots(dateKey)} ${weekday} · 共 ${item.count} 条 · ${formatCharCount(item.charCount)}`;
      cells.push(`
        <button
          type="button"
          class="cal-cell is-active is-tier-${tier} ${isSelected ? 'is-selected' : ''}"
          data-cal-select="${escapeHtml(dateKey)}"
          aria-pressed="${isSelected ? 'true' : 'false'}"
          title="${escapeHtml(title)}"
          aria-label="${escapeHtml(title)}"
        >
          <span class="cal-day-num">${day}</span>
          <span class="cal-day-dot" aria-hidden="true"></span>
        </button>
      `);
    } else {
      cells.push(`<span class="cal-cell is-empty"><span class="cal-day-num">${day}</span></span>`);
    }
  }

  const prevMonth = shiftYearMonth(activeMonth, -1);
  const nextMonth = shiftYearMonth(activeMonth, 1);
  const canJumpLatest = activeMonth !== latestMonth;

  return `
    <section class="date-calendar-sheet" aria-label="月历速览">
      <div class="cal-sheet-head">
        <div class="cal-sheet-title-wrap">
          <h2 class="cal-sheet-title">${escapeHtml(formatMonthLabel(activeMonth))}</h2>
          <span class="cal-sheet-sub">${
            monthEntries.length
              ? `${monthEntries.length} 天落笔 · ${formatCharCount(monthChars)}`
              : '本月暂无记录'
          }</span>
        </div>
        <div class="cal-sheet-nav">
          ${
            canJumpLatest
              ? `<button type="button" class="cal-nav-latest" data-cal-month="${escapeHtml(latestMonth)}">最近</button>`
              : ''
          }
          <button type="button" class="cal-nav-btn" data-cal-month="${escapeHtml(prevMonth)}" title="上个月" aria-label="上个月">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6" /></svg>
          </button>
          <button type="button" class="cal-nav-btn" data-cal-month="${escapeHtml(nextMonth)}" title="下个月" aria-label="下个月">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 6 15 12 9 18" /></svg>
          </button>
        </div>
      </div>
      <div class="cal-weekdays" aria-hidden="true">
        <span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span><span>日</span>
      </div>
      <div class="cal-grid">${cells.join('')}</div>
    </section>
  `;
}

function renderSelectedDayTimelineMarkup() {
  const dateKey = state.selectedDate;
  if (!dateKey) return '';
  const dots = formatDateDots(dateKey);
  const weekday = getWeekdayFromDateKey(dateKey);
  const summary = state.allDates.find((d) => d.date === dateKey);
  const dayHref = `/nian/dates/${encodeURIComponent(dateKey)}`;

  let bodyHtml = '';
  if (state.selectedDayLoading) {
    bodyHtml = '<div class="state-message">正在展开当日时间线……</div>';
  } else if (state.selectedDayError) {
    bodyHtml = `<div class="state-message state-error">${escapeHtml(state.selectedDayError)}</div>`;
  } else if (!state.selectedDayNotes.length) {
    bodyHtml = '<div class="state-message">这一天还没有留下记录。</div>';
  } else {
    const orderedNotes =
      state.listOrder === 'desc'
        ? [...state.selectedDayNotes].reverse()
        : [...state.selectedDayNotes];

    const rowsHtml = orderedNotes
      .map((note) => {
        const timeText = formatTimeHm(note.createdAt);
        const excerpt = toPlainCaption(note.content, 160);
        const tagName = (note.tags && note.tags[0]) || '';
        const authorName = note.author?.name || '';
        const authorColor = getAuthorColor(note.author?.color);
        const noteHref = `${dayHref}#note-${note.id}`;

        return `
          <a class="day-timeline-row" href="${noteHref}" data-date-link="${escapeHtml(dateKey)}">
            <div class="day-timeline-time">${escapeHtml(timeText)}</div>
            <div class="chronicle-axis" aria-hidden="true">
              <span class="chronicle-node"></span>
            </div>
            <div class="day-timeline-body">
              <p class="day-timeline-excerpt">${renderCustomEmojis(escapeHtml(excerpt))}</p>
              <div class="day-timeline-meta">
                ${tagName ? `<span class="chronicle-tag"># ${escapeHtml(tagName)}</span>` : ''}
                ${
                  authorName
                    ? `<span class="day-timeline-author" style="--sig-dot: ${authorColor.dot}; --sig-text: ${authorColor.text}; --sig-text-dark: ${authorColor.darkText};">
                         <span class="sig-dot" aria-hidden="true"></span>
                         <span>${escapeHtml(authorName)}</span>
                       </span>`
                    : ''
                }
              </div>
            </div>
          </a>
        `;
      })
      .join('');

    bodyHtml = `<div class="day-timeline-list">${rowsHtml}</div>`;
  }

  const countText = summary
    ? `共 ${summary.count} 条 · ${formatCharCount(summary.charCount)}`
    : state.selectedDayNotes.length
      ? `共 ${state.selectedDayNotes.length} 条`
      : '';

  return `
    <section class="selected-day-section" aria-label="${escapeHtml(dots)} 当日时间线">
      <header class="selected-day-head">
        <div class="selected-day-title-wrap">
          <h2 class="selected-day-title">${escapeHtml(dots)} ${weekday ? `<span class="selected-day-week">${escapeHtml(weekday)}</span>` : ''}</h2>
          ${countText ? `<span class="selected-day-count">${escapeHtml(countText)}</span>` : ''}
        </div>
        <div class="selected-day-actions">
          <a class="selected-day-full-link" href="${dayHref}" data-date-link="${escapeHtml(dateKey)}">进入当日全文 →</a>
          <button type="button" class="selected-day-clear-btn" id="clear-selected-date">显示全部</button>
        </div>
      </header>
      ${bodyHtml}
    </section>
  `;
}

function renderChronicleMarkup(dates) {
  const monthGroups = [];
  const groupByYm = new Map();

  for (const item of dates) {
    const ym = String(item.date || '').slice(0, 7) || '未知';
    let group = groupByYm.get(ym);
    if (!group) {
      group = { ym, items: [], noteCount: 0, charCount: 0 };
      groupByYm.set(ym, group);
      monthGroups.push(group);
    }
    group.items.push(item);
    group.noteCount += Number(item.count || 0);
    group.charCount += Number(item.charCount || 0);
  }

  return `
    <div class="date-chronicle">
      ${monthGroups
        .map((group) => {
          const rowsHtml = group.items
            .map((item) => {
              const href = `/nian/dates/${encodeURIComponent(item.date)}`;
              const dayNum = String(item.date || '').slice(8, 10) || '--';
              const weekday = getWeekdayFromDateKey(item.date);
              const noteItems = Array.isArray(item.items) && item.items.length
                ? item.items.slice(0, 5)
                : (Array.isArray(item.previews) ? item.previews.slice(0, 5) : []).map((snippet) => ({
                    id: 0,
                    snippet,
                    createdAt: 0,
                    tag: '',
                    author: null,
                  }));

              const notesHtml = noteItems
                .map((note) => {
                  const noteHref = note.id ? `${href}#note-${note.id}` : href;
                  const timeStr = note.createdAt ? formatTimeHm(note.createdAt) : '';
                  const tagStr = note.tag || '';
                  return `
                    <a class="chronicle-note-item" href="${noteHref}" data-date-link="${escapeHtml(item.date)}">
                      <p class="chronicle-note-excerpt">${renderCustomEmojis(escapeHtml(note.snippet || ''))}</p>
                      ${
                        timeStr || tagStr
                          ? `<div class="chronicle-note-sub">
                               ${timeStr ? `<span class="chronicle-note-time">${escapeHtml(timeStr)}</span>` : ''}
                               ${tagStr ? `<span class="chronicle-note-tag"># ${escapeHtml(tagStr)}</span>` : ''}
                             </div>`
                          : ''
                      }
                    </a>
                  `;
                })
                .join('');

              const authorsList = Array.isArray(item.authors) ? item.authors : [];
              const authorsDotsHtml = authorsList.length
                ? `<span class="chronicle-authors">${authorsList
                    .map((a) => {
                      const c = getAuthorColor(a.color);
                      return `<span class="chronicle-author-dot" style="background: ${c.dot}; border-color: ${c.text};" title="${escapeHtml(a.name)}"></span>`;
                    })
                    .join('')}</span>`
                : '';

              return `
                <article class="chronicle-row">
                  <a class="chronicle-stub" href="${href}" data-date-link="${escapeHtml(item.date)}" title="查看 ${escapeHtml(formatDateDots(item.date))} 全文">
                    <span class="chronicle-day">${escapeHtml(dayNum)}</span>
                    <span class="chronicle-week">${escapeHtml(weekday)}</span>
                  </a>
                  <div class="chronicle-axis" aria-hidden="true">
                    <span class="chronicle-node"></span>
                  </div>
                  <div class="chronicle-body">
                    ${notesHtml ? `<div class="chronicle-note-list">${notesHtml}</div>` : ''}
                    <div class="chronicle-day-foot">
                      <a class="chronicle-total-link" href="${href}" data-date-link="${escapeHtml(item.date)}">
                        <span>共 ${item.count} 条</span>
                        <span class="chronicle-total-arrow" aria-hidden="true">→</span>
                      </a>
                      <span class="chronicle-stats">
                        ${authorsDotsHtml}
                        <span>${formatCharCount(item.charCount)}</span>
                      </span>
                    </div>
                  </div>
                </article>
              `;
            })
            .join('');

          return `
            <section class="chronicle-month" aria-label="${escapeHtml(formatMonthLabel(group.ym))}">
              <header class="chronicle-month-head">
                <h2 class="chronicle-month-title">${escapeHtml(formatMonthLabel(group.ym))}</h2>
                <span class="chronicle-month-rule" aria-hidden="true"></span>
                <span class="chronicle-month-meta">${group.items.length} 天 · 共 ${group.noteCount} 条 · ${formatCharCount(group.charCount)}</span>
              </header>
              <div class="chronicle-list">${rowsHtml}</div>
            </section>
          `;
        })
        .join('')}
    </div>
  `;
}

let selectDaySeq = 0;

async function selectCalendarDate(dateKey) {
  if (!dateKey) return;
  // Clicking the already selected day clears selection and restores full timeline
  if (state.selectedDate === dateKey) {
    state.selectedDate = null;
    state.selectedDayNotes = [];
    state.selectedDayLoading = false;
    state.selectedDayError = '';
    renderDatesIndexMarkup();
    return;
  }

  state.selectedDate = dateKey;
  state.selectedDayError = '';

  const cached = state.user && state.dayNotesCache.get(dateKey);
  if (cached) {
    state.selectedDayNotes = cached;
    state.selectedDayLoading = false;
    renderDatesIndexMarkup();
    return;
  }

  const reqSeq = ++selectDaySeq;
  state.selectedDayNotes = [];
  state.selectedDayLoading = true;
  renderDatesIndexMarkup();

  try {
    const data = await apiFetch(`/nian/api/dates/${encodeURIComponent(dateKey)}?order=asc`);
    if (reqSeq !== selectDaySeq || state.selectedDate !== dateKey) return;
    const notes = data?.notes || [];
    state.dayNotesCache.set(dateKey, notes);
    state.selectedDayNotes = notes;
    state.selectedDayLoading = false;
    renderDatesIndexMarkup();
  } catch (err) {
    if (reqSeq !== selectDaySeq || state.selectedDate !== dateKey) return;
    state.selectedDayLoading = false;
    state.selectedDayError = err.message || '加载当日时间线失败';
    renderDatesIndexMarkup();
  }
}

async function toggleIndexOrder() {
  const next = state.listOrder === 'desc' ? 'asc' : 'desc';
  try {
    await fetchAllDates(next);
    if (!state.currentDate) {
      syncOrderToggle();
      syncDatesUrlQuery();
      renderDatesIndexMarkup();
      updateDatesIndexShareMeta();
    }
  } catch {
    showToast('切换排序失败，请重试');
  }
}

function renderDatesIndexMarkup() {
  const dates = state.allDates;
  // Bespoke chronicle editorial column (distinct from /nian's wide card grid)
  shellEl?.classList.remove('is-grid-index');
  const tabsHtml = renderBrowseTabsHtml('dates', { loggedIn: Boolean(state.user) });
  const siteFooterHtml = renderIndexFooterHtml();

  if (!dates.length) {
    appEl.innerHTML = `
      <section class="index-header">
        <h1 class="index-title" aria-label="${escapeHtml(SITE_NAME)}">${SITE_LOGO_HTML}</h1>
      </section>
      ${tabsHtml}
      <div class="state-message">时间轴上还是一片空白，等待第一天落笔。</div>
      ${siteFooterHtml}
    `;
    ambientHeader.start(appEl);
    return;
  }

  const totalNotes = dates.reduce((s, d) => s + Number(d.count || 0), 0);
  const totalChars = dates.reduce((s, d) => s + Number(d.charCount || 0), 0);
  const orderLabel = state.listOrder === 'asc' ? '从旧到新' : '从新到旧';

  const timelineHtml = state.selectedDate
    ? renderSelectedDayTimelineMarkup()
    : renderChronicleMarkup(dates);

  const heatmapHtml = renderActivityHeatmapHtml({
    id: 'dates-index',
    activity: dates,
    metric: state.heatmapMetric,
    weeks: 26,
    selectedDate: state.selectedDate || '',
  });

  appEl.innerHTML = `
    <section class="index-header">
      <h1 class="index-title" aria-label="${escapeHtml(SITE_NAME)}">${SITE_LOGO_HTML}</h1>
    </section>
    ${tabsHtml}
    <div class="archive-summary-bar">
      <span class="archive-summary-text">共记录 ${dates.length} 天 · ${totalNotes} 段思考 · ${formatCharCount(totalChars)}</span>
      <button type="button" class="archive-order-pill" id="dates-inline-order">${orderLabel}</button>
    </div>
    ${heatmapHtml}
    ${renderCalendarSheetHtml(dates)}
    ${timelineHtml}
    ${siteFooterHtml}
  `;

  bindActivityHeatmaps(appEl, {
    onMetricChange: (nextMetric) => {
      if (state.heatmapMetric === nextMetric) return;
      state.heatmapMetric = nextMetric;
      renderDatesIndexMarkup();
    },
    onSelectDate: (dateKey) => {
      if (!dateKey) return;
      state.calendarMonth = dateKey.slice(0, 7);
      selectCalendarDate(dateKey);
    },
  });

  for (const btn of appEl.querySelectorAll('[data-cal-month]')) {
    btn.addEventListener('click', () => {
      const nextMonth = btn.dataset.calMonth;
      if (!nextMonth) return;
      state.calendarMonth = nextMonth;
      renderDatesIndexMarkup();
    });
  }

  for (const btn of appEl.querySelectorAll('[data-cal-select]')) {
    btn.addEventListener('click', () => {
      selectCalendarDate(btn.dataset.calSelect);
    });
  }

  document.getElementById('clear-selected-date')?.addEventListener('click', () => {
    state.selectedDate = null;
    state.selectedDayNotes = [];
    state.selectedDayLoading = false;
    state.selectedDayError = '';
    renderDatesIndexMarkup();
  });

  document.getElementById('dates-inline-order')?.addEventListener('click', toggleIndexOrder);

  bindDateLinks(appEl);
  ambientHeader.start(appEl);
  share.syncButton();
}

let datesRouteReqSeq = 0;

function updateDatesIndexShareMeta() {
  const totalNotes = state.allDates.reduce((s, d) => s + Number(d.count || 0), 0);
  const q = buildPageQueryString({ defaultOrder: 'desc', order: state.listOrder });
  updateShareMeta({
    title: formatPageTitle('日期'),
    description: state.allDates.length
      ? `共 ${state.allDates.length} 天、${totalNotes} 段思考 · 按日期聚合阅读 · ${SITE_NAME}`
      : `按日期时间线回望每一天的思考碎片 · ${SITE_NAME}`,
    url: `${window.location.origin}/nian/dates${q}`,
  });
}

async function renderDatesIndex({ forceRefresh = false, silent = false } = {}) {
  resetFooterPreviews();
  const reqSeq = ++datesRouteReqSeq;
  const qp = readPageQueryParams({ defaultOrder: 'desc' });
  state.currentDate = null;
  state.listOrder = qp.order;
  state.fulltext = false;
  state.featuredNoteId = null;
  state.selectedDate = null;
  state.selectedDayNotes = [];
  state.selectedDayLoading = false;
  state.selectedDayError = '';
  fold.reset();
  editor.resetEditState();
  document.title = formatPageTitle('日期');

  primaryNavLinkEl.classList.add('icon-write-nav');
  primaryNavLinkEl.href = '/nian/write/?new=1';
  primaryNavLinkEl.innerHTML = ICON_PEN_NIB;
  primaryNavLinkEl.title = '写';
  primaryNavLinkEl.setAttribute('aria-label', '写');
  primaryNavLinkEl.onclick = null;
  syncOrderToggle();
  starFilter.setVisible(false);
  share.syncButton();
  shellEl?.classList.remove('is-grid-index');

  const bootstrap = !forceRefresh ? consumeBootstrapData('dates-index') : null;
  if (bootstrap?.privateSite) {
    shareTriggerEl?.classList.add('hidden');
    appEl.innerHTML = renderPrivateSiteDoorwayHtml();
    return;
  }
  if (bootstrap && Array.isArray(bootstrap.dates)) {
    const bOrder = bootstrap.order === 'asc' ? 'asc' : 'desc';
    state.allDates = bOrder === state.listOrder ? bootstrap.dates : [...bootstrap.dates].reverse();
    if (typeof bootstrap.isolated === 'boolean') {
      state.lastDataIsolated = bootstrap.isolated;
    }
    writeSessionSwrCache(`nian-dates-${bOrder}`, buildViewerCacheScope(state), bootstrap.dates);
    state.calendarMonth = getLatestMonthKey(state.allDates);
    renderDatesIndexMarkup();
    updateDatesIndexShareMeta();
    return;
  }

  if (!forceRefresh && state.allDates.length === 0) {
    const swrDates = readSessionSwrCache(`nian-dates-${state.listOrder}`, buildViewerCacheScope(state));
    if (Array.isArray(swrDates) && swrDates.length > 0) {
      state.allDates = swrDates;
    }
  }
  if (state.user && !forceRefresh && state.allDates.length > 0) {
    const prevFp = JSON.stringify(state.allDates.map((d) => [d.date, d.count, d.charCount, d.latestAt]));
    if (!state.calendarMonth) state.calendarMonth = getLatestMonthKey(state.allDates);
    renderDatesIndexMarkup();
    updateDatesIndexShareMeta();

    fetchAllDates()
      .then((fresh) => {
        if (reqSeq !== datesRouteReqSeq || state.currentDate) return;
        const nextFp = JSON.stringify(fresh.map((d) => [d.date, d.count, d.charCount, d.latestAt]));
        if (nextFp !== prevFp) {
          if (!state.calendarMonth) state.calendarMonth = getLatestMonthKey(fresh);
          renderDatesIndexMarkup();
          updateDatesIndexShareMeta();
        }
      })
      .catch((err) => {
        if (reqSeq !== datesRouteReqSeq || state.currentDate) return;
        if (err?.status === 401 || err?.data?.privateSite) {
          clearAllReadingSwrCaches();
          state.allDates = [];
          appEl.innerHTML = renderPrivateSiteDoorwayHtml();
        }
      });
    return;
  }

  if (!silent || state.allDates.length === 0) {
    appEl.innerHTML = renderIndexSkeletonHtml('dates', { loggedIn: Boolean(state.user) });
  }

  try {
    await fetchAllDates();
    if (reqSeq !== datesRouteReqSeq || state.currentDate) return;
    state.calendarMonth = getLatestMonthKey(state.allDates);
    renderDatesIndexMarkup();
    updateDatesIndexShareMeta();
  } catch (err) {
    if (reqSeq !== datesRouteReqSeq || state.currentDate) return;
    if (err?.status === 401 || err?.data?.privateSite) {
      appEl.innerHTML = renderPrivateSiteDoorwayHtml();
      return;
    }
    if (!silent || state.allDates.length === 0) {
      appEl.innerHTML = `<div class="state-message state-error">${escapeHtml(err.message || '加载失败')}</div>`;
    }
  }
}

let footerPreviewBatch = null;
let stopWatchingFooter = null;

function resetFooterPreviews() {
  stopWatchingFooter?.();
  stopWatchingFooter = null;
  footerPreviewBatch = null;
}

function bindFooterPreviews() {
  stopWatchingFooter?.();
  stopWatchingFooter = null;
  const list = appEl.querySelector('.date-strip-list');
  if (!list || !state.footer?.recent?.length) return;
  const footer = state.footer;
  const scope = buildViewerCacheScope(state);
  if (footerPreviewBatch?.footer !== footer || footerPreviewBatch.scope !== scope) {
    footerPreviewBatch = { footer, scope, request: null, previews: null };
  }
  const batch = footerPreviewBatch;
  const retry = appEl.querySelector('[data-retry-date-previews]');
  const isCurrent = () => list.isConnected && batch === footerPreviewBatch && scope === buildViewerCacheScope(state);
  function fill(previews) {
    for (const slot of list.querySelectorAll('[data-date-preview]')) {
      slot.textContent = previews[slot.dataset.datePreview] || '';
    }
  }
  if (batch.previews) {
    fill(batch.previews);
    return;
  }
  async function load() {
    if (!isCurrent()) return;
    stopWatchingFooter?.();
    stopWatchingFooter = null;
    retry.hidden = true;
    try {
      const dates = footer.recent.map(item => item.date).join(',');
      batch.request ??= apiFetch('/nian/api/dates?previewDates=' + encodeURIComponent(dates));
      const { previews } = await batch.request;
      if (!isCurrent()) return;
      batch.previews = previews;
      fill(previews);
    } catch {
      if (!isCurrent()) return;
      batch.request = null;
      retry.hidden = false;
    }
  }
  retry.onclick = load;
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) load();
    }, { rootMargin: '160px 0px' });
    stopWatchingFooter = () => observer.disconnect();
    observer.observe(list);
  } else {
    const check = () => {
      const rect = list.getBoundingClientRect();
      if (rect.top <= window.innerHeight + 160 && rect.bottom >= -160) load();
    };
    window.addEventListener('scroll', check, { passive: true });
    window.addEventListener('resize', check);
    stopWatchingFooter = () => {
      window.removeEventListener('scroll', check);
      window.removeEventListener('resize', check);
    };
    check();
  }
}

function renderDateFooterHtml() {
  if (!state.footer) return '';
  const prevItem = state.footer.previous ? { date: state.footer.previous } : null;
  const nextItem = state.footer.next ? { date: state.footer.next } : null;

  const pagerHtml =
    prevItem || nextItem
      ? `
        <nav class="date-detail-pager" aria-label="相邻日期翻页">
          ${
            prevItem
              ? `<a class="date-pager-link is-prev" href="/nian/dates/${encodeURIComponent(prevItem.date)}" data-date-link="${escapeHtml(prevItem.date)}">
                   <span class="date-pager-dir">← 上一日</span>
                   <span class="date-pager-val">${escapeHtml(formatDateDots(prevItem.date))} ${escapeHtml(getWeekdayFromDateKey(prevItem.date))}</span>
                 </a>`
              : '<span></span>'
          }
          ${
            nextItem
              ? `<a class="date-pager-link is-next" href="/nian/dates/${encodeURIComponent(nextItem.date)}" data-date-link="${escapeHtml(nextItem.date)}">
                   <span class="date-pager-dir">下一日 →</span>
                   <span class="date-pager-val">${escapeHtml(formatDateDots(nextItem.date))} ${escapeHtml(getWeekdayFromDateKey(nextItem.date))}</span>
                 </a>`
              : '<span></span>'
          }
        </nav>
      `
      : '';

  const recentStrip = state.footer.recent
    .map((item) => {
      const isCurrent = item.date === state.currentDate;
      return `
        <a
          class="date-strip-pill ${isCurrent ? 'is-current' : ''}"
          href="/nian/dates/${encodeURIComponent(item.date)}"
          data-date-link="${escapeHtml(item.date)}"
          ${isCurrent ? 'aria-current="page"' : ''}
        >
          <span class="date-strip-num">${escapeHtml(formatDateDots(item.date))}</span>
          <span class="date-strip-meta">${item.count} 段</span>
          <span class="date-strip-preview" data-date-preview="${escapeHtml(item.date)}"></span>
        </a>
      `;
    })
    .join('');

  return `
    <section class="essay-tag-footer date-detail-footer" aria-label="其他日期">
      ${pagerHtml}
      <div class="date-strip-head">
        <h2 class="essay-tag-footer-title">近期日期</h2>
        <a class="date-strip-all" href="/nian/dates" data-date-link="">全部时间轴 →</a>
      </div>
      <div class="date-strip-list">${recentStrip}</div>
      <button type="button" class="date-strip-retry" data-retry-date-previews hidden>重新加载预览</button>
    </section>
  `;
}

function renderDateDetailMarkup() {
  const dateKey = state.currentDate;
  const dots = formatDateDots(dateKey);
  const weekday = getWeekdayFromDateKey(dateKey);
  const allNotes = state.notes;
  const starOnly = starFilter.isActive();
  const notes = starOnly ? allNotes.filter((n) => n.isStarred) : allNotes;
  const footerHtml = renderDateFooterHtml();

  if (!allNotes.length) {
    appEl.innerHTML = `
      <header class="essay-header">
        <h1 class="essay-title date-card-title">${escapeHtml(dots)} ${weekday ? `<span class="date-weekday-lg">${escapeHtml(weekday)}</span>` : ''}</h1>
      </header>
      <div class="state-message">这一天还没有留下记录。</div>
      ${footerHtml}
    `;
    bindDateLinks(appEl);
    bindFooterPreviews();
    return;
  }

  const parts = [];
  notes.forEach((note, index) => {
    if (index > 0) {
      parts.push('<div class="entry-divider" aria-hidden="true"><span class="entry-divider-mark"></span></div>');
    }

    if (state.editingNoteId === note.id) {
      parts.push(editor.renderInlineEditorCard(note));
      return;
    }

    const authorColor = getAuthorColor(note.author?.color);
    const timeText = formatTimeHm(note.createdAt);
    const authorName = note.author?.name || '';
    const authorHref = note.author?.id ? `/nian/authors/${encodeURIComponent(note.author.id)}` : '/nian/authors';
    const tagName = (note.tags && note.tags[0]) || '';
    const editable = editor.canEditNote(note);
    const canReply = Boolean(state.user);
    const replyHref = canReply ? buildNoteReplyWriteHref(note, tagName) : '';
    const quoteLinksHtml = renderNoteQuoteLinksHtml(note);
    const tagPillHtml = tagName
      ? `<a class="entry-tag-link" href="/nian/${encodeURIComponent(tagName)}"># ${escapeHtml(tagName)}</a>`
      : '';
    const entryFooterHtml = renderEntryFooterHtml({
      note,
      user: state.user,
      canEdit: editable,
      canShare: canShareNote(note),
      replyHref,
      tagPillHtml,
      authorColor,
      authorName,
      authorHref,
      showAuthorName: true,
      timeText,
    });

    parts.push(`
      <article class="entry-block" id="note-${note.id}" data-note-id="${note.id}">
        <div class="entry-content">${editor.renderEntryContent(note)}</div>
        ${entryFooterHtml}
        ${quoteLinksHtml}
      </article>
    `);
  });

  const totalChars = notes.reduce(
    (sum, n) => sum + String(n.content || '').replace(/\s+/g, '').length,
    0
  );
  const starFilterStripHtml = starOnly
    ? `<div class="star-filter-strip">
         <span class="star-filter-strip-icon">${ICON_STAR_FILLED}</span>
         <span>仅看星标 · ${notes.length} / ${allNotes.length} 段</span>
         <button type="button" class="star-filter-clear-btn" data-clear-star-filter>查看全部</button>
       </div>`
    : '';
  const streamHtml = notes.length
    ? parts.join('')
    : `<div class="state-message">
         <div>这一天还没有星标片段。</div>
         <div class="collection-empty-action">
           <button type="button" class="collection-empty-btn" data-clear-star-filter>查看全部 ${allNotes.length} 段</button>
         </div>
       </div>`;

  const featuredNote = state.featuredNoteId
    ? allNotes.find((n) => Number(n.id) === Number(state.featuredNoteId))
    : null;
  let featuredHtml = '';
  if (featuredNote) {
    const fColor = getAuthorColor(featuredNote.author?.color);
    const fTagName = (featuredNote.tags && featuredNote.tags[0]) || '';
    const fEditable = editor.canEditNote(featuredNote);
    const fReplyHref = state.user ? buildNoteReplyWriteHref(featuredNote, fTagName) : '';
    const fTagPillHtml = fTagName
      ? `<a class="entry-tag-link" href="/nian/${encodeURIComponent(fTagName)}"># ${escapeHtml(fTagName)}</a>`
      : '';
    const fFooterHtml = renderEntryFooterHtml({
      note: featuredNote,
      user: state.user,
      canEdit: fEditable,
      canStar: fEditable,
      showEdit: false,
      canShare: canShareNote(featuredNote),
      replyHref: fReplyHref,
      tagPillHtml: fTagPillHtml,
      authorColor: fColor,
      authorName: featuredNote.author?.name || '',
      authorHref: featuredNote.author?.id
        ? `/nian/authors/${encodeURIComponent(featuredNote.author.id)}`
        : '/nian/authors',
      showAuthorName: true,
      timeText: formatTimeHm(featuredNote.createdAt),
    });
    featuredHtml = renderFeaturedNoteCardHtml({
      note: featuredNote,
      footerHtml: fFooterHtml,
      quoteLinksHtml: renderNoteQuoteLinksHtml(featuredNote),
      hasInList: notes.some((n) => Number(n.id) === Number(featuredNote.id)),
    });
  }

  appEl.innerHTML = `
    <header class="essay-header">
      <div class="essay-title-row">
        <h1 class="essay-title date-card-title">${escapeHtml(dots)} ${weekday ? `<span class="date-weekday-lg">${escapeHtml(weekday)}</span>` : ''}</h1>
      </div>
      <p class="essay-subtitle">${notes.length} 段思考 · ${formatCharCount(totalChars)}</p>
      ${starFilterStripHtml}
    </header>
    ${featuredHtml}
    <section class="essay-stream">
      ${streamHtml}
    </section>
    ${footerHtml}
  `;

  for (const btn of appEl.querySelectorAll('[data-clear-star-filter]')) {
    btn.addEventListener('click', () => {
      starFilter.reset();
      syncDatesUrlQuery();
      renderDateDetailMarkup();
      updateDateDetailShareMeta(dateKey, dots);
    });
  }

  bindFeaturedNoteCard(appEl, {
    onDismiss: () => {
      state.featuredNoteId = null;
      syncDatesUrlQuery();
      renderDateDetailMarkup();
      updateDateDetailShareMeta(dateKey, dots);
    },
  });
  share.syncButton();

  editor.hydrateActiveEditor();
  editor.bindEditButtons();
  bindEntryMarkActions(appEl, {
    getNotes: () => state.notes,
    showToast,
    onUpdated: ({ kind }) => {
      if (state.currentDate) {
        const asc = state.detailOrder === 'desc' ? [...state.notes].reverse() : [...state.notes];
        state.dayNotesCache.set(state.currentDate, asc);
      }
      if ((kind === 'star' && starFilter.isActive()) || state.featuredNoteId) {
        renderDateDetailMarkup();
      }
    },
  });
  bindDateLinks(appEl);
  bindQuoteLinkClicks(appEl);
  fold.apply();
  bindFooterPreviews();

  for (const btn of appEl.querySelectorAll('[data-copy-anchor]')) {
    btn.addEventListener('click', async () => {
      const id = Number(btn.dataset.copyAnchor || 0);
      if (!id || !state.currentDate) return;
      const note = state.notes.find((n) => Number(n.id) === id) || { id, tags: [] };
      await copyCanonicalNoteLink(note, {
        fallbackPath: `/nian/dates/${encodeURIComponent(state.currentDate)}`,
        showToast,
      });
    });
  }
}

function updateDateDetailShareMeta(dateKey, dots) {
  const featured = state.featuredNoteId
    ? state.notes.find((n) => Number(n.id) === Number(state.featuredNoteId))
    : null;
  const latest = state.notes.length
    ? state.detailOrder === 'desc'
      ? state.notes[0]
      : state.notes[state.notes.length - 1]
    : null;
  const focusNote = featured || latest;
  const snippet = focusNote ? toPlainCaption(focusNote.content, 58) : '';
  const q = buildPageQueryString({
    defaultOrder: 'asc',
    order: state.detailOrder,
    fulltext: state.fulltext,
    starred: starFilter.isActive(),
    noteId: state.featuredNoteId,
  });
  updateShareMeta({
    title: featured && snippet
      ? `「${toPlainCaption(featured.content, 26)}」· ${formatPageTitle(dots)}`
      : formatPageTitle(dots),
    description: featured && snippet
      ? `${featured.author?.name ? `${featured.author.name}：` : ''}${snippet}`
      : snippet
        ? `${state.notes.length} 段思考 · ${snippet}`
        : `${dots} 收录 ${state.notes.length} 段思考 · ${SITE_NAME}`,
    url: `${window.location.origin}/nian/dates/${encodeURIComponent(dateKey)}${q}`,
  });
}

async function renderDateDetail(dateKey, { forceRefresh = false, silent = false } = {}) {
  resetFooterPreviews();
  const reqSeq = ++datesRouteReqSeq;
  const qp = readPageQueryParams({ defaultOrder: 'asc' });
  ambientHeader.stop();
  if (state.currentDate !== dateKey || !silent) fold.reset();
  if (state.currentDate !== dateKey) state.footer = null;
  state.currentDate = dateKey;
  state.detailOrder = qp.order;
  state.fulltext = qp.fulltext;
  state.featuredNoteId = qp.noteId;
  editor.resetEditState();
  const dots = formatDateDots(dateKey);
  document.title = formatPageTitle(dots);
  shellEl?.classList.remove('is-grid-index');

  primaryNavLinkEl.classList.remove('icon-write-nav');
  primaryNavLinkEl.href = '/nian/dates';
  primaryNavLinkEl.innerHTML = ICON_BACK;
  primaryNavLinkEl.title = '返回日期列表';
  primaryNavLinkEl.setAttribute('aria-label', '返回日期列表');
  primaryNavLinkEl.onclick = (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (!editor.guardUnsavedEdit('nav:/nian/dates', '当前编辑尚未保存，再次点击放弃并返回日期列表')) {
      return;
    }
    navigateTo('/nian/dates');
  };
  syncOrderToggle();
  starFilter.reset();
  starFilter.setVisible(true);
  starFilter.setActive(qp.starred);
  share.syncButton();

  const bootstrap = !forceRefresh ? consumeBootstrapData('dates-detail') : null;
  if (bootstrap?.privateSite) {
    appEl.innerHTML = renderPrivateSiteDoorwayHtml();
    return;
  }
  if (bootstrap && bootstrap.date === dateKey) {
    state.footer = bootstrap.footer || null;
    if (typeof bootstrap.isolated === 'boolean') {
      state.lastDataIsolated = bootstrap.isolated;
    }
    const bOrder = bootstrap.order === 'desc' ? 'desc' : 'asc';
    const bNotes = Array.isArray(bootstrap.notes) ? bootstrap.notes : [];
    const ascNotes = bOrder === 'desc' ? [...bNotes].reverse() : [...bNotes];
    if (bootstrap.found) {
      state.dayNotesCache.set(dateKey, ascNotes);
    }
    state.notes = state.detailOrder === 'desc' ? [...ascNotes].reverse() : ascNotes;
    renderDateDetailMarkup();
    scrollToHashAnchor();
    updateDateDetailShareMeta(dateKey, dots);
    return;
  }

  const cachedAsc = state.user && !forceRefresh ? state.dayNotesCache.get(dateKey) : null;
  if (cachedAsc) {
    const ordered = state.detailOrder === 'desc' ? [...cachedAsc].reverse() : [...cachedAsc];
    const prevFp = JSON.stringify(
      ordered.map((n) => [n.id, n.updatedAt, n.content, n.tags, Boolean(n.isStarred), Boolean(n.isBookmarked)])
    );
    state.notes = ordered;
    renderDateDetailMarkup();
    scrollToHashAnchor();
    updateDateDetailShareMeta(dateKey, dots);

    apiFetch(`/nian/api/dates/${encodeURIComponent(dateKey)}?order=${encodeURIComponent(state.detailOrder)}&footer=1`)
      .then((data) => {
        if (reqSeq !== datesRouteReqSeq) return;
        const freshNotes = data?.notes || [];
        const freshAsc = state.detailOrder === 'desc' ? [...freshNotes].reverse() : [...freshNotes];
        state.dayNotesCache.set(dateKey, freshAsc);
        if (state.editingNoteId) return;
        const nextFp = JSON.stringify(
          freshNotes.map((n) => [n.id, n.updatedAt, n.content, n.tags, Boolean(n.isStarred), Boolean(n.isBookmarked)])
        );
        if (nextFp !== prevFp || JSON.stringify(state.footer) !== JSON.stringify(data.footer)) {
          state.footer = data.footer || null;
          state.notes = freshNotes;
          renderDateDetailMarkup();
          updateDateDetailShareMeta(dateKey, dots);
        }
      })
      .catch(() => {});
    return;
  }

  if (!silent) {
    const wd = getWeekdayFromDateKey(dateKey);
    appEl.innerHTML = renderDetailSkeletonHtml({
      title: wd ? `${dots} · ${wd}` : dots,
    });
  }

  try {
    const data = await apiFetch(
      `/nian/api/dates/${encodeURIComponent(dateKey)}?order=${encodeURIComponent(state.detailOrder)}&footer=1`
    );
    if (reqSeq !== datesRouteReqSeq) return;
    state.footer = data.footer || null;
    state.notes = data?.notes || [];
    const ascNotes = state.detailOrder === 'desc' ? [...state.notes].reverse() : [...state.notes];
    state.dayNotesCache.set(dateKey, ascNotes);
    renderDateDetailMarkup();
    scrollToHashAnchor();
    updateDateDetailShareMeta(dateKey, dots);

  } catch (err) {
    if (reqSeq !== datesRouteReqSeq) return;
    if (err?.status === 401 || err?.data?.privateSite) {
      clearAllReadingSwrCaches();
      state.notes = [];
      appEl.innerHTML = renderPrivateSiteDoorwayHtml();
      return;
    }
    if (err.status === 404) {
      state.footer = null;
      state.notes = [];
      renderDateDetailMarkup();
    } else if (!silent) {
      appEl.innerHTML = `<div class="state-message state-error">${escapeHtml(err.message || '加载失败')}</div>`;
    }
  }
}

orderToggleEl?.addEventListener('click', () => {
  if (state.currentDate) {
    if (!editor.guardUnsavedEdit('toggle-order', '当前编辑尚未保存，再次点击放弃并切换顺序')) {
      return;
    }
    if (state.editingNoteId) editor.resetEditState();
    state.detailOrder = state.detailOrder === 'asc' ? 'desc' : 'asc';
    syncOrderToggle();
    syncDatesUrlQuery();
    if (state.notes.length) {
      state.notes = [...state.notes].reverse();
      renderDateDetailMarkup();
      updateDateDetailShareMeta(state.currentDate, formatDateDots(state.currentDate));
    }
  } else {
    toggleIndexOrder();
  }
});

async function renderRoute(opts = {}) {
  const dateKey = getDateFromLocation();
  if (dateKey) {
    await renderDateDetail(dateKey, opts);
  } else {
    await renderDatesIndex(opts);
  }
}

window.addEventListener('popstate', () => renderRoute());
window.addEventListener('hashchange', scrollToHashAnchor);
window.addEventListener('pageshow', (e) => {
  if (e.persisted) renderRoute({ forceRefresh: true, silent: true });
});

async function init() {
  initWeChatRuntime({ lockFontSize: true });
  shell.syncPrefsUI();
  registerAppServiceWorker();
  const { needsBackgroundAuth } = hydrateViewerFromBootstrap(state, shell, {
    setCachedUser,
    getCachedUser,
    getStoredToken,
  });
  if (needsBackgroundAuth) {
    await Promise.all([checkAuth(), renderRoute()]);
  } else {
    await renderRoute();
  }
}

init();

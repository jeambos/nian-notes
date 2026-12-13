import { getAuthorColor } from './colors.js';
import {
  apiFetch,
  escapeHtml,
  formatShortDate,
  formatTimestamp,
  getCachedUser,
  getStoredPrefs,
  getStoredToken,
  renderCustomEmojis,
  setCachedUser,
  setStoredToken,
} from './markdown.js';
import {
  aggregateNotesToDailyActivity,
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
  getBeijingDateKey,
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
  order: 'desc', // 'desc' (newest first) | 'asc'
  fulltext: false,
  featuredNoteId: null,
  heatmapMetric: 'count', // 'count' (default) | 'chars'
  currentAuthorKey: null,
  currentAuthor: null,
  authorTags: [],
  filterTag: '',
  allAuthors: [],
  allTags: [],
  notes: [],
  editingNoteId: null,
  editDraftContent: '',
  editTag: '',
  editTagTrayOpen: false,
  confirmDeleteId: null,
};

const authorDetailCache = new Map(); // lowercase authorKey/id -> { author, tags, notesDesc }
let authorsRouteReqSeq = 0;
let tagsLoadPromise = null;

function ensureAllTagsLoaded() {
  if (state.allTags.length) return Promise.resolve(state.allTags);
  if (tagsLoadPromise) return tagsLoadPromise;
  tagsLoadPromise = apiFetch('/nian/api/tags')
    .then((data) => {
      state.allTags = data?.tags || [];
      if (state.editingNoteId && state.editTagTrayOpen && state.currentAuthorKey) {
        renderAuthorDetailMarkup();
      }
      return state.allTags;
    })
    .catch(() => [])
    .finally(() => {
      tagsLoadPromise = null;
    });
  return tagsLoadPromise;
}

function storeAuthorDetailCache(requestedKey, author, tags, notes, order = 'desc') {
  const notesDesc = order === 'asc' ? [...(notes || [])].reverse() : [...(notes || [])];
  const entry = { author, tags: tags || [], notesDesc };
  const keys = new Set();
  if (requestedKey) keys.add(String(requestedKey).toLowerCase());
  if (author?.id) keys.add(String(author.id).toLowerCase());
  if (author?.name) keys.add(String(author.name).toLowerCase());
  for (const k of keys) {
    authorDetailCache.set(k, entry);
  }
}

const showToast = createToastController(toastEl);

const starFilter = createStarFilterController({
  buttonEl: starFilterToggleEl,
  onChange: () => {
    if (!state.currentAuthorKey) return;
    if (state.editingNoteId) editor.resetEditState();
    syncAuthorsUrlQuery();
    renderAuthorDetailMarkup();
    updateAuthorDetailShareMeta(state.currentAuthorKey);
  },
});

const share = createShareController({
  buttonEl: shareTriggerEl,
  appEl,
  showToast,
  getNotes: () => state.notes,
  getPageShareDescriptor: () => {
    if (state.currentAuthorKey) {
      if (!state.currentAuthor || !state.notes.length) return { disabled: true };
      const totalChars = state.notes.reduce(
        (sum, n) => sum + String(n.content || '').replace(/\s+/g, '').length,
        0
      );
      return {
        title: formatPageTitle(`${state.currentAuthor.name} · 作者`),
        subtitle: `${state.notes.length} 段思考 · ${formatCharCount(totalChars)}`,
        path: `/nian/authors/${encodeURIComponent(state.currentAuthor.id || state.currentAuthorKey)}`,
        defaultOrder: 'desc',
        order: state.order,
        supportsOrder: true,
        supportsFulltext: true,
        fulltext: state.fulltext,
        supportsStarred: true,
        starred: starFilter.isActive(),
        supportsTag: Boolean(state.filterTag),
        tag: state.filterTag,
      };
    }
    return {
      title: formatPageTitle('作者'),
      subtitle: state.allAuthors.length
        ? `共 ${state.allAuthors.length} 位作者`
        : '按作者浏览每一位书写者的思考足迹',
      path: '/nian/authors',
    };
  },
});

function syncAuthorsUrlQuery() {
  if (!state.currentAuthorKey) return;
  syncPageUrlQuery({
    defaultOrder: 'desc',
    order: state.order,
    fulltext: state.fulltext,
    starred: starFilter.isActive(),
    tag: state.filterTag,
    noteId: state.featuredNoteId,
  });
}

const editor = createInlineEditController({
  appEl,
  state,
  showToast,
  renderDetail: () => renderAuthorDetailMarkup(),
  onAfterMutate: async () => {
    authorDetailCache.clear();
    await fetchAllAuthors().catch(() => {});
    if (!state.editingNoteId && state.currentAuthorKey) {
      await renderAuthorDetail(state.currentAuthorKey, { silentLoading: true, forceRefresh: true });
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

function getAuthorFromLocation() {
  const path = window.location.pathname.replace(/\/+$/, '');
  if (path === '/nian/authors' || path === '/nian/authors/index.html') return null;
  if (path.startsWith('/nian/authors/')) {
    const raw = path.slice('/nian/authors/'.length);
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
  if (!state.currentAuthorKey) {
    orderToggleEl.classList.add('hidden');
    return;
  }
  orderToggleEl.classList.remove('hidden');
  orderToggleEl.innerHTML = state.order === 'asc' ? ICON_SORT_ASC : ICON_SORT_DESC;
  const label =
    state.order === 'asc' ? '当前：从旧到新（点击切换）' : '当前：从新到旧（点击切换）';
  orderToggleEl.title = label;
  orderToggleEl.setAttribute('aria-label', label);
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
    authorDetailCache.clear();
    renderRoute({ forceRefresh: true, silent: true, silentLoading: true });
    return;
  }
  if (!state.currentAuthorKey && state.allAuthors.length) {
    renderAuthorsIndexMarkup();
  } else if (authChanged && state.currentAuthorKey && state.notes.length && !state.editingNoteId) {
    renderAuthorDetailMarkup();
  }
}

async function fetchAllAuthors() {
  const data = await apiFetch('/nian/api/authors');
  state.allAuthors = data?.authors || [];
  if (typeof data?.isolated === 'boolean') {
    state.lastDataIsolated = data.isolated;
  }
  writeSessionSwrCache('nian-authors', buildViewerCacheScope(state), state.allAuthors);
  return state.allAuthors;
}

function bindAuthorLinks(container) {
  for (const link of container.querySelectorAll('[data-author-link]')) {
    link.addEventListener('click', (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      const href = link.getAttribute('href');
      if (!editor.guardUnsavedEdit(`nav:${href}`, '当前编辑尚未保存，再次点击放弃并切换作者')) {
        return;
      }
      navigateTo(href);
      if (!href || !href.includes('#')) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });
  }
}

function formatDateSpan(firstAt, latestAt) {
  const firstKey = firstAt ? getBeijingDateKey(firstAt) : '';
  const latestKey = latestAt ? getBeijingDateKey(latestAt) : '';
  if (!firstKey && !latestKey) return '';
  if (firstKey && latestKey && firstKey === latestKey) {
    return `落笔于 ${formatDateDots(latestKey)}`;
  }
  const parts = [];
  if (firstKey) parts.push(`始于 ${formatDateDots(firstKey)}`);
  if (latestAt) parts.push(`最近 ${formatShortDate(latestAt)}`);
  return parts.join(' · ');
}

function renderAuthorBookplatesMarkup(authors) {
  return `
    <div class="author-bookplate-list">
      ${authors
        .map((a) => {
          const href = `/nian/authors/${encodeURIComponent(a.id)}`;
          const c = getAuthorColor(a.color);
          const spanText = formatDateSpan(a.firstAt, a.latestAt);
          const topTags = Array.isArray(a.topTags) ? a.topTags.slice(0, 5) : [];
          const recentNotes = Array.isArray(a.recentNotes) && a.recentNotes.length
            ? a.recentNotes.slice(0, 10)
            : (Array.isArray(a.previews) ? a.previews.slice(0, 10) : []).map((snippet) => ({
                id: 0,
                snippet,
                createdAt: 0,
                tag: '',
              }));

          const topTagsHtml = topTags.length
            ? `
              <div class="bookplate-tags">
                <span class="bookplate-tags-label">常写</span>
                ${topTags
                  .map(
                    (t) =>
                      `<span class="bookplate-tag"># ${escapeHtml(t.name)}<em>${t.count}</em></span>`
                  )
                  .join('')}
              </div>
            `
            : '';

          const recentListHtml = recentNotes.length
            ? `
              <div class="bookplate-recent">
                <div class="bookplate-recent-head">
                  <span class="bookplate-recent-label">最新 ${recentNotes.length} 条</span>
                </div>
                <div class="bookplate-recent-list">
                  ${recentNotes
                    .map((note) => {
                      const noteHref = note.id ? `${href}#note-${note.id}` : href;
                      const timeStr = note.createdAt ? formatTimestamp(note.createdAt) : '';
                      const tagStr = note.tag || '';
                      return `
                        <a class="bookplate-note-item" href="${noteHref}" data-author-link="${escapeHtml(a.id)}">
                          <p class="bookplate-note-excerpt">${renderCustomEmojis(escapeHtml(note.snippet || ''))}</p>
                          ${
                            tagStr || timeStr
                              ? `<div class="bookplate-note-meta">
                                   ${tagStr ? `<span class="bookplate-note-tag"># ${escapeHtml(tagStr)}</span>` : '<span></span>'}
                                   ${timeStr ? `<span class="bookplate-note-time">${escapeHtml(timeStr)}</span>` : ''}
                                 </div>`
                              : ''
                          }
                        </a>
                      `;
                    })
                    .join('')}
                </div>
                <div class="bookplate-recent-foot">
                  <a class="bookplate-all-link" href="${href}" data-author-link="${escapeHtml(a.id)}">
                    <span>查看全部 ${Number(a.count || 0).toLocaleString('en-US')} 条随记</span>
                    <span class="bookplate-all-arrow" aria-hidden="true">→</span>
                  </a>
                </div>
              </div>
            `
            : '';

          return `
            <article
              class="author-bookplate"
              style="--ac-dot: ${c.dot}; --ac-text: ${c.text}; --ac-text-dark: ${c.darkText};"
            >
              <a class="bookplate-head" href="${href}" data-author-link="${escapeHtml(a.id)}">
                <div class="bookplate-identity">
                  <span class="bookplate-seal" aria-hidden="true"></span>
                  <div class="bookplate-title-group">
                    <h2 class="bookplate-name">${escapeHtml(a.name)}</h2>
                    ${spanText ? `<p class="bookplate-span">${escapeHtml(spanText)}</p>` : ''}
                  </div>
                </div>
                <span class="bookplate-enter" aria-hidden="true">翻阅随记 →</span>
              </a>

              <dl class="bookplate-metrics">
                <div class="bookplate-metric">
                  <dt>思考</dt>
                  <dd>${Number(a.count || 0).toLocaleString('en-US')}<span>段</span></dd>
                </div>
                <div class="bookplate-metric">
                  <dt>字数</dt>
                  <dd>${Number(a.charCount || 0).toLocaleString('en-US')}<span>字</span></dd>
                </div>
                <div class="bookplate-metric">
                  <dt>主题</dt>
                  <dd>${Number(a.tagCount || 0).toLocaleString('en-US')}<span>个</span></dd>
                </div>
                ${
                  a.activeDays
                    ? `<div class="bookplate-metric">
                         <dt>天数</dt>
                         <dd>${Number(a.activeDays).toLocaleString('en-US')}<span>天</span></dd>
                       </div>`
                    : ''
                }
              </dl>

              ${topTagsHtml}
              ${
                Array.isArray(a.dailyActivity) && a.dailyActivity.length
                  ? renderActivityHeatmapHtml({
                      id: `author-card-${a.id}`,
                      activity: a.dailyActivity,
                      metric: state.heatmapMetric,
                      weeks: 26,
                      compact: true,
                    })
                  : ''
              }
              ${recentListHtml}
            </article>
          `;
        })
        .join('')}
    </div>
  `;
}

function renderAuthorsIndexMarkup() {
  const authors = state.allAuthors;
  // Bespoke bookplate editorial column (distinct from /nian's wide card grid)
  shellEl?.classList.remove('is-grid-index');
  const tabsHtml = renderBrowseTabsHtml('authors', { loggedIn: Boolean(state.user) });
  const siteFooterHtml = renderIndexFooterHtml();

  if (!authors.length) {
    appEl.innerHTML = `
      <section class="index-header">
        <h1 class="index-title" aria-label="${escapeHtml(SITE_NAME)}">${SITE_LOGO_HTML}</h1>
      </section>
      ${tabsHtml}
      <div class="state-message">还没有作者留下公开思考。</div>
      ${siteFooterHtml}
    `;
    ambientHeader.start(appEl);
    return;
  }

  const totalNotes = authors.reduce((s, a) => s + Number(a.count || 0), 0);
  const totalChars = authors.reduce((s, a) => s + Number(a.charCount || 0), 0);

  appEl.innerHTML = `
    <section class="index-header">
      <h1 class="index-title" aria-label="${escapeHtml(SITE_NAME)}">${SITE_LOGO_HTML}</h1>
    </section>
    ${tabsHtml}
    <div class="archive-summary-bar">
      <span class="archive-summary-text">共 ${authors.length} 位执笔人 · ${totalNotes} 段思考 · ${formatCharCount(totalChars)}</span>
    </div>
    ${renderAuthorBookplatesMarkup(authors)}
    ${siteFooterHtml}
  `;

  bindAuthorLinks(appEl);
  bindActivityHeatmaps(appEl, {
    onMetricChange: (nextMetric) => {
      if (state.heatmapMetric === nextMetric) return;
      state.heatmapMetric = nextMetric;
      renderAuthorsIndexMarkup();
    },
  });
  ambientHeader.start(appEl);
  share.syncButton();
}

function updateAuthorsIndexShareMeta() {
  const names = state.allAuthors.slice(0, 4).map((a) => a.name).filter(Boolean);
  updateShareMeta({
    title: formatPageTitle('作者'),
    description: state.allAuthors.length
      ? `共 ${state.allAuthors.length} 位作者${names.length ? ` · ${names.join('、')}` : ''} · ${SITE_NAME}`
      : `按作者浏览每一位书写者的思考足迹 · ${SITE_NAME}`,
    url: `${window.location.origin}/nian/authors`,
  });
}

async function renderAuthorsIndex({ forceRefresh = false, silent = false } = {}) {
  const reqSeq = ++authorsRouteReqSeq;
  state.currentAuthorKey = null;
  state.currentAuthor = null;
  state.filterTag = '';
  state.fulltext = false;
  state.featuredNoteId = null;
  fold.reset();
  editor.resetEditState();
  document.title = formatPageTitle('作者');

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

  const bootstrap = !forceRefresh ? consumeBootstrapData('authors-index') : null;
  if (bootstrap?.privateSite) {
    shareTriggerEl?.classList.add('hidden');
    appEl.innerHTML = renderPrivateSiteDoorwayHtml();
    return;
  }
  if (bootstrap && Array.isArray(bootstrap.authors)) {
    state.allAuthors = bootstrap.authors;
    if (typeof bootstrap.isolated === 'boolean') {
      state.lastDataIsolated = bootstrap.isolated;
    }
    writeSessionSwrCache('nian-authors', buildViewerCacheScope(state), state.allAuthors);
    renderAuthorsIndexMarkup();
    updateAuthorsIndexShareMeta();
    return;
  }

  if (!forceRefresh && state.allAuthors.length === 0) {
    const swrAuthors = readSessionSwrCache('nian-authors', buildViewerCacheScope(state));
    if (Array.isArray(swrAuthors) && swrAuthors.length > 0) {
      state.allAuthors = swrAuthors;
    }
  }
  if (state.user && !forceRefresh && state.allAuthors.length > 0) {
    const prevFp = JSON.stringify(state.allAuthors.map((a) => [a.id, a.name, a.count, a.charCount, a.latestAt]));
    renderAuthorsIndexMarkup();
    updateAuthorsIndexShareMeta();

    fetchAllAuthors()
      .then((fresh) => {
        if (reqSeq !== authorsRouteReqSeq || state.currentAuthorKey) return;
        const nextFp = JSON.stringify(fresh.map((a) => [a.id, a.name, a.count, a.charCount, a.latestAt]));
        if (nextFp !== prevFp) {
          renderAuthorsIndexMarkup();
          updateAuthorsIndexShareMeta();
        }
      })
      .catch((err) => {
        if (reqSeq !== authorsRouteReqSeq || state.currentAuthorKey) return;
        if (err?.status === 401 || err?.data?.privateSite) {
          clearAllReadingSwrCaches();
          state.allAuthors = [];
          appEl.innerHTML = renderPrivateSiteDoorwayHtml();
        }
      });
    return;
  }

  if (!silent || state.allAuthors.length === 0) {
    appEl.innerHTML = renderIndexSkeletonHtml('authors', { loggedIn: Boolean(state.user) });
  }

  try {
    await fetchAllAuthors();
    if (reqSeq !== authorsRouteReqSeq || state.currentAuthorKey) return;
    renderAuthorsIndexMarkup();
    updateAuthorsIndexShareMeta();
  } catch (err) {
    if (reqSeq !== authorsRouteReqSeq || state.currentAuthorKey) return;
    if (err?.status === 401 || err?.data?.privateSite) {
      appEl.innerHTML = renderPrivateSiteDoorwayHtml();
      return;
    }
    if (!silent || state.allAuthors.length === 0) {
      appEl.innerHTML = `<div class="state-message state-error">${escapeHtml(err.message || '加载失败')}</div>`;
    }
  }
}

function renderAuthorFooterHtml() {
  if (!state.allAuthors.length) return '';
  const currentId = state.currentAuthor?.id || '';

  const pillsHtml = state.allAuthors
    .map((a) => {
      const c = getAuthorColor(a.color);
      const isCurrent = currentId && a.id === currentId;
      return `
        <a
          class="author-switch-pill ${isCurrent ? 'is-current' : ''}"
          href="/nian/authors/${encodeURIComponent(a.id)}"
          data-author-link="${escapeHtml(a.id)}"
          style="--ac-dot: ${c.dot}; --ac-text: ${c.text}; --ac-text-dark: ${c.darkText};"
        >
          <span class="author-switch-seal" aria-hidden="true"></span>
          <span class="author-switch-name">${escapeHtml(a.name)}</span>
          <span class="author-switch-meta">${a.count} 段 · ${formatCharCount(a.charCount)}</span>
        </a>
      `;
    })
    .join('');

  return `
    <section class="essay-tag-footer author-detail-footer" aria-label="全部执笔人">
      <div class="date-strip-head">
        <h2 class="essay-tag-footer-title">全部执笔人</h2>
        <a class="date-strip-all" href="/nian/authors" data-author-link="">返回名录 →</a>
      </div>
      <div class="author-switch-list">${pillsHtml}</div>
    </section>
  `;
}

function renderAuthorDetailMarkup() {
  const author = state.currentAuthor;
  const footerHtml = renderAuthorFooterHtml();

  if (!author) {
    appEl.innerHTML = `
      <header class="essay-header">
        <h1 class="essay-title">未找到该作者</h1>
      </header>
      <div class="state-message">这位作者还没有公开记录。</div>
      ${footerHtml}
    `;
    bindAuthorLinks(appEl);
    return;
  }

  const c = getAuthorColor(author.color);
  const starOnly = starFilter.isActive();
  const tagFilteredNotes = state.filterTag
    ? state.notes.filter((n) => (n.tags || []).includes(state.filterTag))
    : state.notes;
  const visibleNotes = starOnly
    ? tagFilteredNotes.filter((n) => n.isStarred)
    : tagFilteredNotes;

  const filterBarHtml =
    state.authorTags.length > 1
      ? `
        <div class="author-tag-filters" role="group" aria-label="按主题筛选">
          <button
            type="button"
            class="author-filter-chip ${!state.filterTag ? 'is-active' : ''}"
            data-filter-tag=""
          >全部 <span class="chip-count">${state.notes.length}</span></button>
          ${state.authorTags
            .map(
              (t) => `
                <button
                  type="button"
                  class="author-filter-chip ${state.filterTag === t.name ? 'is-active' : ''}"
                  data-filter-tag="${escapeHtml(t.name)}"
                >${escapeHtml(t.name)} <span class="chip-count">${t.count}</span></button>
              `
            )
            .join('')}
        </div>
      `
      : '';

  const parts = [];
  let prevDateKey = '';
  visibleNotes.forEach((note, index) => {
    const curDateKey = getBeijingDateKey(note.createdAt);
    if (index > 0) {
      if (curDateKey && prevDateKey && curDateKey !== prevDateKey) {
        parts.push(
          `<div class="entry-divider entry-divider--year"><a class="entry-divider-date-link" href="/nian/dates/${encodeURIComponent(curDateKey)}">${escapeHtml(formatDateDots(curDateKey))}</a></div>`
        );
      } else {
        parts.push(
          '<div class="entry-divider" aria-hidden="true"><span class="entry-divider-mark"></span></div>'
        );
      }
    }
    prevDateKey = curDateKey;

    if (state.editingNoteId === note.id) {
      parts.push(editor.renderInlineEditorCard(note));
      return;
    }

    const timeText = formatTimestamp(note.createdAt);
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
      authorColor: c,
      showAuthorName: false,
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

  const totalChars = visibleNotes.reduce(
    (sum, n) => sum + String(n.content || '').replace(/\s+/g, '').length,
    0
  );
  const authorActivity = aggregateNotesToDailyActivity(visibleNotes);
  const heatmapHtml = visibleNotes.length
    ? renderActivityHeatmapHtml({
        id: `author-${author.id}`,
        activity: authorActivity,
        metric: state.heatmapMetric,
        weeks: 26,
      })
    : '';
  const starFilterStripHtml = starOnly
    ? `<div class="star-filter-strip">
         <span class="star-filter-strip-icon">${ICON_STAR_FILLED}</span>
         <span>仅看星标 · ${visibleNotes.length} / ${tagFilteredNotes.length} 段</span>
         <button type="button" class="star-filter-clear-btn" data-clear-star-filter>查看全部</button>
       </div>`
    : '';
  const emptyStreamHtml = starOnly
    ? `<div class="state-message">
         <div>当前条件下还没有星标片段。</div>
         <div class="collection-empty-action">
           <button type="button" class="collection-empty-btn" data-clear-star-filter>查看全部 ${tagFilteredNotes.length} 段</button>
         </div>
       </div>`
    : '<div class="state-message">暂无符合条件的思考。</div>';

  const featuredNote = state.featuredNoteId
    ? state.notes.find((n) => Number(n.id) === Number(state.featuredNoteId))
    : null;
  let featuredHtml = '';
  if (featuredNote) {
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
      authorColor: c,
      showAuthorName: false,
      timeText: formatTimestamp(featuredNote.createdAt),
    });
    featuredHtml = renderFeaturedNoteCardHtml({
      note: featuredNote,
      footerHtml: fFooterHtml,
      quoteLinksHtml: renderNoteQuoteLinksHtml(featuredNote),
      hasInList: visibleNotes.some((n) => Number(n.id) === Number(featuredNote.id)),
    });
  }

  appEl.innerHTML = `
    <header class="essay-header">
      <div class="essay-title-row">
        <h1 class="essay-title author-detail-title" style="--ac-dot: ${c.dot}; --ac-text: ${c.text}; --ac-text-dark: ${c.darkText};">
          <span class="author-detail-dot" aria-hidden="true"></span>
          <span>${escapeHtml(author.name)}</span>
        </h1>
      </div>
      <p class="essay-subtitle">${visibleNotes.length} 段思考 · ${state.filterTag ? `主题「${escapeHtml(state.filterTag)}」` : `${state.authorTags.length} 个主题`} · ${formatCharCount(totalChars)}</p>
      ${starFilterStripHtml}
      ${filterBarHtml}
      ${heatmapHtml}
    </header>
    ${featuredHtml}
    <section class="essay-stream">
      ${visibleNotes.length ? parts.join('') : emptyStreamHtml}
    </section>
    ${footerHtml}
  `;

  for (const btn of appEl.querySelectorAll('[data-clear-star-filter]')) {
    btn.addEventListener('click', () => {
      starFilter.reset();
      syncAuthorsUrlQuery();
      renderAuthorDetailMarkup();
      updateAuthorDetailShareMeta(state.currentAuthorKey);
    });
  }

  bindFeaturedNoteCard(appEl, {
    onDismiss: () => {
      state.featuredNoteId = null;
      syncAuthorsUrlQuery();
      renderAuthorDetailMarkup();
      updateAuthorDetailShareMeta(state.currentAuthorKey);
    },
  });
  share.syncButton();

  editor.hydrateActiveEditor();
  editor.bindEditButtons();
  bindEntryMarkActions(appEl, {
    getNotes: () => state.notes,
    showToast,
    onUpdated: ({ kind }) => {
      if (state.currentAuthorKey && state.currentAuthor) {
        storeAuthorDetailCache(
          state.currentAuthorKey,
          state.currentAuthor,
          state.authorTags,
          state.notes,
          state.order
        );
      }
      if ((kind === 'star' && starFilter.isActive()) || state.featuredNoteId) {
        renderAuthorDetailMarkup();
      }
    },
  });
  bindAuthorLinks(appEl);
  bindQuoteLinkClicks(appEl);
  bindActivityHeatmaps(appEl, {
    onMetricChange: (nextMetric) => {
      if (state.heatmapMetric === nextMetric) return;
      state.heatmapMetric = nextMetric;
      renderAuthorDetailMarkup();
    },
    onSelectDate: (dateKey) => {
      const targetNote = visibleNotes.find((n) => getBeijingDateKey(n.createdAt) === dateKey);
      if (!targetNote) return;
      const el = document.getElementById(`note-${targetNote.id}`);
      if (!el) return;
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.remove('is-anchor-highlight');
      void el.offsetWidth;
      el.classList.add('is-anchor-highlight');
      setTimeout(() => el.classList.remove('is-anchor-highlight'), 2200);
    },
  });
  fold.apply();

  for (const btn of appEl.querySelectorAll('[data-filter-tag]')) {
    btn.addEventListener('click', () => {
      if (!editor.guardUnsavedEdit('filter-tag', '当前编辑尚未保存，再次点击放弃并切换筛选')) {
        return;
      }
      if (state.editingNoteId) editor.resetEditState();
      state.filterTag = btn.dataset.filterTag || '';
      syncAuthorsUrlQuery();
      renderAuthorDetailMarkup();
      updateAuthorDetailShareMeta(state.currentAuthorKey);
    });
  }

  for (const btn of appEl.querySelectorAll('[data-copy-anchor]')) {
    btn.addEventListener('click', async () => {
      const id = Number(btn.dataset.copyAnchor || 0);
      if (!id || !state.currentAuthor) return;
      const note = state.notes.find((n) => Number(n.id) === id) || { id, tags: [] };
      await copyCanonicalNoteLink(note, {
        fallbackPath: `/nian/authors/${encodeURIComponent(state.currentAuthor.id)}`,
        showToast,
      });
    });
  }
}

function updateAuthorDetailShareMeta(authorKey) {
  const name = state.currentAuthor?.name || authorKey;
  const featured = state.featuredNoteId
    ? state.notes.find((n) => Number(n.id) === Number(state.featuredNoteId))
    : null;
  const latest = state.notes.length
    ? state.order === 'desc'
      ? state.notes[0]
      : state.notes[state.notes.length - 1]
    : null;
  const focusNote = featured || latest;
  const snippet = focusNote ? toPlainCaption(focusNote.content, 58) : '';
  const q = buildPageQueryString({
    defaultOrder: 'desc',
    order: state.order,
    fulltext: state.fulltext,
    starred: starFilter.isActive(),
    tag: state.filterTag,
    noteId: state.featuredNoteId,
  });
  updateShareMeta({
    title: featured && snippet
      ? `「${toPlainCaption(featured.content, 26)}」· ${formatPageTitle(`${name} · 作者`)}`
      : formatPageTitle(`${name} · 作者`),
    description: featured && snippet
      ? `${name}：${snippet}`
      : snippet
        ? `${name} 的 ${state.notes.length} 段思考 · ${snippet}`
        : `收录 ${name} 的 ${state.notes.length} 段思考 · ${SITE_NAME}`,
    url: `${window.location.origin}/nian/authors/${encodeURIComponent(state.currentAuthor?.id || authorKey)}${q}`,
  });
}

async function renderAuthorDetail(authorKey, { silentLoading = false, forceRefresh = false } = {}) {
  const reqSeq = ++authorsRouteReqSeq;
  const qp = readPageQueryParams({ defaultOrder: 'desc' });
  ambientHeader.stop();
  state.currentAuthorKey = authorKey;
  if (!silentLoading) {
    state.order = qp.order;
    state.fulltext = qp.fulltext;
    state.filterTag = qp.tag;
    state.featuredNoteId = qp.noteId;
    fold.reset();
    editor.resetEditState();
  }
  shellEl?.classList.remove('is-grid-index');

  primaryNavLinkEl.classList.remove('icon-write-nav');
  primaryNavLinkEl.href = '/nian/authors';
  primaryNavLinkEl.innerHTML = ICON_BACK;
  primaryNavLinkEl.title = '返回作者列表';
  primaryNavLinkEl.setAttribute('aria-label', '返回作者列表');
  primaryNavLinkEl.onclick = (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (!editor.guardUnsavedEdit('nav:/nian/authors', '当前编辑尚未保存，再次点击放弃并返回作者列表')) {
      return;
    }
    navigateTo('/nian/authors');
  };
  syncOrderToggle();
  if (!silentLoading) starFilter.reset();
  starFilter.setVisible(true);
  if (!silentLoading) starFilter.setActive(qp.starred);
  share.syncButton();

  const lowerKey = String(authorKey || '').toLowerCase();

  const bootstrap = !forceRefresh ? consumeBootstrapData('authors-detail') : null;
  if (!state.user && !bootstrap) state.allAuthors = [];
  if (bootstrap?.privateSite) {
    appEl.innerHTML = renderPrivateSiteDoorwayHtml();
    return;
  }
  if (
    bootstrap &&
    (String(bootstrap.authorKey || '').toLowerCase() === lowerKey ||
      String(bootstrap.author?.id || '').toLowerCase() === lowerKey ||
      String(bootstrap.author?.name || '').toLowerCase() === lowerKey)
  ) {
    if (Array.isArray(bootstrap.allAuthors) && bootstrap.allAuthors.length) {
      state.allAuthors = bootstrap.allAuthors;
    }
    if (typeof bootstrap.isolated === 'boolean') {
      state.lastDataIsolated = bootstrap.isolated;
    }
    state.currentAuthor = bootstrap.author || null;
    state.authorTags = bootstrap.tags || [];
    const bOrder = bootstrap.order === 'asc' ? 'asc' : 'desc';
    const bNotes = Array.isArray(bootstrap.notes) ? bootstrap.notes : [];
    if (bootstrap.found && state.currentAuthor) {
      storeAuthorDetailCache(authorKey, state.currentAuthor, state.authorTags, bNotes, bOrder);
    }
    state.notes = bOrder === state.order ? [...bNotes] : [...bNotes].reverse();
    document.title = formatPageTitle(`${state.currentAuthor?.name || authorKey} · 作者`);
    renderAuthorDetailMarkup();
    scrollToHashAnchor();
    updateAuthorDetailShareMeta(authorKey);
    return;
  }

  const cached = state.user && !forceRefresh ? authorDetailCache.get(lowerKey) : null;
  if (cached) {
    const ordered = state.order === 'asc' ? [...cached.notesDesc].reverse() : [...cached.notesDesc];
    const prevFp = JSON.stringify(ordered.map((n) => [n.id, n.updatedAt, n.content, n.tags]));
    state.currentAuthor = cached.author;
    state.authorTags = cached.tags;
    state.notes = ordered;
    document.title = formatPageTitle(`${state.currentAuthor?.name || authorKey} · 作者`);
    renderAuthorDetailMarkup();
    scrollToHashAnchor();
    updateAuthorDetailShareMeta(authorKey);

    Promise.all([
      apiFetch(`/nian/api/authors/${encodeURIComponent(authorKey)}?order=${encodeURIComponent(state.order)}`),
      state.allAuthors.length ? Promise.resolve(state.allAuthors) : fetchAllAuthors().catch(() => []),
    ])
      .then(([data]) => {
        if (reqSeq !== authorsRouteReqSeq) return;
        const freshNotes = data?.notes || [];
        storeAuthorDetailCache(authorKey, data?.author, data?.tags, freshNotes, state.order);
        if (state.editingNoteId) return;
        const nextFp = JSON.stringify(freshNotes.map((n) => [n.id, n.updatedAt, n.content, n.tags]));
        if (nextFp !== prevFp || data?.author?.name !== state.currentAuthor?.name) {
          state.currentAuthor = data?.author || null;
          state.authorTags = data?.tags || [];
          state.notes = freshNotes;
          if (state.filterTag && !state.authorTags.some((t) => t.name === state.filterTag)) {
            state.filterTag = '';
          }
          document.title = formatPageTitle(`${state.currentAuthor?.name || authorKey} · 作者`);
          renderAuthorDetailMarkup();
          updateAuthorDetailShareMeta(authorKey);
        }
      })
      .catch(() => {});
    return;
  }

  if (!silentLoading) {
    const knownAuthor = state.allAuthors.find(
      (a) =>
        String(a.id || '').toLowerCase() === lowerKey ||
        String(a.name || '').toLowerCase() === lowerKey
    );
    appEl.innerHTML = renderDetailSkeletonHtml({
      title: knownAuthor?.name || '',
    });
  }

  const needsDirFetch = forceRefresh || !state.allAuthors.length;
  const dirPromise = needsDirFetch ? fetchAllAuthors().catch(() => []) : null;

  try {
    const data = await apiFetch(
      `/nian/api/authors/${encodeURIComponent(authorKey)}?order=${encodeURIComponent(state.order)}`
    );
    if (reqSeq !== authorsRouteReqSeq) return;
    state.currentAuthor = data?.author || null;
    state.authorTags = data?.tags || [];
    state.notes = data?.notes || [];
    if (state.currentAuthor) {
      storeAuthorDetailCache(authorKey, state.currentAuthor, state.authorTags, state.notes, state.order);
    }
    if (state.filterTag && !state.authorTags.some((t) => t.name === state.filterTag)) {
      state.filterTag = '';
    }
    const name = state.currentAuthor?.name || authorKey;
    document.title = formatPageTitle(`${name} · 作者`);
    renderAuthorDetailMarkup();
    scrollToHashAnchor();
    updateAuthorDetailShareMeta(authorKey);

    if (dirPromise) {
      dirPromise.then(() => {
        if (
          reqSeq === authorsRouteReqSeq &&
          state.currentAuthorKey === authorKey &&
          !state.editingNoteId
        ) {
          renderAuthorDetailMarkup();
        }
      });
    }
  } catch (err) {
    if (reqSeq !== authorsRouteReqSeq) return;
    if (err?.status === 401 || err?.data?.privateSite) {
      clearAllReadingSwrCaches();
      state.notes = [];
      appEl.innerHTML = renderPrivateSiteDoorwayHtml();
      return;
    }
    if (err.status === 404) {
      if (dirPromise) await dirPromise;
      if (reqSeq !== authorsRouteReqSeq) return;
      state.currentAuthor = null;
      state.authorTags = [];
      state.notes = [];
      renderAuthorDetailMarkup();
    } else if (!silentLoading) {
      appEl.innerHTML = `<div class="state-message state-error">${escapeHtml(err.message || '加载失败')}</div>`;
    }
  }
}

orderToggleEl?.addEventListener('click', () => {
  if (!state.currentAuthorKey) return;
  if (!editor.guardUnsavedEdit('toggle-order', '当前编辑尚未保存，再次点击放弃并切换顺序')) {
    return;
  }
  if (state.editingNoteId) editor.resetEditState();
  state.order = state.order === 'asc' ? 'desc' : 'asc';
  syncOrderToggle();
  syncAuthorsUrlQuery();
  if (state.notes.length) {
    state.notes = [...state.notes].reverse();
    renderAuthorDetailMarkup();
    updateAuthorDetailShareMeta(state.currentAuthorKey);
  }
});

async function renderRoute(opts = {}) {
  const authorKey = getAuthorFromLocation();
  if (authorKey) {
    await renderAuthorDetail(authorKey, opts);
  } else {
    await renderAuthorsIndex(opts);
  }
}

window.addEventListener('popstate', () => renderRoute());
window.addEventListener('hashchange', scrollToHashAnchor);
window.addEventListener('pageshow', (e) => {
  if (e.persisted) renderRoute({ forceRefresh: true, silent: true, silentLoading: true });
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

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
  getBeijingDateKey,
  getBeijingYear,
  hydrateViewerFromBootstrap,
  ICON_GRID,
  ICON_BACK,
  ICON_LIST,
  ICON_LOCK_SMALL,
  ICON_PEN_NIB,
  ICON_SORT_ASC,
  ICON_SORT_DESC,
  ICON_STAR_FILLED,
  initReadingTopbarAndSearch,
  normalizeTagName,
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
import {
  formatPageTitle,
  SITE_CONFIG,
  SITE_DESCRIPTION,
  SITE_NAME,
} from './site-config.js';
import { initWeChatRuntime, updateShareMeta } from './wechat.js';

const shellEl = document.querySelector('.garden-shell');
const appEl = document.getElementById('app');
const primaryNavLinkEl = document.getElementById('primary-nav-link');
const tagWriteLinkEl = document.getElementById('tag-write-link');
const orderToggleEl = document.getElementById('order-toggle');
const starFilterToggleEl = document.getElementById('star-filter-toggle');
const shareTriggerEl = document.getElementById('share-trigger');
const toastEl = document.getElementById('toast');

const VIEW_MODE_KEY = 'nian_index_view_v1';
const ISOLATION_NOTICE_KEY_PREFIX = 'nian_isolation_notice_v1:';

const ICON_MORE_DOTS = `
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <circle cx="6" cy="12" r="1.6" />
    <circle cx="12" cy="12" r="1.6" />
    <circle cx="18" cy="12" r="1.6" />
  </svg>
`;

const ICON_CLOSE = `
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
    <line x1="7" y1="7" x2="17" y2="17" />
    <line x1="17" y1="7" x2="7" y2="17" />
  </svg>
`;

function getStoredViewMode() {
  try {
    return localStorage.getItem(VIEW_MODE_KEY) === 'list' ? 'list' : 'grid';
  } catch {
    return 'grid';
  }
}

function saveStoredViewMode(mode) {
  try {
    localStorage.setItem(VIEW_MODE_KEY, mode);
  } catch {
    // ignore
  }
}

const state = {
  user: null,
  authChecked: false,
  multiUser: false,
  isolationEnabled: true,
  lastDataIsolated: null,
  indexLoaded: false,
  heatmapMetric: 'count', // 'count' (default) | 'chars'
  calendarOpen: false,
  prefs: getStoredPrefs(),
  viewMode: getStoredViewMode(),
  order: 'asc',
  fulltext: false,
  featuredNoteId: null,
  currentTag: null,
  currentTagMeta: null,
  allTags: [],
  notes: [],
  editingNoteId: null,
  editDraftContent: '',
  editTag: '',
  editTagTrayOpen: false,
  confirmDeleteId: null,
  // Tag management (rename / merge / split / visibility)
  tagManageOpen: false,
  tagManageTab: 'rename', // 'rename' | 'merge' | 'split' | 'visibility'
  tagRenameValue: '',
  tagRenameConfirmPublic: false,
  tagMergeTarget: '',
  tagMergeConfirm: false,
  tagSplitTarget: '',
  tagSplitPublicTarget: '',
  tagSplitSelectedIds: new Set(),
  tagManageBusy: false,
};

// In-memory SWR cache for tag essays: lowercase tag -> { tag, notesAsc }
const tagEssayCache = new Map();
let routeReqSeq = 0;

function fingerprintTags(tags) {
  return JSON.stringify(
    (tags || []).map((t) => [t.id, t.name, t.isPublic, t.count, t.charCount, t.latestAt, t.previews])
  );
}

function fingerprintNotes(notes) {
  return JSON.stringify(
    (notes || []).map((n) => [
      n.id,
      n.updatedAt,
      n.content,
      Boolean(n.isStarred),
      Boolean(n.isBookmarked),
      n.author?.name,
      n.author?.color,
      n.tags,
      n.replyTo?.id || null,
      (n.replies || []).map((r) => r.id),
    ])
  );
}

function storeTagEssayCache(requestedTag, canonicalTag, notes, order = 'asc') {
  const ascNotes = order === 'desc' ? [...(notes || [])].reverse() : [...(notes || [])];
  const entry = {
    tag: canonicalTag || { name: requestedTag },
    notesAsc: ascNotes,
  };
  const keys = new Set();
  if (requestedTag) keys.add(String(requestedTag).toLowerCase());
  if (canonicalTag?.name) keys.add(String(canonicalTag.name).toLowerCase());
  for (const k of keys) {
    tagEssayCache.set(k, entry);
  }
}

function invalidateTagEssayCache(tagName) {
  if (!tagName) {
    tagEssayCache.clear();
    return;
  }
  tagEssayCache.delete(String(tagName).toLowerCase());
}

const showToast = createToastController(toastEl);

const starFilter = createStarFilterController({
  buttonEl: starFilterToggleEl,
  onChange: () => {
    if (!state.currentTag) return;
    if (state.editingNoteId) editor.resetEditState();
    syncGardenUrlQuery();
    renderEssayMarkup();
    updateTagEssayShareMeta(state.currentTag);
  },
});

const share = createShareController({
  buttonEl: shareTriggerEl,
  appEl,
  showToast,
  getNotes: () => state.notes,
  getTagIsPublic: () => state.currentTagMeta?.isPublic,
  getPageShareDescriptor: () => {
    if (state.currentTag) {
      if (state.currentTagMeta?.isPublic === false || !state.notes.length) {
        return { disabled: true };
      }
      const totalChars = state.notes.reduce(
        (sum, n) => sum + String(n.content || '').replace(/\s+/g, '').length,
        0
      );
      return {
        title: formatPageTitle(state.currentTag),
        subtitle: `${state.notes.length} 段思考 · ${formatCharCount(totalChars)}`,
        path: `/nian/${encodeURIComponent(state.currentTag)}`,
        defaultOrder: 'asc',
        order: state.order,
        supportsOrder: true,
        supportsFulltext: true,
        fulltext: state.fulltext,
        supportsStarred: true,
        starred: starFilter.isActive(),
      };
    }
    const totalNotes = state.allTags.reduce((sum, t) => sum + Number(t.count || 0), 0);
    return {
      title: SITE_NAME,
      subtitle:
        state.allTags.length && totalNotes
          ? `共 ${state.allTags.length} 个主题、${totalNotes} 段思考`
          : SITE_DESCRIPTION,
      path: '/nian',
      supportsView: true,
      view: state.viewMode,
      defaultView: 'grid',
    };
  },
});

function syncGardenUrlQuery() {
  if (state.currentTag) {
    syncPageUrlQuery({
      defaultOrder: 'asc',
      order: state.order,
      fulltext: state.fulltext,
      starred: starFilter.isActive(),
      noteId: state.featuredNoteId,
    });
  } else {
    syncPageUrlQuery({
      view: state.viewMode,
      defaultView: 'grid',
    });
  }
}

const ambientHeader = createAmbientHeaderController({ shellEl });

const fold = createLongEntryFoldController({
  rootEl: appEl,
  isBlocked: () => {
    const searchModal = document.getElementById('search-modal');
    return (
      Boolean(state.editingNoteId) ||
      state.tagManageOpen ||
      Boolean(searchModal && !searchModal.classList.contains('hidden'))
    );
  },
});

const editor = createInlineEditController({
  appEl,
  state,
  showToast,
  renderDetail: () => renderEssayMarkup(),
  getDefaultTag: () => state.currentTag || '',
  getAllTags: () => state.allTags,
  onOpenEdit: () => {
    state.tagManageOpen = false;
  },
  onAfterDelete: () => {
    if (state.currentTag) {
      storeTagEssayCache(
        state.currentTag,
        state.currentTagMeta || { name: state.currentTag },
        state.notes,
        state.order
      );
    }
  },
  onSaveSuccess: ({ noteId, updatedContent, savedTag }) => {
    const movedToOtherTag = savedTag.toLowerCase() !== (state.currentTag || '').toLowerCase();
    if (movedToOtherTag) {
      state.notes = state.notes.filter((n) => n.id !== noteId);
      invalidateTagEssayCache(savedTag);
    } else {
      state.notes = state.notes.map((n) =>
        n.id === noteId ? { ...n, content: updatedContent, tags: [savedTag] } : n
      );
    }
    if (state.currentTag) {
      storeTagEssayCache(
        state.currentTag,
        state.currentTagMeta || { name: state.currentTag },
        state.notes,
        state.order
      );
    }
    return movedToOtherTag ? `已移至「${savedTag}」` : '已保存';
  },
  onAfterMutate: async () => {
    await fetchAllTags().catch(() => {});
    if (!state.editingNoteId && state.currentTag) {
      renderEssayMarkup();
    }
  },
});

const shell = initReadingTopbarAndSearch({
  state,
  getAllTags: () => state.allTags,
  guardUnsavedEdit: editor.guardUnsavedEdit,
  onTypographyChange: () => fold.refresh(),
  onSearchOpen: () => fold.updateFloating(),
  onSearchClose: () => fold.updateFloating(),
  onSearchNavigate: (targetUrl, closeSearchModal) => {
    if (!targetUrl.startsWith('/nian')) return false;
    closeSearchModal();
    const [pathPart, hashPart] = targetUrl.split('#');
    const currentPath = window.location.pathname.replace(/\/+$/, '');
    if (pathPart === currentPath && hashPart) {
      window.history.replaceState({}, '', `#${hashPart}`);
      scrollToHashAnchor();
    } else {
      navigateTo(targetUrl);
    }
    return true;
  },
});

function resetTagManageState() {
  state.tagManageOpen = false;
  state.tagManageTab = 'rename';
  state.tagRenameValue = state.currentTag || '';
  state.tagRenameConfirmPublic = false;
  state.tagMergeTarget = '';
  state.tagMergeConfirm = false;
  state.tagSplitTarget = '';
  state.tagSplitPublicTarget = '';
  state.tagSplitSelectedIds = new Set();
  state.tagManageBusy = false;
}

function getTagFromLocation() {
  const path = window.location.pathname.replace(/\/+$/, '');
  if (path === '/nian' || path === '/nian/index.html') {
    const q = new URLSearchParams(window.location.search).get('tag');
    return q ? q.trim() : null;
  }
  if (path.startsWith('/nian/')) {
    const raw = path.slice('/nian/'.length);
    try {
      return decodeURIComponent(raw).trim() || null;
    } catch {
      return raw.trim() || null;
    }
  }
  return null;
}

function navigateTo(url, replace = false) {
  if (replace) {
    window.history.replaceState({}, '', url);
  } else {
    window.history.pushState({}, '', url);
  }
  renderRoute();
}

function isIsolationNoticeDismissed(userId) {
  if (!userId) return true;
  try {
    return localStorage.getItem(`${ISOLATION_NOTICE_KEY_PREFIX}${userId}`) === '1';
  } catch {
    return false;
  }
}

function dismissIsolationNotice(userId) {
  if (!userId) return;
  try {
    localStorage.setItem(`${ISOLATION_NOTICE_KEY_PREFIX}${userId}`, '1');
  } catch {
    // ignore
  }
}

function renderIsolationNoticeHtml() {
  if (
    !state.authChecked ||
    !state.user ||
    !state.multiUser ||
    state.isolationEnabled === false ||
    isIsolationNoticeDismissed(state.user.id)
  ) {
    return '';
  }
  return `
    <div class="isolation-notice-banner" role="status">
      <div class="isolation-notice-copy">
        <span class="isolation-notice-dot" aria-hidden="true"></span>
        <span class="isolation-notice-text">
          当前默认开启「仅看自己」隔离模式，仅展示你的笔记与含自己文章的标签。
          <button type="button" class="isolation-quick-off-btn" id="quick-disable-isolation">切换为查看全部</button>
          <span class="isolation-notice-sep">·</span>
          也可随时在<a class="isolation-notice-link" href="/nian/write/settings/">个人设置</a>中调整。
        </span>
      </div>
      <button
        type="button"
        class="isolation-notice-close"
        id="dismiss-isolation-notice"
        title="知道了"
        aria-label="关闭提醒"
      >×</button>
    </div>
  `;
}

function bindIsolationNoticeActions() {
  document.getElementById('dismiss-isolation-notice')?.addEventListener('click', () => {
    dismissIsolationNotice(state.user?.id);
    renderIndexMarkup();
  });
  const quickOffBtn = document.getElementById('quick-disable-isolation');
  quickOffBtn?.addEventListener('click', async () => {
    if (quickOffBtn.disabled) return;
    quickOffBtn.disabled = true;
    quickOffBtn.textContent = '切换中…';
    try {
      const res = await apiFetch('/nian/api/profile', {
        method: 'PUT',
        body: { isolationEnabled: false },
      });
      state.isolationEnabled = false;
      if (res?.user) {
        state.user = res.user;
        setCachedUser(res.user);
      }
      if (res?.token) setStoredToken(res.token);
      clearAllReadingSwrCaches();
      showToast('已关闭隔离模式，正在加载全部作者内容');
      renderIndex({ forceRefresh: true });
    } catch (err) {
      quickOffBtn.disabled = false;
      quickOffBtn.textContent = '切换为查看全部';
      showToast(err?.message || '切换失败，请稍后重试');
    }
  });
}

async function checkAuth() {
  const prevUserId = state.user?.id || null;
  const prevIsolation = state.isolationEnabled;
  try {
    const res = await apiFetch('/nian/api/auth/me');
    state.multiUser = Boolean(res?.multiUser);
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
  state.authChecked = true;
  shell.syncUserHeader();

  const nextUserId = state.user?.id || null;
  const expectedIsolated = Boolean(state.user && state.isolationEnabled);
  const isolationMismatch =
    state.lastDataIsolated !== null && state.lastDataIsolated !== expectedIsolated;

  if (isolationMismatch || (prevUserId !== nextUserId && !state.editingNoteId)) {
    invalidateTagEssayCache();
    renderRoute({ forceRefresh: true, silent: true });
    return;
  }

  // When parallel auth resolves after content already rendered, reveal author controls, isolation notice, or guest invite cleanly
  if (!state.currentTag && state.indexLoaded) {
    renderIndexMarkup();
  } else if (
    (prevUserId !== nextUserId || prevIsolation !== state.isolationEnabled) &&
    state.notes.length &&
    !state.editingNoteId
  ) {
    renderEssayMarkup();
  }
}

async function fetchAllTags() {
  const data = await apiFetch('/nian/api/tags');
  state.allTags = data?.tags || [];
  state.indexLoaded = true;
  if (typeof data?.isolated === 'boolean') {
    state.lastDataIsolated = data.isolated;
  }
  writeSessionSwrCache('nian-tags', buildViewerCacheScope(state), state.allTags);
  return state.allTags;
}

function bindTagLinks(container) {
  for (const link of container.querySelectorAll('[data-tag-link]')) {
    link.addEventListener('click', (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      const href = link.getAttribute('href');
      if (!editor.guardUnsavedEdit(`nav:${href}`, '当前编辑尚未保存，再次点击放弃并切换主题')) {
        return;
      }
      navigateTo(href);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }
}

function tagLinkLabel(tag) {
  return escapeHtml(`${tag.name}，${tag.count} 段${tag.isPublic === false ? '，仅登录可见' : ''}`);
}

function renderTagGridMarkup(tags, { compact = false, currentTag = '' } = {}) {
  const gridClass = compact ? 'tag-grid tag-grid--compact' : 'tag-grid';
  const cardsHtml = tags
    .map((tag) => {
      const href = `/nian/${encodeURIComponent(tag.name)}`;
      const isCurrent = compact && currentTag && tag.name === currentTag;
      const charText = typeof tag.charCount === 'number' ? formatCharCount(tag.charCount) : '';
      const privateIconHtml =
        tag.isPublic === false
          ? `<span class="tag-private-icon" title="未在广场上显示（仅登录可见）" aria-label="仅登录可见">${ICON_LOCK_SMALL}</span>`
          : '';

      if (compact) {
        return `
          <a class="tag-card ${isCurrent ? 'is-current' : ''}" href="${href}" aria-label="${tagLinkLabel(tag)}" data-tag-link="${escapeHtml(tag.name)}">
            <div class="tag-card-head">
              <span class="tag-card-name">${privateIconHtml}${escapeHtml(tag.name)}</span>
              <span class="tag-card-count">${tag.count} 段${charText ? ` · ${charText}` : ''}</span>
            </div>
          </a>
        `;
      }

      const dateStr = formatShortDate(tag.latestAt);
      const previews = Array.isArray(tag.previews) ? tag.previews.slice(0, 3) : [];
      const previewsHtml = previews
        .map((line) => `<li class="tag-card-preview-line">${renderCustomEmojis(escapeHtml(line))}</li>`)
        .join('');

      return `
        <a class="tag-card" href="${href}" aria-label="${tagLinkLabel(tag)}" data-tag-link="${escapeHtml(tag.name)}">
          <div class="tag-card-head">
            <span class="tag-card-name">${privateIconHtml}${escapeHtml(tag.name)}</span>
            <span class="tag-card-count">${tag.count}</span>
          </div>
          ${previewsHtml ? `<ul class="tag-card-previews">${previewsHtml}</ul>` : ''}
          <div class="tag-card-foot">
            <span>${dateStr}</span>
            ${charText ? `<span>${charText}</span>` : ''}
          </div>
        </a>
      `;
    })
    .join('');

  return `<div class="${gridClass}">${cardsHtml}</div>`;
}

function renderGuestWriteInviteHtml() {
  if (!state.authChecked || state.user) return '';
  const gb = SITE_CONFIG.guestBanner || {};
  if (gb.enabled === false) return '';
  const title = gb.title || '落笔 · 进入写作';
  const desc = gb.description || '如果你是本站作者，可由此进入空白纸页记录此刻的想法。';
  const rawHref = String(gb.href || '').trim();
  const href =
    (rawHref.startsWith('/') && !rawHref.startsWith('//')) || /^https?:\/\//i.test(rawHref)
      ? rawHref
      : '/nian/write/?new=1';
  return `
    <a class="guest-write-banner" href="${escapeHtml(href)}" title="${escapeHtml(desc)}">
      <span class="guest-write-icon" aria-hidden="true">${ICON_PEN_NIB}</span>
      <span class="guest-write-title">${escapeHtml(title)}</span>
      <span class="guest-write-arrow" aria-hidden="true">→</span>
    </a>
  `;
}

function renderIndexMarkup() {
  const tags = state.allTags;
  shellEl?.classList.toggle('is-grid-index', state.viewMode === 'grid' && tags.length > 0);
  const guestInviteHtml = renderGuestWriteInviteHtml();
  const isolationNoticeHtml = renderIsolationNoticeHtml();
  const browseTabsHtml = renderBrowseTabsHtml('tags', { loggedIn: Boolean(state.user) });
  const siteFooterHtml = renderIndexFooterHtml();

  if (!tags.length) {
    appEl.innerHTML = `
      <section class="index-header">
        <h1 class="index-title" aria-label="${escapeHtml(SITE_NAME)}">${SITE_LOGO_HTML}</h1>
      </section>
      ${browseTabsHtml}
      ${isolationNoticeHtml}
      ${guestInviteHtml}
      <div class="state-message">这里还是一片空白，等待第一段念头。</div>
      ${siteFooterHtml}
    `;
    bindIsolationNoticeActions();
    ambientHeader.start(appEl);
    return;
  }

  const switcherHtml = `
    <div class="view-switcher" role="group" aria-label="视图切换">
      <button
        type="button"
        data-view-mode="grid"
        class="${state.viewMode === 'grid' ? 'is-active' : ''}"
        title="网格显示"
        aria-label="网格显示"
      >${ICON_GRID}</button>
      <button
        type="button"
        data-view-mode="list"
        class="${state.viewMode === 'list' ? 'is-active' : ''}"
        title="列表显示"
        aria-label="列表显示"
      >${ICON_LIST}</button>
    </div>
  `;

  let bodyHtml = '';
  if (state.viewMode === 'grid') {
    bodyHtml = renderTagGridMarkup(tags, { compact: false });
  } else {
    const itemsHtml = tags
      .map((tag) => {
        const href = `/nian/${encodeURIComponent(tag.name)}`;
        const dateStr = formatShortDate(tag.latestAt);
        const charText = typeof tag.charCount === 'number' ? ` · ${formatCharCount(tag.charCount)}` : '';
        const privateIconHtml =
          tag.isPublic === false
            ? `<span class="tag-private-icon" title="未在广场上显示（仅登录可见）" aria-label="仅登录可见">${ICON_LOCK_SMALL}</span>`
            : '';
        return `
          <li class="tag-row">
            <a class="tag-link" href="${href}" aria-label="${tagLinkLabel(tag)}" data-tag-link="${escapeHtml(tag.name)}">
              <span class="tag-name">${privateIconHtml}${escapeHtml(tag.name)}</span>
              <span class="tag-meta">${tag.count} 段${charText} · ${dateStr}</span>
            </a>
          </li>
        `;
      })
      .join('');
    bodyHtml = `<ul class="tag-directory">${itemsHtml}</ul>`;
  }

  appEl.innerHTML = `
    <section class="index-header">
      <h1 class="index-title" aria-label="${escapeHtml(SITE_NAME)}">${SITE_LOGO_HTML}</h1>
      ${switcherHtml}
    </section>
    ${browseTabsHtml}
    ${isolationNoticeHtml}
    ${guestInviteHtml}
    ${bodyHtml}
    ${siteFooterHtml}
  `;

  bindIsolationNoticeActions();

  for (const btn of appEl.querySelectorAll('[data-view-mode]')) {
    btn.addEventListener('click', () => {
      const next = btn.dataset.viewMode === 'list' ? 'list' : 'grid';
      if (state.viewMode === next) return;
      state.viewMode = next;
      saveStoredViewMode(next);
      syncGardenUrlQuery();
      renderIndexMarkup();
      updateIndexShareMeta();
    });
  }

  bindTagLinks(appEl);
  ambientHeader.start(appEl);
  share.syncButton();
}

function updateIndexShareMeta() {
  const totalNotes = state.allTags.reduce((sum, t) => sum + Number(t.count || 0), 0);
  const names = state.allTags.slice(0, 4).map((t) => t.name).filter(Boolean);
  const desc =
    state.allTags.length && totalNotes
      ? `共 ${state.allTags.length} 个主题、${totalNotes} 段思考${names.length ? ` · ${names.join('、')}` : ''}`
      : SITE_DESCRIPTION;
  const q = buildPageQueryString({ view: state.viewMode, defaultView: 'grid' });
  updateShareMeta({
    title: SITE_NAME,
    description: desc,
    url: `${window.location.origin}/nian${q}`,
  });
}

async function renderIndex({ forceRefresh = false, silent = false } = {}) {
  const reqSeq = ++routeReqSeq;
  const qp = readPageQueryParams({ defaultView: '' });
  if (qp.view) state.viewMode = qp.view;
  state.currentTag = null;
  state.currentTagMeta = null;
  state.fulltext = false;
  state.featuredNoteId = null;
  fold.reset();
  editor.resetEditState();
  resetTagManageState();
  document.title = SITE_NAME;
  primaryNavLinkEl.classList.add('icon-write-nav');
  primaryNavLinkEl.href = '/nian/write/?new=1';
  primaryNavLinkEl.innerHTML = ICON_PEN_NIB;
  primaryNavLinkEl.title = '写';
  primaryNavLinkEl.setAttribute('aria-label', '写');
  primaryNavLinkEl.onclick = null;
  tagWriteLinkEl?.classList.add('hidden');
  orderToggleEl.classList.add('hidden');
  starFilter.setVisible(false);
  share.syncButton();
  shellEl?.classList.toggle('is-grid-index', state.viewMode === 'grid');

  // 1. Hydrate immediately from SSR bootstrap payload on initial page load (0 extra API latency)
  const bootstrap = !forceRefresh ? consumeBootstrapData('nian-index') : null;
  if (bootstrap?.privateSite) {
    shellEl?.classList.remove('is-grid-index');
    shareTriggerEl?.classList.add('hidden');
    appEl.innerHTML = renderPrivateSiteDoorwayHtml();
    return;
  }
  if (bootstrap && Array.isArray(bootstrap.tags)) {
    state.allTags = bootstrap.tags;
    state.indexLoaded = true;
    if (typeof bootstrap.isolated === 'boolean') {
      state.lastDataIsolated = bootstrap.isolated;
    }
    writeSessionSwrCache('nian-tags', buildViewerCacheScope(state), state.allTags);
    renderIndexMarkup();
    updateIndexShareMeta();
    return;
  }

  // 2. SWR: if we have cached tags in memory or sessionStorage (and not force-refreshing), render immediately and refresh silently
  if (!forceRefresh && state.allTags.length === 0) {
    const swrTags = readSessionSwrCache('nian-tags', buildViewerCacheScope(state));
    if (Array.isArray(swrTags) && swrTags.length > 0) {
      state.allTags = swrTags;
    }
  }
  if (state.user && !forceRefresh && state.allTags.length > 0) {
    const prevFp = fingerprintTags(state.allTags);
    state.indexLoaded = true;
    renderIndexMarkup();
    updateIndexShareMeta();

    fetchAllTags()
      .then((freshTags) => {
        if (reqSeq !== routeReqSeq || state.currentTag) return;
        if (fingerprintTags(freshTags) !== prevFp) {
          renderIndexMarkup();
          updateIndexShareMeta();
        }
      })
      .catch((err) => {
        if (reqSeq !== routeReqSeq || state.currentTag) return;
        if (err?.status === 401 || err?.data?.privateSite) {
          clearAllReadingSwrCaches();
          state.allTags = [];
          state.indexLoaded = false;
          shellEl?.classList.remove('is-grid-index');
          appEl.innerHTML = renderPrivateSiteDoorwayHtml();
        }
      });
    return;
  }

  // 3. Cold fallback (or forceRefresh)
  if (!silent || !state.indexLoaded) {
    state.indexLoaded = false;
    appEl.innerHTML = renderIndexSkeletonHtml('tags', { loggedIn: Boolean(state.user) });
  }

  try {
    await fetchAllTags();
    if (reqSeq !== routeReqSeq || state.currentTag) return;
    renderIndexMarkup();
    updateIndexShareMeta();
  } catch (err) {
    if (reqSeq !== routeReqSeq || state.currentTag) return;
    if (err?.status === 401 || err?.data?.privateSite) {
      shellEl?.classList.remove('is-grid-index');
      appEl.innerHTML = renderPrivateSiteDoorwayHtml();
      return;
    }
    if (!silent || !state.indexLoaded) {
      appEl.innerHTML = `<div class="state-message state-error">${escapeHtml(err.message || '加载失败')}</div>`;
    }
  }
}

function syncOrderToggle() {
  orderToggleEl.classList.remove('hidden');
  orderToggleEl.innerHTML = state.order === 'asc' ? ICON_SORT_ASC : ICON_SORT_DESC;
  const label =
    state.order === 'asc' ? '当前：从旧到新（点击切换）' : '当前：从新到旧（点击切换）';
  orderToggleEl.title = label;
  orderToggleEl.setAttribute('aria-label', label);
}

function renderFooterTagGridHtml() {
  if (!state.allTags.length) return '';
  return `
    <section class="essay-tag-footer" aria-label="全部主题">
      <h2 class="essay-tag-footer-title">全部主题</h2>
      ${renderTagGridMarkup(state.allTags, { compact: true, currentTag: state.currentTag })}
    </section>
  `;
}

function canManageWholeTag() {
  if (!state.user || !state.notes.length) return false;
  if (state.user.role === 'admin') return true;
  if (state.currentTagMeta?.hasOtherAuthors) return false;
  return state.notes.every((n) => n.author?.id === state.user.id);
}

function canSplitAnyInTag() {
  if (!state.user || !state.notes.length) return false;
  if (state.user.role === 'admin') return true;
  return state.notes.some((n) => n.author?.id === state.user.id);
}

function canToggleTagVisibility() {
  if (!state.user || !state.currentTagMeta) return false;
  if (state.user.role === 'admin') return true;
  return Boolean(
    state.currentTagMeta.creatorId && state.currentTagMeta.creatorId === state.user.id
  );
}

function renderTagManagePanelHtml() {
  if (!state.tagManageOpen || !state.user || !state.notes.length) return '';

  const currentTag = state.currentTag || '';
  const wholeAllowed = canManageWholeTag();
  const visibilityAllowed = canToggleTagVisibility();
  const isPublic = state.currentTagMeta?.isPublic !== false;
  const otherTags = state.allTags.filter(
    (t) => t.name.toLowerCase() !== currentTag.toLowerCase()
  );

  let bodyHtml = '';

  if (state.tagManageTab === 'rename') {
    const cleanInput = normalizeTagName(state.tagRenameValue);
    const conflictTag = otherTags.find(
      (t) => cleanInput && t.name.toLowerCase() === cleanInput.toLowerCase()
    );
    const willPublicize = Boolean(conflictTag && !isPublic && conflictTag.isPublic !== false);
    const hintText = !wholeAllowed
      ? '该主题包含其他作者的思考，仅管理员可重命名。'
      : conflictTag
        ? willPublicize
          ? `标签「${conflictTag.name}」在广场公开显示，并入后当前私密笔记也将公开显示。`
          : `标签「${conflictTag.name}」已存在，确定后将把本主题全部 ${state.notes.length} 段合并入其中。`
        : '修改主题名称后，所有历史记录将自动归入新主题名。';

    bodyHtml = `
      <form id="tag-rename-form" class="tag-manage-form">
        <div class="edit-tag-capsule">
          <span class="edit-tag-hash" aria-hidden="true">#</span>
          <input
            id="tag-rename-input"
            class="edit-tag-input"
            type="text"
            maxlength="40"
            value="${escapeHtml(state.tagRenameValue)}"
            placeholder="输入新的主题名称…"
            autocomplete="off"
            ${!wholeAllowed || state.tagManageBusy ? 'disabled' : ''}
          />
        </div>
        <p class="tag-manage-hint ${conflictTag ? 'is-accent' : ''}">${escapeHtml(hintText)}</p>
        <div class="tag-manage-actions">
          <button
            type="submit"
            class="btn-save"
            ${!wholeAllowed || state.tagManageBusy || !cleanInput || cleanInput === currentTag ? 'disabled' : ''}
          >${
            state.tagManageBusy
              ? '处理中…'
              : conflictTag
                ? willPublicize && state.tagRenameConfirmPublic
                  ? '确认公开并合并'
                  : '确认合并'
                : '确认重命名'
          }</button>
        </div>
      </form>
    `;
  } else if (state.tagManageTab === 'merge') {
    if (!wholeAllowed) {
      bodyHtml = `<p class="tag-manage-hint">该主题包含其他作者的思考，仅管理员可合并整个主题。</p>`;
    } else if (!otherTags.length) {
      bodyHtml = `<p class="tag-manage-hint">目前没有其他可合并的目标主题。</p>`;
    } else {
      const chipsHtml = otherTags
        .map(
          (t) => `
            <button
              type="button"
              class="edit-tag-chip ${state.tagMergeTarget === t.name ? 'is-selected' : ''}"
              data-pick-merge-target="${escapeHtml(t.name)}"
            >${escapeHtml(t.name)} <span class="chip-count">${t.count}</span></button>
          `
        )
        .join('');

      const targetObj = otherTags.find((t) => t.name === state.tagMergeTarget) || null;
      const willPublicize = Boolean(targetObj && !isPublic && targetObj.isPublic !== false);
      const confirmHtml = state.tagMergeTarget
        ? `
            <p class="tag-manage-hint is-accent">${
              willPublicize
                ? `注意：「${escapeHtml(state.tagMergeTarget)}」在广场公开显示，并入后当前私密笔记也将公开。`
                : `将「${escapeHtml(currentTag)}」的全部 ${state.notes.length} 段思考并入「${escapeHtml(state.tagMergeTarget)}」，并移除原空标签。`
            }</p>
            <div class="tag-manage-actions">
              <button
                type="button"
                id="tag-merge-submit"
                class="btn-save"
                ${state.tagManageBusy ? 'disabled' : ''}
              >${
                state.tagManageBusy
                  ? '合并中…'
                  : state.tagMergeConfirm
                    ? willPublicize
                      ? '确认公开并合并'
                      : '再次确认合并'
                    : '合并至此主题'
              }</button>
            </div>
          `
        : `<p class="tag-manage-hint">选择要并入的目标主题：</p>`;

      bodyHtml = `
        <div class="tag-manage-block">
          <div class="edit-tag-chips">${chipsHtml}</div>
          ${confirmHtml}
        </div>
      `;
    }
  } else if (state.tagManageTab === 'split') {
    const selectableIds = state.notes.filter((n) => editor.canEditNote(n)).map((n) => n.id);
    const selectedCount = state.tagSplitSelectedIds.size;
    const allSelected = selectableIds.length > 0 && selectedCount === selectableIds.length;

    const listHtml = state.notes
      .map((note) => {
        const allowed = editor.canEditNote(note);
        const checked = state.tagSplitSelectedIds.has(note.id);
        const snippet = toPlainCaption(note.content, 48);
        return `
          <label class="split-note-row ${allowed ? '' : 'is-disabled'} ${checked ? 'is-checked' : ''}">
            <input
              type="checkbox"
              class="split-note-checkbox"
              data-split-note-id="${note.id}"
              ${checked ? 'checked' : ''}
              ${!allowed || state.tagManageBusy ? 'disabled' : ''}
            />
            <span class="split-note-body">
              <span class="split-note-snippet">${escapeHtml(snippet || '（空白）')}</span>
              <span class="split-note-meta">${formatShortDate(note.createdAt)}${allowed ? '' : ' · 其他作者'}</span>
            </span>
          </label>
        `;
      })
      .join('');

    const existingChipsHtml = otherTags.length
      ? `<div class="edit-tag-chips split-quick-chips">${otherTags
          .map(
            (t) => `
              <button
                type="button"
                class="edit-tag-chip ${state.tagSplitTarget.toLowerCase() === t.name.toLowerCase() ? 'is-selected' : ''}"
                data-pick-split-target="${escapeHtml(t.name)}"
              >${escapeHtml(t.name)}</button>
            `
          )
          .join('')}</div>`
      : '';

    const cleanTarget = normalizeTagName(state.tagSplitTarget);
    const invalidSame = cleanTarget && cleanTarget.toLowerCase() === currentTag.toLowerCase();

    bodyHtml = `
      <form id="tag-split-form" class="tag-manage-form">
        <div class="split-head-row">
          <span class="tag-manage-hint">勾选要拆出的思考（已选 ${selectedCount} / ${selectableIds.length} 段）</span>
          ${
            selectableIds.length > 1
              ? `<button type="button" id="split-toggle-all" class="edit-tag-switch-btn">${allSelected ? '清空' : '全选'}</button>`
              : ''
          }
        </div>
        <div class="split-notes-list">${listHtml}</div>
        <div class="edit-tag-capsule">
          <span class="edit-tag-hash" aria-hidden="true">#</span>
          <input
            id="tag-split-input"
            class="edit-tag-input"
            type="text"
            maxlength="40"
            value="${escapeHtml(state.tagSplitTarget)}"
            placeholder="输入新标签或点下方已有标签…"
            autocomplete="off"
            ${state.tagManageBusy ? 'disabled' : ''}
          />
        </div>
        ${existingChipsHtml}
        ${invalidSame ? '<p class="tag-manage-hint is-error">目标标签不能与当前主题相同。</p>' : ''}
        <div class="tag-manage-actions">
          <button
            type="submit"
            class="btn-save"
            ${state.tagManageBusy || !selectedCount || !cleanTarget || invalidSame ? 'disabled' : ''}
          >${state.tagManageBusy ? '拆分中…' : state.tagSplitPublicTarget === cleanTarget && cleanTarget ? `确认公开并拆出 ${selectedCount} 段` : `拆出 ${selectedCount} 段`}</button>
        </div>
      </form>
    `;
  } else if (state.tagManageTab === 'visibility') {
    if (!visibilityAllowed) {
      bodyHtml = `<p class="tag-manage-hint">该主题由其他作者创建，仅创建者或管理员可调整广场可见性。</p>`;
    } else {
      bodyHtml = `
        <div class="tag-visibility-bar">
          <div class="tag-visibility-copy">
            <span class="tag-visibility-label">在广场上显示</span>
            <span class="tag-visibility-desc">${
              isPublic
                ? '已开启：未登录访客也可在广场上浏览此主题及全部内容'
                : '已关闭：未登录访客不可见，仅登录后显示'
            }</span>
          </div>
          <label class="tag-toggle-switch" title="切换是否在广场上显示">
            <input
              type="checkbox"
              id="tag-public-switch"
              ${isPublic ? 'checked' : ''}
              ${state.tagManageBusy ? 'disabled' : ''}
            />
            <span class="tag-toggle-track" aria-hidden="true"></span>
          </label>
        </div>
      `;
    }
  }

  return `
    <section class="tag-manage-panel" aria-label="整理主题">
      <div class="tag-manage-head">
        <div class="tag-manage-tabs" role="tablist">
          <button type="button" role="tab" class="tag-manage-tab ${state.tagManageTab === 'rename' ? 'is-active' : ''}" data-manage-tab="rename">重命名</button>
          <button type="button" role="tab" class="tag-manage-tab ${state.tagManageTab === 'merge' ? 'is-active' : ''}" data-manage-tab="merge">合并</button>
          <button type="button" role="tab" class="tag-manage-tab ${state.tagManageTab === 'split' ? 'is-active' : ''}" data-manage-tab="split">拆分</button>
          <button
            type="button"
            role="tab"
            class="tag-manage-tab tag-manage-tab--public ${state.tagManageTab === 'visibility' ? 'is-active' : ''}"
            data-manage-tab="visibility"
          ><span>公开</span><span class="tag-public-dot ${isPublic ? 'is-public' : 'is-private'}" aria-hidden="true"></span></button>
        </div>
        <button type="button" class="icon-nav-btn tag-manage-close" id="tag-manage-close" aria-label="收起" title="收起">${ICON_CLOSE}</button>
      </div>
      <div class="tag-manage-body">${bodyHtml}</div>
    </section>
  `;
}

function renderEssayMarkup() {
  const tagName = state.currentTag;
  const allNotes = state.notes;
  const starOnly = starFilter.isActive();
  const notes = starOnly ? allNotes.filter((n) => n.isStarred) : allNotes;
  const footerGridHtml = renderFooterTagGridHtml();

  if (!allNotes.length) {
    appEl.innerHTML = `
      <header class="essay-header">
        <h1 class="essay-title">${escapeHtml(tagName)}</h1>
      </header>
      <div class="state-message">这个主题下还没有内容。</div>
      ${footerGridHtml}
    `;
    bindTagLinks(appEl);
    return;
  }

  const parts = [];
  let prevYear = null;
  notes.forEach((note, index) => {
    const curYear = getBeijingYear(note.createdAt);

    if (index > 0) {
      if (curYear && prevYear && curYear !== prevYear) {
        parts.push(
          `<div class="entry-divider entry-divider--year" aria-label="${curYear} 年"><span class="entry-divider-year">${curYear}</span></div>`
        );
      } else {
        parts.push(
          '<div class="entry-divider" aria-hidden="true"><span class="entry-divider-mark"></span></div>'
        );
      }
    }
    prevYear = curYear;

    if (state.editingNoteId === note.id) {
      parts.push(editor.renderInlineEditorCard(note));
      return;
    }

    const authorColor = getAuthorColor(note.author?.color);
    const timeText = formatTimestamp(note.createdAt);
    const authorName = note.author?.name || '';
    const authorHref = note.author?.id ? `/nian/authors/${encodeURIComponent(note.author.id)}` : '/nian/authors';
    const editable = editor.canEditNote(note);
    const canReply = Boolean(state.user);
    const replyHref = canReply ? buildNoteReplyWriteHref(note, tagName) : '';
    const quoteLinksHtml = renderNoteQuoteLinksHtml(note);
    const entryFooterHtml = renderEntryFooterHtml({
      note,
      user: state.user,
      canEdit: editable,
      canShare: canShareNote(note, { tagIsPublic: state.currentTagMeta?.isPublic }),
      replyHref,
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
  const showManageBtn = Boolean(
    state.user && (canManageWholeTag() || canSplitAnyInTag() || canToggleTagVisibility())
  );
  const isPrivateTag = state.currentTagMeta?.isPublic === false;
  const managePanelHtml = renderTagManagePanelHtml();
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
         <div>这个主题下还没有星标片段。</div>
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
    const fEditable = editor.canEditNote(featuredNote);
    const fReplyHref = state.user ? buildNoteReplyWriteHref(featuredNote, tagName) : '';
    const fFooterHtml = renderEntryFooterHtml({
      note: featuredNote,
      user: state.user,
      canEdit: fEditable,
      canStar: fEditable,
      showEdit: false,
      canShare: canShareNote(featuredNote, { tagIsPublic: state.currentTagMeta?.isPublic }),
      replyHref: fReplyHref,
      authorColor: fColor,
      authorName: featuredNote.author?.name || '',
      authorHref: featuredNote.author?.id
        ? `/nian/authors/${encodeURIComponent(featuredNote.author.id)}`
        : '/nian/authors',
      showAuthorName: true,
      timeText: formatTimestamp(featuredNote.createdAt),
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
        <div class="essay-title-group">
          <h1 class="essay-title">${escapeHtml(tagName)}</h1>
          ${
            isPrivateTag
              ? `<span class="tag-private-badge" title="未在广场上显示，仅登录后可见">${ICON_LOCK_SMALL}<span>仅登录可见</span></span>`
              : ''
          }
        </div>
        ${
          showManageBtn
            ? `<button
                 type="button"
                 id="tag-manage-trigger"
                 class="tag-manage-trigger ${state.tagManageOpen ? 'is-open' : ''}"
                 title="整理主题（广场可见性 / 重命名 / 合并 / 拆分）"
                 aria-label="整理主题"
                 aria-expanded="${state.tagManageOpen ? 'true' : 'false'}"
               >${ICON_MORE_DOTS}</button>`
            : ''
        }
      </div>
      <div class="essay-meta-row">
        <p class="essay-subtitle">${notes.length} 段思考 · ${formatCharCount(totalChars)}</p>
        ${notes.length ? `<button type="button" class="calendar-toggle" aria-controls="topic-calendar" aria-expanded="${state.calendarOpen}">更新日历</button>` : ''}
      </div>
      ${starFilterStripHtml}
      ${managePanelHtml}
      <div id="topic-calendar" hidden></div>
    </header>
    ${featuredHtml}
    <section class="essay-stream">
      ${streamHtml}
    </section>
    ${footerGridHtml}
  `;

  for (const btn of appEl.querySelectorAll('[data-clear-star-filter]')) {
    btn.addEventListener('click', () => {
      starFilter.reset();
      syncGardenUrlQuery();
      renderEssayMarkup();
      updateTagEssayShareMeta(state.currentTag);
    });
  }

  bindFeaturedNoteCard(appEl, {
    onDismiss: () => {
      state.featuredNoteId = null;
      syncGardenUrlQuery();
      renderEssayMarkup();
      updateTagEssayShareMeta(state.currentTag);
    },
  });
  share.syncButton();

  editor.hydrateActiveEditor();
  bindTagManageActions();
  editor.bindEditButtons();
  bindEntryMarkActions(appEl, {
    getNotes: () => state.notes,
    showToast,
    onUpdated: ({ kind }) => {
      if (state.currentTag) {
        storeTagEssayCache(
          state.currentTag,
          state.currentTagMeta || { name: state.currentTag },
          state.notes,
          state.order
        );
      }
      if ((kind === 'star' && starFilter.isActive()) || state.featuredNoteId) {
        renderEssayMarkup();
      }
    },
  });
  bindCopyAnchorButtons();
  bindTagLinks(appEl);
  bindQuoteLinkClicks(appEl, {
    onNavigate: (href) => {
      if (!href.startsWith('/nian/')) return false;
      if (!editor.guardUnsavedEdit(`quote:${href}`, '当前编辑尚未保存，再次点击放弃并跳转')) {
        return true;
      }
      navigateTo(href);
      return true;
    },
  });
  const calendarToggle = appEl.querySelector('.calendar-toggle');
  const calendar = appEl.querySelector('#topic-calendar');
  function showCalendar() {
    calendar.hidden = false;
    calendar.innerHTML = renderActivityHeatmapHtml({
      id: `tag-${tagName}`, activity: aggregateNotesToDailyActivity(notes), metric: state.heatmapMetric, weeks: 26,
    });
    bindActivityHeatmaps(calendar, calendarActions);
  }
  const calendarActions = {
    onMetricChange: (nextMetric) => {
      if (state.heatmapMetric === nextMetric) return;
      state.heatmapMetric = nextMetric;
      showCalendar();
      calendar.querySelector(`[data-hm-metric="${nextMetric}"]`)?.focus({ preventScroll: true });
    },
    onSelectDate: (dateKey) => {
      const targetNote = state.notes.find((n) => getBeijingDateKey(n.createdAt) === dateKey);
      if (!targetNote) return;
      const el = document.getElementById(`note-${targetNote.id}`);
      if (!el) return;
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.remove('is-anchor-highlight');
      void el.offsetWidth;
      el.classList.add('is-anchor-highlight');
      setTimeout(() => el.classList.remove('is-anchor-highlight'), 2200);
    },
  };
  if (calendarToggle && state.calendarOpen) showCalendar();
  calendarToggle?.addEventListener('click', () => {
    state.calendarOpen = !state.calendarOpen;
    calendarToggle.setAttribute('aria-expanded', String(state.calendarOpen));
    if (state.calendarOpen) showCalendar();
    else calendar.hidden = true;
  });
  fold.apply();
}

function bindCopyAnchorButtons() {
  for (const btn of appEl.querySelectorAll('[data-copy-anchor]')) {
    btn.addEventListener('click', async () => {
      const id = Number(btn.dataset.copyAnchor || 0);
      if (!id) return;
      const note =
        state.notes.find((n) => Number(n.id) === id) ||
        (state.currentTag ? { id, tags: [state.currentTag] } : { id, tags: [] });
      await copyCanonicalNoteLink(note, {
        fallbackPath: state.currentTag ? `/nian/${encodeURIComponent(state.currentTag)}` : window.location.pathname,
        showToast,
      });
    });
  }
}

function bindTagManageActions() {
  const triggerBtn = document.getElementById('tag-manage-trigger');
  triggerBtn?.addEventListener('click', () => {
    if (!editor.guardUnsavedEdit('toggle-tag-manage', '当前编辑尚未保存，再次点击放弃并整理主题')) {
      return;
    }
    if (state.editingNoteId) editor.resetEditState();
    state.tagManageOpen = !state.tagManageOpen;
    if (state.tagManageOpen) {
      state.tagRenameValue = state.currentTag || '';
      state.tagRenameConfirmPublic = false;
      state.tagMergeTarget = '';
      state.tagMergeConfirm = false;
      state.tagSplitTarget = '';
      state.tagSplitPublicTarget = '';
      state.tagSplitSelectedIds = new Set();
      if (!canManageWholeTag()) {
        state.tagManageTab = canSplitAnyInTag() ? 'split' : 'visibility';
      }
    }
    renderEssayMarkup();
  });

  if (!state.tagManageOpen) return;

  document.getElementById('tag-manage-close')?.addEventListener('click', () => {
    state.tagManageOpen = false;
    renderEssayMarkup();
  });

  const publicSwitchEl = document.getElementById('tag-public-switch');
  publicSwitchEl?.addEventListener('change', async () => {
    if (state.tagManageBusy || !state.currentTag) return;
    const prevPublic = state.currentTagMeta?.isPublic !== false;
    const nextPublic = Boolean(publicSwitchEl.checked);
    state.tagManageBusy = true;
    state.currentTagMeta = {
      ...(state.currentTagMeta || { name: state.currentTag }),
      isPublic: nextPublic,
    };
    state.allTags = state.allTags.map((t) =>
      t.name.toLowerCase() === state.currentTag.toLowerCase()
        ? { ...t, isPublic: nextPublic }
        : t
    );
    renderEssayMarkup();
    try {
      const res = await apiFetch(`/nian/api/tags/${encodeURIComponent(state.currentTag)}`, {
        method: 'PUT',
        body: { action: 'visibility', isPublic: nextPublic },
      });
      const confirmedPublic = res?.isPublic !== false;
      state.currentTagMeta = {
        ...(state.currentTagMeta || { name: state.currentTag }),
        isPublic: confirmedPublic,
      };
      state.allTags = state.allTags.map((t) =>
        t.name.toLowerCase() === state.currentTag.toLowerCase()
          ? { ...t, isPublic: confirmedPublic }
          : t
      );
      storeTagEssayCache(state.currentTag, state.currentTagMeta, state.notes, state.order);
      state.tagManageBusy = false;
      renderEssayMarkup();
      showToast(confirmedPublic ? '已开启：在广场上显示' : '已关闭：仅登录后可见');
    } catch (err) {
      state.currentTagMeta = {
        ...(state.currentTagMeta || { name: state.currentTag }),
        isPublic: prevPublic,
      };
      state.allTags = state.allTags.map((t) =>
        t.name.toLowerCase() === state.currentTag.toLowerCase()
          ? { ...t, isPublic: prevPublic }
          : t
      );
      state.tagManageBusy = false;
      showToast(err.message || '设置失败');
      renderEssayMarkup();
    }
  });

  for (const tabBtn of appEl.querySelectorAll('[data-manage-tab]')) {
    tabBtn.addEventListener('click', () => {
      const next = tabBtn.dataset.manageTab;
      if (!next || state.tagManageTab === next) return;
      state.tagManageTab = next;
      state.tagMergeConfirm = false;
      state.tagRenameConfirmPublic = false;
      renderEssayMarkup();
    });
  }

  // Tab 1: Rename
  const renameInput = document.getElementById('tag-rename-input');
  const renameForm = document.getElementById('tag-rename-form');
  renameInput?.addEventListener('input', () => {
    state.tagRenameValue = renameInput.value;
    state.tagRenameConfirmPublic = false;
    const submitBtn = renameForm?.querySelector('button[type="submit"]');
    const hintEl = renameForm?.querySelector('.tag-manage-hint');
    const cleanInput = normalizeTagName(state.tagRenameValue);
    const conflict = state.allTags.find(
      (t) =>
        t.name.toLowerCase() !== (state.currentTag || '').toLowerCase() &&
        cleanInput &&
        t.name.toLowerCase() === cleanInput.toLowerCase()
    );
    const isCurrentPublic = state.currentTagMeta?.isPublic !== false;
    const willPublicize = Boolean(conflict && !isCurrentPublic && conflict.isPublic !== false);
    if (submitBtn) {
      submitBtn.disabled =
        !canManageWholeTag() || state.tagManageBusy || !cleanInput || cleanInput === state.currentTag;
      submitBtn.textContent = conflict ? '确认合并' : '确认重命名';
    }
    if (hintEl && canManageWholeTag()) {
      hintEl.classList.toggle('is-accent', Boolean(conflict));
      hintEl.textContent = conflict
        ? willPublicize
          ? `标签「${conflict.name}」在广场公开显示，并入后当前私密笔记也将公开显示。`
          : `标签「${conflict.name}」已存在，确定后将把本主题全部 ${state.notes.length} 段合并入其中。`
        : '修改主题名称后，所有历史记录将自动归入新主题名。';
    }
  });
  renameForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (state.tagManageBusy) return;
    const targetTag = normalizeTagName(renameInput?.value || state.tagRenameValue);
    if (!targetTag || targetTag === state.currentTag) return;

    const conflict = state.allTags.find(
      (t) =>
        t.name.toLowerCase() !== (state.currentTag || '').toLowerCase() &&
        t.name.toLowerCase() === targetTag.toLowerCase()
    );
    const isCurrentPublic = state.currentTagMeta?.isPublic !== false;
    const willPublicize = Boolean(conflict && !isCurrentPublic && conflict.isPublic !== false);
    if (willPublicize && !state.tagRenameConfirmPublic) {
      state.tagRenameConfirmPublic = true;
      renderEssayMarkup();
      showToast('目标主题在广场公开，再次点击确认公开并合并', 3000);
      return;
    }

    state.tagManageBusy = true;
    renderEssayMarkup();
    try {
      const res = await apiFetch(`/nian/api/tags/${encodeURIComponent(state.currentTag)}`, {
        method: 'PUT',
        body: {
          action: 'rename',
          targetTag,
          confirmPublicize: Boolean(state.tagRenameConfirmPublic),
        },
      });
      const nextTag = res?.targetTag || targetTag;
      const merged = res?.action === 'merge';
      invalidateTagEssayCache(state.currentTag);
      invalidateTagEssayCache(nextTag);
      resetTagManageState();
      await fetchAllTags().catch(() => {});
      showToast(merged ? `已合并入「${nextTag}」` : `已重命名为「${nextTag}」`);
      navigateTo(`/nian/${encodeURIComponent(nextTag)}`, true);
    } catch (err) {
      state.tagManageBusy = false;
      if (err?.data?.code === 'PRIVATE_INTO_PUBLIC') {
        state.tagRenameConfirmPublic = true;
      }
      showToast(err.message || '重命名失败');
      renderEssayMarkup();
    }
  });

  // Tab 2: Merge
  for (const chip of appEl.querySelectorAll('[data-pick-merge-target]')) {
    chip.addEventListener('click', () => {
      const target = chip.dataset.pickMergeTarget || '';
      state.tagMergeTarget = state.tagMergeTarget === target ? '' : target;
      state.tagMergeConfirm = false;
      renderEssayMarkup();
    });
  }
  document.getElementById('tag-merge-submit')?.addEventListener('click', async () => {
    if (state.tagManageBusy || !state.tagMergeTarget) return;
    if (!state.tagMergeConfirm) {
      state.tagMergeConfirm = true;
      renderEssayMarkup();
      return;
    }
    state.tagManageBusy = true;
    renderEssayMarkup();
    try {
      const res = await apiFetch(`/nian/api/tags/${encodeURIComponent(state.currentTag)}`, {
        method: 'PUT',
        body: {
          action: 'merge',
          targetTag: state.tagMergeTarget,
          confirmPublicize: state.currentTagMeta?.isPublic === false &&
            state.allTags.some(tag => tag.name === state.tagMergeTarget && tag.isPublic === true),
        },
      });
      const nextTag = res?.targetTag || state.tagMergeTarget;
      invalidateTagEssayCache(state.currentTag);
      invalidateTagEssayCache(nextTag);
      resetTagManageState();
      await fetchAllTags().catch(() => {});
      showToast(`已全部合并入「${nextTag}」`);
      navigateTo(`/nian/${encodeURIComponent(nextTag)}`, true);
    } catch (err) {
      state.tagManageBusy = false;
      state.tagMergeConfirm = false;
      showToast(err.message || '合并失败');
      renderEssayMarkup();
    }
  });

  // Tab 3: Split
  for (const cb of appEl.querySelectorAll('[data-split-note-id]')) {
    cb.addEventListener('change', () => {
      const id = Number(cb.dataset.splitNoteId);
      if (cb.checked) state.tagSplitSelectedIds.add(id);
      else state.tagSplitSelectedIds.delete(id);
      renderEssayMarkup();
    });
  }
  document.getElementById('split-toggle-all')?.addEventListener('click', () => {
    const selectableIds = state.notes.filter((n) => editor.canEditNote(n)).map((n) => n.id);
    if (state.tagSplitSelectedIds.size === selectableIds.length) {
      state.tagSplitSelectedIds = new Set();
    } else {
      state.tagSplitSelectedIds = new Set(selectableIds);
    }
    renderEssayMarkup();
  });
  for (const chip of appEl.querySelectorAll('[data-pick-split-target]')) {
    chip.addEventListener('click', () => {
      state.tagSplitPublicTarget = '';
      state.tagSplitTarget = chip.dataset.pickSplitTarget || '';
      renderEssayMarkup();
    });
  }
  const splitInput = document.getElementById('tag-split-input');
  const splitForm = document.getElementById('tag-split-form');
  splitInput?.addEventListener('input', () => {
    state.tagSplitPublicTarget = '';
    state.tagSplitTarget = splitInput.value;
    const button = splitForm?.querySelector('button[type="submit"]');
    if (button) button.textContent = `拆出 ${state.tagSplitSelectedIds.size} 段`;
    const cleanTarget = normalizeTagName(state.tagSplitTarget);
    const invalidSame =
      cleanTarget && cleanTarget.toLowerCase() === (state.currentTag || '').toLowerCase();
    const submitBtn = splitForm?.querySelector('button[type="submit"]');
    if (submitBtn) {
      submitBtn.disabled =
        state.tagManageBusy || !state.tagSplitSelectedIds.size || !cleanTarget || invalidSame;
    }
  });
  splitForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (state.tagManageBusy) return;
    const targetTag = normalizeTagName(splitInput?.value || state.tagSplitTarget);
    const noteIds = Array.from(state.tagSplitSelectedIds);
    if (!noteIds.length) {
      showToast('请先勾选要拆出的思考');
      return;
    }
    if (!targetTag || targetTag.toLowerCase() === (state.currentTag || '').toLowerCase()) {
      showToast('请输入不同的目标标签名称');
      return;
    }
    state.tagManageBusy = true;
    renderEssayMarkup();
    try {
      const res = await apiFetch(`/nian/api/tags/${encodeURIComponent(state.currentTag)}`, {
        method: 'PUT',
        body: { action: 'split', targetTag, noteIds, confirmPublicize: state.tagSplitPublicTarget === targetTag },
      });
      const movedTag = res?.targetTag || targetTag;
      const movedSet = new Set(noteIds);
      state.notes = state.notes.filter((n) => !movedSet.has(n.id));
      invalidateTagEssayCache(state.currentTag);
      invalidateTagEssayCache(movedTag);
      resetTagManageState();
      await fetchAllTags().catch(() => {});
      showToast(`已将 ${noteIds.length} 段拆入「${movedTag}」`);
      if (!state.notes.length) {
        navigateTo(`/nian/${encodeURIComponent(movedTag)}`, true);
      } else {
        renderEssayMarkup();
      }
    } catch (err) {
      state.tagManageBusy = false;
      if (err.data?.code === 'PRIVATE_INTO_PUBLIC') state.tagSplitPublicTarget = targetTag;
      showToast(err.message || '拆分失败');
      renderEssayMarkup();
    }
  });
}

function syncTagWriteLink(tagName) {
  if (!tagWriteLinkEl) return;
  const href = `/nian/write/?presetTag=${encodeURIComponent(tagName)}&new=1`;
  tagWriteLinkEl.href = href;
  tagWriteLinkEl.innerHTML = ICON_PEN_NIB;
  tagWriteLinkEl.title = `在「${tagName}」下新写`;
  tagWriteLinkEl.setAttribute('aria-label', `在「${tagName}」下新写`);
  tagWriteLinkEl.classList.remove('hidden');
  tagWriteLinkEl.onclick = (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (!editor.guardUnsavedEdit(`write:${tagName}`, '当前编辑尚未保存，再次点击放弃并前往书写')) {
      e.preventDefault();
    }
  };
}

function updateTagEssayShareMeta(canonicalName) {
  if (!canonicalName) return;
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
    defaultOrder: 'asc',
    order: state.order,
    fulltext: state.fulltext,
    starred: starFilter.isActive(),
    noteId: state.featuredNoteId,
  });
  updateShareMeta({
    title: featured && snippet
      ? `「${toPlainCaption(featured.content, 26)}」· ${formatPageTitle(canonicalName)}`
      : formatPageTitle(canonicalName),
    description: featured && snippet
      ? `${featured.author?.name ? `${featured.author.name}：` : ''}${snippet}`
      : snippet
        ? `${state.notes.length} 段思考 · ${snippet}`
        : `关于「${canonicalName}」的思考碎片与随记 · ${SITE_NAME}`,
    url: `${window.location.origin}/nian/${encodeURIComponent(canonicalName)}${q}`,
  });
}

async function renderTagEssay(tagName, { forceRefresh = false, silent = false } = {}) {
  const reqSeq = ++routeReqSeq;
  const qp = readPageQueryParams({ defaultOrder: 'asc' });
  ambientHeader.stop();
  if (state.currentTag !== tagName) state.calendarOpen = false;
  state.currentTag = tagName;
  state.currentTagMeta = null;
  state.order = qp.order;
  state.fulltext = qp.fulltext;
  state.featuredNoteId = qp.noteId;
  fold.reset();
  editor.resetEditState();
  resetTagManageState();
  document.title = formatPageTitle(tagName);
  shellEl?.classList.remove('is-grid-index');
  primaryNavLinkEl.classList.remove('icon-write-nav');
  primaryNavLinkEl.href = '/nian';
  primaryNavLinkEl.innerHTML = ICON_BACK;
  primaryNavLinkEl.title = '首页';
  primaryNavLinkEl.setAttribute('aria-label', '返回首页');
  primaryNavLinkEl.onclick = (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (!editor.guardUnsavedEdit('nav:/nian', '当前编辑尚未保存，再次点击放弃并返回首页')) return;
    navigateTo('/nian');
  };
  syncTagWriteLink(tagName);
  syncOrderToggle();
  starFilter.reset();
  starFilter.setVisible(true);
  starFilter.setActive(qp.starred);
  share.syncButton();

  const tagKey = String(tagName || '').toLowerCase();

  // 1. Hydrate immediately from SSR bootstrap payload on initial page load (0 extra API latency)
  const bootstrap = !forceRefresh ? consumeBootstrapData('nian-tag') : null;
  if (!state.user && !bootstrap) state.allTags = [];
  if (bootstrap?.privateSite) {
    appEl.innerHTML = renderPrivateSiteDoorwayHtml();
    return;
  }
  if (
    bootstrap &&
    (String(bootstrap.requestedTag || '').toLowerCase() === tagKey ||
      String(bootstrap.tag?.name || '').toLowerCase() === tagKey)
  ) {
    if (Array.isArray(bootstrap.allTags) && bootstrap.allTags.length) {
      state.allTags = bootstrap.allTags;
      state.indexLoaded = true;
      writeSessionSwrCache('nian-tags', buildViewerCacheScope(state), state.allTags);
    }
    if (typeof bootstrap.isolated === 'boolean') {
      state.lastDataIsolated = bootstrap.isolated;
    }
    const canonicalName = bootstrap.tag?.name || tagName;
    state.currentTag = canonicalName;
    state.currentTagMeta = bootstrap.tag || { name: canonicalName };
    syncTagWriteLink(canonicalName);
    document.title = formatPageTitle(canonicalName);
    const bOrder = bootstrap.order === 'desc' ? 'desc' : 'asc';
    const bNotes = Array.isArray(bootstrap.notes) ? bootstrap.notes : [];
    if (bootstrap.found) {
      storeTagEssayCache(tagName, bootstrap.tag, bNotes, bOrder);
    }
    state.notes = bOrder === state.order ? [...bNotes] : [...bNotes].reverse();
    renderEssayMarkup();
    scrollToHashAnchor();
    updateTagEssayShareMeta(canonicalName);
    return;
  }

  // 2. SWR: if cached in memory (and not force-refreshing), render immediately and refresh silently in background
  const cached = state.user && !forceRefresh ? tagEssayCache.get(tagKey) : null;
  if (cached) {
    const canonicalName = cached.tag?.name || tagName;
    const orderedNotes =
      state.order === 'desc' ? [...cached.notesAsc].reverse() : [...cached.notesAsc];
    const prevFp = fingerprintNotes(orderedNotes);
    const prevPublic = cached.tag?.isPublic;
    state.currentTag = canonicalName;
    state.currentTagMeta = cached.tag || { name: canonicalName };
    syncTagWriteLink(canonicalName);
    document.title = formatPageTitle(canonicalName);
    state.notes = orderedNotes;
    renderEssayMarkup();
    scrollToHashAnchor();
    updateTagEssayShareMeta(canonicalName);

    Promise.all([
      apiFetch(`/nian/api/tags/${encodeURIComponent(tagName)}?order=${encodeURIComponent(state.order)}`),
      state.allTags.length ? Promise.resolve(state.allTags) : fetchAllTags().catch(() => []),
    ])
      .then(([data]) => {
        if (reqSeq !== routeReqSeq) return;
        const freshCanonical = data?.tag?.name || tagName;
        const freshNotes = data?.notes || [];
        if (typeof data?.isolated === 'boolean') {
          state.lastDataIsolated = data.isolated;
        }
        storeTagEssayCache(tagName, data?.tag, freshNotes, state.order);
        if (state.editingNoteId || state.tagManageOpen) return;
        if (
          freshCanonical !== state.currentTag ||
          data?.tag?.isPublic !== prevPublic ||
          data?.tag?.creatorId !== state.currentTagMeta?.creatorId ||
          data?.tag?.hasOtherAuthors !== state.currentTagMeta?.hasOtherAuthors ||
          fingerprintNotes(freshNotes) !== prevFp
        ) {
          state.currentTag = freshCanonical;
          state.currentTagMeta = data?.tag || { name: freshCanonical };
          syncTagWriteLink(freshCanonical);
          document.title = formatPageTitle(freshCanonical);
          state.notes = freshNotes;
          renderEssayMarkup();
          updateTagEssayShareMeta(freshCanonical);
        }
      })
      .catch((err) => {
        if (reqSeq !== routeReqSeq) return;
        if (err?.status === 404) {
          invalidateTagEssayCache(tagName);
          if (!state.editingNoteId && !state.tagManageOpen) {
            state.notes = [];
            renderEssayMarkup();
          }
        }
      });
    return;
  }

  // 3. Cold load (or forceRefresh): show pre-built detail template unless silent, and never block essay render on directory fetch
  if (!silent) {
    appEl.innerHTML = renderDetailSkeletonHtml({ title: tagName });
  }

  const needsDirFetch = forceRefresh || !state.allTags.length;
  const dirPromise = needsDirFetch ? fetchAllTags().catch(() => []) : null;

  try {
    const data = await apiFetch(
      `/nian/api/tags/${encodeURIComponent(tagName)}?order=${encodeURIComponent(state.order)}`
    );
    if (reqSeq !== routeReqSeq) return;
    if (typeof data?.isolated === 'boolean') {
      state.lastDataIsolated = data.isolated;
    }
    const canonicalName = data?.tag?.name || tagName;
    state.currentTag = canonicalName;
    state.currentTagMeta = data?.tag || { name: canonicalName };
    syncTagWriteLink(canonicalName);
    document.title = formatPageTitle(canonicalName);
    state.notes = data?.notes || [];
    storeTagEssayCache(tagName, data?.tag, state.notes, state.order);
    renderEssayMarkup();
    scrollToHashAnchor();
    updateTagEssayShareMeta(canonicalName);

    if (dirPromise) {
      dirPromise.then(() => {
        if (
          reqSeq === routeReqSeq &&
          state.currentTag === canonicalName &&
          !state.editingNoteId &&
          !state.tagManageOpen
        ) {
          renderEssayMarkup();
        }
      });
    }
  } catch (err) {
    if (reqSeq !== routeReqSeq) return;
    if (err?.status === 401 || err?.data?.privateSite) {
      clearAllReadingSwrCaches();
      state.notes = [];
      appEl.innerHTML = renderPrivateSiteDoorwayHtml();
      return;
    }
    if (err.status === 404) {
      if (dirPromise) await dirPromise;
      if (reqSeq !== routeReqSeq) return;
      state.notes = [];
      renderEssayMarkup();
    } else if (!silent) {
      appEl.innerHTML = `<div class="state-message state-error">${escapeHtml(err.message || '加载失败')}</div>`;
    }
  }
}

orderToggleEl.addEventListener('click', () => {
  if (!state.currentTag) return;
  if (!editor.guardUnsavedEdit('toggle-order', '当前编辑尚未保存，再次点击放弃并切换顺序')) return;
  if (state.editingNoteId) editor.resetEditState();
  state.order = state.order === 'asc' ? 'desc' : 'asc';
  syncOrderToggle();
  syncGardenUrlQuery();
  if (state.notes.length) {
    state.notes = [...state.notes].reverse();
    renderEssayMarkup();
    updateTagEssayShareMeta(state.currentTag);
  } else {
    renderTagEssay(state.currentTag);
  }
});

async function renderRoute(opts = {}) {
  const tag = getTagFromLocation();
  if (tag) {
    await renderTagEssay(tag, opts);
  } else {
    await renderIndex(opts);
  }
}

window.addEventListener('popstate', () => {
  renderRoute();
});

window.addEventListener('hashchange', () => {
  scrollToHashAnchor();
});

window.addEventListener('pageshow', (e) => {
  if (e.persisted) {
    renderRoute({ forceRefresh: true, silent: true });
  }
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

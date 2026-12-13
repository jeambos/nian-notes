import { getAuthorColor } from './colors.js';
import {
  apiFetch,
  escapeHtml,
  formatTimestamp,
  getCachedUser,
  getStoredPrefs,
  getStoredToken,
  setCachedUser,
  setStoredToken,
} from './markdown.js';
import {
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
  createToastController,
  formatCharCount,
  getBeijingYear,
  hydrateViewerFromBootstrap,
  ICON_PEN_NIB,
  ICON_SORT_ASC,
  ICON_SORT_DESC,
  initReadingTopbarAndSearch,
  readPageQueryParams,
  readSessionSwrCache,
  registerAppServiceWorker,
  renderBrowseTabsHtml,
  renderEntryFooterHtml,
  renderFeaturedNoteCardHtml,
  renderIndexFooterHtml,
  renderIndexSkeletonHtml,
  renderNoteQuoteLinksHtml,
  renderPrivateSiteDoorwayHtml,
  scrollToHashAnchor,
  SITE_LOGO_HTML,
  syncPageUrlQuery,
  toPlainCaption,
  writeSessionSwrCache,
} from './reading-shared.js';
import { formatPageTitle, SITE_NAME } from './site-config.js';
import { initWeChatRuntime, updateShareMeta } from './wechat.js';

const MODE_CONFIG = {
  stars: {
    tabKey: 'stars',
    bootstrapKind: 'stars-index',
    apiPath: '/nian/api/stars',
    pagePath: '/nian/stars',
    pageTitle: formatPageTitle('星标'),
    subtitlePrefix: '作者点亮的星标片段',
    emptyText: '这里还没有星标片段，阅读时轻点自己段落右下角的星星即可点亮。',
    requireAuth: false,
  },
  bookmarks: {
    tabKey: 'bookmarks',
    bootstrapKind: 'bookmarks-index',
    apiPath: '/nian/api/bookmarks',
    pagePath: '/nian/bookmarks',
    pageTitle: formatPageTitle('私藏'),
    subtitlePrefix: '仅自己可见的私藏片段',
    emptyText: '这里还没有私藏片段，阅读时轻点段落左下角的书签即可收存。',
    requireAuth: true,
  },
};

export function initCollectionPage(mode = 'stars') {
  const cfg = MODE_CONFIG[mode] || MODE_CONFIG.stars;
  const shellEl = document.querySelector('.garden-shell');
  const appEl = document.getElementById('app');
  const primaryNavLinkEl = document.getElementById('primary-nav-link');
  const orderToggleEl = document.getElementById('order-toggle');
  const shareTriggerEl = document.getElementById('share-trigger');
  const toastEl = document.getElementById('toast');

  const initialQuery = readPageQueryParams({ defaultOrder: 'desc' });

  const state = {
    user: null,
    authChecked: false,
    isolationEnabled: true,
    lastDataIsolated: null,
    prefs: getStoredPrefs(),
    order: initialQuery.order, // default: note creation time newest first
    fulltext: initialQuery.fulltext,
    featuredNoteId: initialQuery.noteId,
    filterTag: initialQuery.tag,
    loaded: false,
    unauthorized: false,
    allTags: [],
    notes: [],
    editingNoteId: null,
    editDraftContent: '',
    editTag: '',
    editTagTrayOpen: false,
    confirmDeleteId: null,
  };

  let loadSeq = 0;
  let tagsLoadPromise = null;

  function ensureAllTagsLoaded() {
    if (state.allTags.length) return Promise.resolve(state.allTags);
    if (tagsLoadPromise) return tagsLoadPromise;
    tagsLoadPromise = apiFetch('/nian/api/tags')
      .then((data) => {
        state.allTags = data?.tags || [];
        if (state.editingNoteId && state.editTagTrayOpen) {
          renderMarkup();
        }
        return state.allTags;
      })
      .catch(() => [])
      .finally(() => {
        tagsLoadPromise = null;
      });
    return tagsLoadPromise;
  }

  const showToast = createToastController(toastEl);
  const ambientHeader = createAmbientHeaderController({ shellEl });

  const share = createShareController({
    buttonEl: shareTriggerEl,
    appEl,
    showToast,
    getNotes: () => state.notes,
    getPageShareDescriptor: () => {
      if (cfg.requireAuth || state.unauthorized) {
        return { disabled: true };
      }
      return {
        title: cfg.pageTitle,
        subtitle: state.notes.length
          ? `${cfg.subtitlePrefix} · ${state.notes.length} 段`
          : cfg.subtitlePrefix,
        path: cfg.pagePath,
        defaultOrder: 'desc',
        order: state.order,
        supportsOrder: true,
        supportsFulltext: true,
        fulltext: state.fulltext,
        supportsTag: Boolean(state.filterTag),
        tag: state.filterTag,
      };
    },
  });

  function syncCollectionUrlQuery() {
    syncPageUrlQuery({
      defaultOrder: 'desc',
      order: state.order,
      fulltext: state.fulltext,
      tag: state.filterTag,
      noteId: state.featuredNoteId,
    });
  }

  const fold = createLongEntryFoldController({
    rootEl: appEl,
    isBlocked: () => {
      const searchModal = document.getElementById('search-modal');
      return (
        Boolean(state.editingNoteId) ||
        Boolean(searchModal && !searchModal.classList.contains('hidden'))
      );
    },
  });

  const editor = createInlineEditController({
    appEl,
    state,
    showToast,
    renderDetail: () => renderMarkup(),
    onAfterMutate: async () => {
      await loadCollection({ forceRefresh: true, silent: true });
    },
    getAllTags: () => state.allTags,
    onTagTrayOpen: () => ensureAllTagsLoaded(),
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

  function syncTopbar() {
    if (primaryNavLinkEl) {
      primaryNavLinkEl.classList.add('icon-write-nav');
      primaryNavLinkEl.href = '/nian/write/?new=1';
      primaryNavLinkEl.innerHTML = ICON_PEN_NIB;
      primaryNavLinkEl.title = '写';
      primaryNavLinkEl.setAttribute('aria-label', '写');
    }
    if (orderToggleEl) {
      const showOrder = !state.unauthorized && state.notes.length > 0;
      orderToggleEl.classList.toggle('hidden', !showOrder);
      orderToggleEl.innerHTML = state.order === 'asc' ? ICON_SORT_ASC : ICON_SORT_DESC;
      const label =
        state.order === 'asc'
          ? '当前：按创作时间从旧到新（点击切换）'
          : '当前：按创作时间从新到旧（点击切换）';
      orderToggleEl.title = label;
      orderToggleEl.setAttribute('aria-label', label);
    }
    shellEl?.classList.remove('is-grid-index');
  }

  function computeTagDistribution(notes) {
    const map = new Map();
    for (const n of notes) {
      for (const t of n.tags || []) {
        if (!t) continue;
        map.set(t, (map.get(t) || 0) + 1);
      }
    }
    return Array.from(map.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh-CN'));
  }

  function updatePageShareMeta() {
    const count = state.notes.length;
    const featured = state.featuredNoteId
      ? state.notes.find((n) => Number(n.id) === Number(state.featuredNoteId))
      : null;
    const latest = count
      ? state.order === 'desc'
        ? state.notes[0]
        : state.notes[count - 1]
      : null;
    const focusNote = featured || latest;
    const snippet = focusNote ? toPlainCaption(focusNote.content, 54) : '';
    const q = buildPageQueryString({
      defaultOrder: 'desc',
      order: state.order,
      fulltext: state.fulltext,
      tag: state.filterTag,
      noteId: state.featuredNoteId,
    });
    updateShareMeta({
      title: featured && snippet
        ? `「${toPlainCaption(featured.content, 26)}」· ${cfg.pageTitle}`
        : cfg.pageTitle,
      description:
        featured && snippet
          ? `${featured.author?.name ? `${featured.author.name}：` : ''}${snippet}`
          : mode === 'stars' && count > 0 && snippet
            ? `共 ${count} 段星标思考 · ${snippet}`
            : `${cfg.subtitlePrefix} · ${SITE_NAME}`,
      url: `${window.location.origin}${cfg.pagePath}${q}`,
    });
  }

  function renderMarkup() {
    syncTopbar();
    const activeCount = state.loaded && !state.unauthorized ? state.notes.length : null;
    const tabsHtml = renderBrowseTabsHtml(cfg.tabKey, {
      loggedIn: Boolean(state.user),
      activeCount,
    });
    const siteFooterHtml = renderIndexFooterHtml();

    if (cfg.requireAuth && state.authChecked && !state.user) {
      appEl.innerHTML = `
        <section class="index-header">
          <h1 class="index-title" aria-label="${escapeHtml(SITE_NAME)}">${SITE_LOGO_HTML}</h1>
        </section>
        ${tabsHtml}
        <div class="state-message">
          <div>私藏仅自己可见，登录后即可查看你收存的片段。</div>
          <div class="collection-empty-action">
            <a class="collection-empty-btn" href="/nian/write/">前往登录</a>
          </div>
        </div>
        ${siteFooterHtml}
      `;
      ambientHeader.start(appEl);
      return;
    }

    const tagStats = computeTagDistribution(state.notes);
    if (state.filterTag && !tagStats.some((t) => t.name === state.filterTag)) {
      state.filterTag = '';
    }

    const visibleNotes = state.filterTag
      ? state.notes.filter((n) => (n.tags || []).includes(state.filterTag))
      : state.notes;

    const totalChars = visibleNotes.reduce(
      (sum, n) => sum + String(n.content || '').replace(/\s+/g, '').length,
      0
    );
    const orderLabel = state.order === 'asc' ? '从旧到新' : '从新到旧';

    const filterBarHtml =
      tagStats.length > 1
        ? `
          <div class="collection-filter-bar" role="group" aria-label="按主题筛选">
            <button
              type="button"
              class="author-filter-chip ${!state.filterTag ? 'is-active' : ''}"
              data-filter-tag=""
            >全部 <span class="chip-count">${state.notes.length}</span></button>
            ${tagStats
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
    let prevYear = null;
    visibleNotes.forEach((note, index) => {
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
      const authorHref = note.author?.id
        ? `/nian/authors/${encodeURIComponent(note.author.id)}`
        : '/nian/authors';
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

    const summaryBarHtml = state.notes.length
      ? `
        <div class="archive-summary-bar">
          <span class="archive-summary-text">${escapeHtml(cfg.subtitlePrefix)} · ${visibleNotes.length} 段 · ${formatCharCount(totalChars)}</span>
          <button type="button" class="archive-order-pill" id="collection-inline-order">${orderLabel}</button>
        </div>
      `
      : '';

    const streamHtml = visibleNotes.length
      ? `<section class="essay-stream">${parts.join('')}</section>`
      : `<div class="state-message">${escapeHtml(cfg.emptyText)}</div>`;

    const featuredNote = state.featuredNoteId
      ? state.notes.find((n) => Number(n.id) === Number(state.featuredNoteId))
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
      <section class="index-header">
        <h1 class="index-title" aria-label="${escapeHtml(SITE_NAME)}">${SITE_LOGO_HTML}</h1>
      </section>
      ${tabsHtml}
      ${summaryBarHtml}
      ${filterBarHtml}
      ${featuredHtml}
      ${streamHtml}
      ${siteFooterHtml}
    `;

    bindFeaturedNoteCard(appEl, {
      onDismiss: () => {
        state.featuredNoteId = null;
        syncCollectionUrlQuery();
        renderMarkup();
        updatePageShareMeta();
      },
    });
    share.syncButton();

    document.getElementById('collection-inline-order')?.addEventListener('click', toggleOrder);

    for (const btn of appEl.querySelectorAll('[data-filter-tag]')) {
      btn.addEventListener('click', () => {
        if (!editor.guardUnsavedEdit('filter-tag', '当前编辑尚未保存，再次点击放弃并切换筛选')) {
          return;
        }
        if (state.editingNoteId) editor.resetEditState();
        state.filterTag = btn.dataset.filterTag || '';
        syncCollectionUrlQuery();
        renderMarkup();
        updatePageShareMeta();
      });
    }

    editor.hydrateActiveEditor();
    editor.bindEditButtons();
    bindEntryMarkActions(appEl, {
      getNotes: () => state.notes,
      showToast,
      onUpdated: ({ kind, noteId, note }) => {
        if (mode === 'stars' && kind === 'star' && !note.isStarred) {
          state.notes = state.notes.filter((n) => Number(n.id) !== Number(noteId));
          renderMarkup();
          updatePageShareMeta();
        } else if (mode === 'bookmarks' && kind === 'bookmark' && !note.isBookmarked) {
          state.notes = state.notes.filter((n) => Number(n.id) !== Number(noteId));
          renderMarkup();
          updatePageShareMeta();
        } else if (state.featuredNoteId) {
          renderMarkup();
        }
      },
    });
    bindQuoteLinkClicks(appEl);

    for (const btn of appEl.querySelectorAll('[data-copy-anchor]')) {
      btn.addEventListener('click', async () => {
        const id = Number(btn.dataset.copyAnchor || 0);
        if (!id) return;
        const note = state.notes.find((n) => Number(n.id) === id) || { id, tags: [] };
        await copyCanonicalNoteLink(note, {
          fallbackPath: cfg.pagePath,
          showToast,
        });
      });
    }

    fold.apply();
    ambientHeader.start(appEl);
  }

  function toggleOrder() {
    if (!editor.guardUnsavedEdit('toggle-order', '当前编辑尚未保存，再次点击放弃并切换顺序')) {
      return;
    }
    if (state.editingNoteId) editor.resetEditState();
    state.order = state.order === 'asc' ? 'desc' : 'asc';
    state.notes = [...state.notes].reverse();
    syncCollectionUrlQuery();
    renderMarkup();
    updatePageShareMeta();
  }

  async function loadCollection({ forceRefresh = false, silent = false } = {}) {
    const reqSeq = ++loadSeq;
    if (!silent) {
      fold.reset();
      editor.resetEditState();
    }

    const bootstrap = !forceRefresh ? consumeBootstrapData(cfg.bootstrapKind) : null;
    if (bootstrap?.privateSite) {
      shareTriggerEl?.classList.add('hidden');
      appEl.innerHTML = renderPrivateSiteDoorwayHtml();
      return;
    }
    if (bootstrap && bootstrap.unauthorized && cfg.requireAuth) {
      state.notes = [];
      state.loaded = true;
      state.unauthorized = true;
      renderMarkup();
      updatePageShareMeta();
      return;
    }
    if (bootstrap && Array.isArray(bootstrap.notes)) {
      const bOrder = bootstrap.order === 'asc' ? 'asc' : 'desc';
      state.notes = bOrder === state.order ? [...bootstrap.notes] : [...bootstrap.notes].reverse();
      state.loaded = true;
      state.unauthorized = false;
      if (typeof bootstrap.isolated === 'boolean') {
        state.lastDataIsolated = bootstrap.isolated;
      }
      const descNotes = bOrder === 'asc' ? [...bootstrap.notes].reverse() : bootstrap.notes;
      writeSessionSwrCache(cfg.bootstrapKind, buildViewerCacheScope(state), descNotes);
      renderMarkup();
      scrollToHashAnchor();
      updatePageShareMeta();
      return;
    }

    // SWR: instant paint from local cache if available while refreshing silently in background
    if (!forceRefresh && !state.loaded) {
      const swrNotes = readSessionSwrCache(cfg.bootstrapKind, buildViewerCacheScope(state));
      if (Array.isArray(swrNotes)) {
        state.notes = state.order === 'asc' ? [...swrNotes].reverse() : [...swrNotes];
        state.loaded = true;
        state.unauthorized = false;
        renderMarkup();
        scrollToHashAnchor();
        updatePageShareMeta();
        silent = true;
      }
    }

    if (!silent && !state.loaded) {
      appEl.innerHTML = renderIndexSkeletonHtml(cfg.tabKey, { loggedIn: Boolean(state.user) });
    }

    try {
      const data = await apiFetch(`${cfg.apiPath}?order=${encodeURIComponent(state.order)}`);
      if (reqSeq !== loadSeq) return;
      state.notes = Array.isArray(data?.notes) ? data.notes : [];
      state.loaded = true;
      state.unauthorized = false;
      if (typeof data?.isolated === 'boolean') {
        state.lastDataIsolated = data.isolated;
      }
      const descNotes = state.order === 'asc' ? [...state.notes].reverse() : state.notes;
      writeSessionSwrCache(cfg.bootstrapKind, buildViewerCacheScope(state), descNotes);
      renderMarkup();
      scrollToHashAnchor();
      updatePageShareMeta();
    } catch (err) {
      if (reqSeq !== loadSeq) return;
      if (err?.status === 401 || err?.data?.privateSite) {
        clearAllReadingSwrCaches();
        state.notes = [];
        state.loaded = true;
        if (err?.data?.privateSite && !cfg.requireAuth) {
          appEl.innerHTML = renderPrivateSiteDoorwayHtml();
          return;
        }
        if (cfg.requireAuth) {
          state.unauthorized = true;
          renderMarkup();
          return;
        }
        appEl.innerHTML = renderPrivateSiteDoorwayHtml();
        return;
      }
      if (!silent || !state.loaded) {
        appEl.innerHTML = `<div class="state-message state-error">${escapeHtml(err?.message || '加载失败')}</div>`;
      }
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
    state.authChecked = true;
    shell.syncUserHeader();

    const nextUserId = state.user?.id || null;
    const expectedIsolated = Boolean(state.user && state.isolationEnabled);
    const isolationMismatch =
      state.lastDataIsolated !== null && state.lastDataIsolated !== expectedIsolated;
    const authChanged = prevUserId !== nextUserId;

    if (
      isolationMismatch ||
      (authChanged && nextUserId && !state.editingNoteId) ||
      (cfg.requireAuth && nextUserId && state.unauthorized)
    ) {
      await loadCollection({ forceRefresh: true, silent: true });
      return;
    }

    if (!state.editingNoteId && state.loaded) {
      renderMarkup();
    }
  }

  orderToggleEl?.addEventListener('click', toggleOrder);
  window.addEventListener('hashchange', scrollToHashAnchor);
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) loadCollection({ forceRefresh: true, silent: true });
  });

  async function init() {
    document.title = cfg.pageTitle;
    initWeChatRuntime({ lockFontSize: true });
    shell.syncPrefsUI();
    syncTopbar();
    registerAppServiceWorker();
    const { needsBackgroundAuth } = hydrateViewerFromBootstrap(state, shell, {
      setCachedUser,
      getCachedUser,
      getStoredToken,
    });
    if (needsBackgroundAuth) {
      await Promise.all([checkAuth(), loadCollection()]);
    } else {
      await loadCollection();
    }
  }

  init();
}

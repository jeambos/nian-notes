import { applyAuthorAccent, getAuthorColor, pickFirstAvailableColor, renderColorPicker } from './colors.js';
import {
  apiFetch,
  applyFontPrefs,
  clearMarkdownSyntaxHighlights,
  EMOJI_STYLE,
  escapeHtml,
  findEnclosingMarkdownSpans,
  getCachedUser,
  getPlainEditableCaretRect,
  getPlainEditableSelection,
  getPlainEditableText,
  getStoredPrefs,
  getStoredToken,
  getUserEmojiList,
  insertPlainEditableText,
  isDividerLine,
  renderEmojiVisualHtml,
  renderInlineMarkdown,
  renderNoteMarkdown,
  saveStoredPrefs,
  setCachedUser,
  setPlainEditableSelection,
  setStoredToken,
  SIZE_LABELS,
  SIZE_ORDER,
  toggleInlineMarkdownFormat,
  updateMarkdownSyntaxHighlights,
} from './markdown.js';
import { SITE_CONFIG, SITE_NAME } from './site-config.js';
import {
  ensurePlainTextEditable,
  initWeChatRuntime,
  isWeChatBrowser,
  updateShareMeta,
} from './wechat.js';

// Topbar
const APP_VERSION = '2.15.0';
const ACCIDENTAL_CLEAR_THRESHOLD = 12; // Non-whitespace chars cleared in one shot
const UNDO_GRACE_MAX_CHARS = 5; // Keep undo available while typing up to 5 new chars; clear on 6th
const topbarHomeLink = document.getElementById('topbar-home-link');
const stepBackBtn = document.getElementById('step-back-btn');
const infoTrigger = document.getElementById('info-trigger');
const themeToggle = document.getElementById('theme-toggle');
const authorBadge = document.getElementById('author-badge');
const authorNameEl = document.getElementById('author-name');
const updateAppBtn = document.getElementById('update-app-btn');
const updateAppLabel = document.getElementById('update-app-label');
const batchEditPill = document.getElementById('batch-edit-pill');
const draftStatusBtn = document.getElementById('draft-status-btn');
const draftNoteBadge = document.getElementById('draft-note-badge');
const draftUndoBtn = document.getElementById('draft-undo-btn');
const composeControls = document.getElementById('compose-controls');
const typoTrigger = document.getElementById('typo-trigger');
const typoPanel = document.getElementById('typo-panel');
const typoClose = document.getElementById('typo-close');

// Info modal & Onboarding modal
const infoModal = document.getElementById('info-modal');
const infoModalTitle = document.getElementById('info-modal-title');
const infoModalList = document.getElementById('info-modal-list');
const onboardingModal = document.getElementById('onboarding-modal');
const onboardingTitle = document.getElementById('onboarding-title');
const onboardingStartBtn = document.getElementById('onboarding-start-btn');
const onboardingSettingsLink = document.getElementById('onboarding-settings-link');

// Setup & Login
const setupView = document.getElementById('setup-view');
const setupForm = document.getElementById('setup-form');
const setupUsername = document.getElementById('setup-username');
const setupName = document.getElementById('setup-name');
const setupPassword = document.getElementById('setup-password');
const setupPassword2 = document.getElementById('setup-password2');
const setupSubmit = document.getElementById('setup-submit');
const setupError = document.getElementById('setup-error');
const setupColorPicker = document.getElementById('setup-color-picker');

const loginView = document.getElementById('login-view');
const loginHintEl = document.getElementById('login-hint');
const loginAuthorTabs = document.getElementById('login-author-tabs');
const usernameField = document.getElementById('username-field');
const loginForm = document.getElementById('login-form');
const loginUsername = document.getElementById('login-username');
const loginPassword = document.getElementById('login-password');
const loginSubmit = document.getElementById('login-submit');
const otpForm = document.getElementById('otp-form');
const otpMaskedEmailEl = document.getElementById('otp-masked-email');
const otpCodeInput = document.getElementById('otp-code-input');
const otpBoxesEl = document.getElementById('otp-boxes');
const otpSendBtn = document.getElementById('otp-send-btn');
const otpSubmit = document.getElementById('otp-submit');
const loginModeRow = document.getElementById('login-mode-row');
const loginModeToggle = document.getElementById('login-mode-toggle');
const loginRegisterRow = document.getElementById('login-register-row');
const openRegisterBtn = document.getElementById('open-register-btn');
const registerView = document.getElementById('register-view');
const registerTitle = document.getElementById('register-title');
const registerInviteStatus = document.getElementById('register-invite-status');
const registerInviteField = document.getElementById('register-invite-field');
const registerInviteCodeInput = document.getElementById('register-invite-code');
const registerForm = document.getElementById('register-form');
const registerUsername = document.getElementById('register-username');
const registerName = document.getElementById('register-name');
const registerPassword = document.getElementById('register-password');
const registerPassword2 = document.getElementById('register-password2');
const registerEmail = document.getElementById('register-email');
const registerColorPicker = document.getElementById('register-color-picker');
const registerSubmit = document.getElementById('register-submit');
const registerError = document.getElementById('register-error');
const backToLoginBtn = document.getElementById('back-to-login-btn');
const loginError = document.getElementById('login-error');

// Step 1: Compose
const composeView = document.getElementById('compose-view');
const replyQuoteBanner = document.getElementById('reply-quote-banner');
const composeToolbar = document.getElementById('compose-toolbar');
const noteInput = document.getElementById('note-input');
const sizeToggle = document.getElementById('size-toggle');
const composeStatsEl = document.getElementById('compose-stats');
const toTagBtn = document.getElementById('to-tag-btn');

// Step 2: Tag
const tagView = document.getElementById('tag-view');
const tagReplyBanner = document.getElementById('tag-reply-banner');
const tagToolbar = document.getElementById('tag-toolbar');
const tagLinesList = document.getElementById('tag-lines-list');
const autoMergeFooter = document.getElementById('auto-merge-footer');
const autoMergeSwitch = document.getElementById('auto-merge-switch');
const mergeSummaryEl = document.getElementById('merge-summary');
const publishBatchBtn = document.getElementById('publish-batch-btn');

// Step 3: Published
const publishedView = document.getElementById('published-view');
const publishedTitleEl = document.getElementById('published-title');
const publishedSubtitleEl = document.getElementById('published-subtitle');
const publishedEntriesEl = document.getElementById('published-entries');
const reviseBatchBtn = document.getElementById('revise-batch-btn');
const closeBatchBtn = document.getElementById('close-batch-btn');
const publishedHomeLink = document.getElementById('published-home-link');

// Toast & formatting buttons
const toastEl = document.getElementById('toast');
const emojiTrigger = document.getElementById('emoji-trigger');
const emojiPopover = document.getElementById('emoji-popover');
const emojiGrid = document.getElementById('emoji-grid');

const fontButtons = Array.from(document.querySelectorAll('#typo-panel [data-font]'));
const fmtButtons = Array.from(document.querySelectorAll('[data-fmt]'));

const DRAFT_STORAGE_KEY = 'nian_single_draft_v1';
const LEGACY_SESSION_KEY = 'garden_write_batch_session_v2';
const CACHED_TAGS_STORAGE_KEY = 'nian_cached_tags_v1';

let swRegistration = null;

function getCachedTagsList() {
  try {
    const raw = localStorage.getItem(CACHED_TAGS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveCachedTagsList(tags) {
  try {
    if (Array.isArray(tags)) {
      localStorage.setItem(CACHED_TAGS_STORAGE_KEY, JSON.stringify(tags));
    }
  } catch {
    // ignore storage quota errors
  }
}

function postSwMessageWithReply(worker, message, timeoutMs = 4500) {
  return new Promise((resolve) => {
    if (!worker || typeof worker.postMessage !== 'function') {
      resolve(false);
      return;
    }
    let done = false;
    const finish = (val) => {
      if (done) return;
      done = true;
      resolve(val);
    };
    try {
      const channel = new MessageChannel();
      channel.port1.onmessage = (evt) => finish(Boolean(evt?.data?.ok));
      worker.postMessage(message, [channel.port2]);
      setTimeout(() => finish(false), timeoutMs);
    } catch {
      finish(false);
    }
  });
}

function ensureOfflineWriteCache() {
  if (typeof navigator === 'undefined' || navigator.onLine === false) return;
  try {
    const target = navigator.serviceWorker?.controller || swRegistration?.active;
    if (target) {
      target.postMessage({ type: 'ENSURE_WRITE_CACHE' });
    }
  } catch {
    // ignore
  }
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker
    .register('/nian/sw.js', { scope: '/nian/' })
    .then((reg) => {
      swRegistration = reg;
      // Gently warm any missing shell asset in cache so airplane mode always works
      setTimeout(() => ensureOfflineWriteCache(), 800);
    })
    .catch(() => {
      // ignore registration errors on unsupported environments
    });
}

function triggerBackgroundCacheRefresh() {
  try {
    const target = navigator.serviceWorker?.controller || swRegistration?.active;
    if (target) {
      target.postMessage({ type: 'REFRESH_WRITE_CACHE' });
    }
    if (swRegistration && typeof swRegistration.update === 'function') {
      swRegistration.update().catch(() => {});
    }
  } catch {
    // ignore
  }
}

// Crisp minimal SVG icon for the unified tag action button (# / tag picker)
const ICON_TAG_PICKER = `
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <line x1="9.5" y1="5" x2="7.5" y2="19" />
    <line x1="16.5" y1="5" x2="14.5" y2="19" />
    <line x1="5" y1="9.5" x2="19.5" y2="9.5" />
    <line x1="4.5" y1="14.5" x2="19" y2="14.5" />
  </svg>
`;

// Upward-merge arrow into top bar ("合并到上一条 / 同上")
const ICON_MERGE_UP = `
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
    <line x1="6" y1="5" x2="18" y2="5" />
    <line x1="12" y1="19" x2="12" y2="9" />
    <polyline points="8.2 12.8 12 9 15.8 12.8" />
  </svg>
`;

const ICON_CHECK = `
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
    <polyline points="20 6 9 17 4 12" />
  </svg>
`;

const state = {
  user: null,
  multiUser: false,
  emailEnabled: false,
  loginAuthors: [], // [{ id, displayName, color, hasEmail }]
  selectedLoginAuthorId: '',
  loginMode: 'password', // 'password' | 'otp'
  prefs: getStoredPrefs(),
  setupColor: 'orange',
  step: 'compose', // 'compose' | 'tag' | 'published'
  autoMergeParagraphs: true, // Default ON: single newline auto-merges into 1 group, blank line splits
  rawText: '',
  lines: [], // [{ content: string, tag: string, blockId: number, sectionId: number }]
  presetTag: '', // Silently carried from /nian/:tag pen-nib entry; auto-applied only to first group in Step 2
  replyToNoteId: null, // Optional parent note id when composing a quote-reply
  replyToNote: null, // { id, tag, snippet, authorName } | null
  activePanel: null, // { start: number, end: number, mode: 'manual' | 'pick' } | null
  expandedGroups: new Set(), // Merged card start indices toggled open in Step 2
  missingIndices: new Set(),
  existingTags: getCachedTagsList(),
  activeBatchId: null, // Non-null only while an unclosed published batch is active
  publishedResult: null, // { batchId, lineCount, entryCount, entries, updated }
  publishing: false,
  // Dual local + cloud single-draft status
  draftLocal: 'empty', // 'empty' | 'saved' | 'error'
  draftCloud: 'idle', // 'idle' | 'pending' | 'syncing' | 'synced' | 'error'
  draftCloudSavedAt: null,
  draftVersion: 0,
  // Accidental-clear protection (frozen snapshot + 5-char grace window)
  frozenClearSnapshot: null, // { rawText, lines, activeBatchId, publishedResult } | null
  // Cross-device unfinished cloud draft discovered while local page is blank
  pendingCloudDraft: null, // { step, rawText, lines, activeBatchId, publishedResult, updatedAt } | null
  // Silent update check state
  availableVersion: null,
  updatingApp: false,
  lastUpdateCheckAt: 0,
};

let toastTimer = null;
let cloudSyncTimer = null;
let draftQueue = Promise.resolve();
let draftSession = { revision: 0, conflict: false };
function enqueueDraftOperation(operation) {
  const result = draftQueue.then(operation);
  draftQueue = result.catch(() => {});
  return result;
}
function localDraftKey() {
  return `${DRAFT_STORAGE_KEY}:${encodeURIComponent(state.user.id)}`;
}
function draftRequest(path = '/nian/api/draft', options = {}) {
  if (!state.user) return Promise.reject(new Error('请重新登录'));
  return apiFetch(path, { ...options, headers: { 'X-Draft-Author': state.user.id } });
}

function localDraftStatus() {
  return state.draftLocal === 'saved' ? '本地已保存' : '本地保存失败';
}

function showToast(msg, durationMs = 2400) {
  toastEl.textContent = msg;
  toastEl.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('is-visible'), durationMs);
}

function formatHm(ms) {
  if (!ms) return '';
  const d = new Date(Number(ms));
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function countNonWhitespaceChars(text) {
  return String(text || '').replace(/\s+/g, '').length;
}

function hasDraftContent() {
  return (
    Boolean(state.rawText && state.rawText.trim()) ||
    Boolean(state.frozenClearSnapshot) ||
    state.lines.length > 0 ||
    Boolean(state.activeBatchId)
  );
}

function updateDraftUndoUI() {
  if (!draftUndoBtn) return;
  const active =
    Boolean(state.user) &&
    state.step === 'compose' &&
    Boolean(state.frozenClearSnapshot);
  draftUndoBtn.classList.toggle('hidden', !active);
  if (!active) {
    draftUndoBtn.classList.remove('is-breathing');
    return;
  }
  const typedCount = countNonWhitespaceChars(state.rawText);
  // Steady when canvas is empty; gentle breathing fade while user types 1..5 new chars
  draftUndoBtn.classList.toggle('is-breathing', typedCount > 0);
}

function restoreFromFrozenClear() {
  const snap = state.frozenClearSnapshot;
  if (!snap) return;
  state.rawText = snap.rawText;
  state.lines = snap.lines;
  state.activeBatchId = snap.activeBatchId;
  state.publishedResult = snap.publishedResult;
  state.frozenClearSnapshot = null;

  setEditorText(state.rawText);
  setEditorSelectionOffsets(state.rawText.length, state.rawText.length);
  updateComposeStats();
  updateActiveFormatButtons();
  syncEditorSyntaxHighlights();
  updateDraftUndoUI();
  updateDraftStatusUI();
  saveDraft();
}

function getEditingBatchNoteIds() {
  if (!state.activeBatchId) return [];
  const seen = new Set();
  const ids = [];
  const addId = (raw) => {
    const id = Number(raw);
    if (!Number.isSafeInteger(id) || id <= 0 || seen.has(id)) return;
    seen.add(id);
    ids.push(id);
  };
  for (const entry of state.publishedResult?.entries || []) {
    addId(entry?.id);
  }
  for (const line of state.lines || []) {
    addId(line?.noteId);
  }
  ids.sort((a, b) => a - b);
  return ids;
}

function formatEditingBatchNoteLabel() {
  if (!state.activeBatchId) return '';
  const ids = getEditingBatchNoteIds();
  if (ids.length === 1) return `#${ids[0]}`;
  if (ids.length > 1) {
    const isContiguous = ids[ids.length - 1] - ids[0] === ids.length - 1;
    return isContiguous ? `#${ids[0]}–${ids[ids.length - 1]}` : `#${ids[0]} +${ids.length - 1}`;
  }
  return '修改';
}

function updateDraftNoteBadgeUI(visible, hasCloudCandidate) {
  if (!draftNoteBadge) return;
  const show = Boolean(visible && !hasCloudCandidate && state.activeBatchId);
  draftNoteBadge.classList.toggle('hidden', !show);
  if (!show) {
    draftNoteBadge.textContent = '';
    draftNoteBadge.removeAttribute('title');
    return;
  }
  const label = formatEditingBatchNoteLabel();
  const ids = getEditingBatchNoteIds();
  const fullList = ids.length ? ids.map((id) => `#${id}`).join('、') : '';
  const tooltip = fullList
    ? `正在修改已发布的笔记 ${fullList}`
    : '正在修改已发布的笔记';
  draftNoteBadge.textContent = label;
  draftNoteBadge.title = tooltip;
  draftNoteBadge.setAttribute('aria-label', tooltip);
}

function updateDraftStatusUI() {
  if (!draftStatusBtn) return;
  const hasCloudCandidate = Boolean(state.pendingCloudDraft && state.step === 'compose');
  const visible =
    Boolean(state.user) &&
    (state.step === 'compose' || state.step === 'tag') &&
    (hasDraftContent() || hasCloudCandidate);
  draftStatusBtn.classList.toggle('hidden', !visible);
  updateDraftNoteBadgeUI(visible, hasCloudCandidate);
  if (!visible) return;

  draftStatusBtn.classList.remove(
    'is-local',
    'is-syncing',
    'is-synced',
    'is-error',
    'is-cloud-available'
  );

  if (hasCloudCandidate) {
    draftStatusBtn.classList.add('is-cloud-available');
    const timeStr = state.pendingCloudDraft.updatedAt
      ? `（${formatHm(state.pendingCloudDraft.updatedAt)}）`
      : '';
    draftStatusBtn.title = `发现云端未发草稿${timeStr}，点击恢复`;
    draftStatusBtn.setAttribute('aria-label', `发现云端未发草稿${timeStr}，点击恢复`);
    return;
  }

  if (draftSession.conflict) {
    draftStatusBtn.classList.add('is-error');
    draftStatusBtn.title = `${localDraftStatus()} · 云端另有更改，点击核对`;
    draftStatusBtn.setAttribute('aria-label', draftStatusBtn.title);
    return;
  }
  if (state.draftCloud === 'error') {
    draftStatusBtn.classList.add('is-error');
    const localNote = state.draftLocal === 'saved' ? '本地已保存' : '本地保存失败';
    draftStatusBtn.title = `${localNote}，云端上传失败（点击重试）`;
    draftStatusBtn.setAttribute('aria-label', `${localNote}，云端上传失败，点击重试`);
    return;
  }

  if (state.draftCloud === 'synced') {
    draftStatusBtn.classList.add('is-synced');
    const timeStr = state.draftCloudSavedAt ? ` ${formatHm(state.draftCloudSavedAt)}` : '';
    draftStatusBtn.title = `${localDraftStatus()} · 云端已同步${timeStr}`;
    draftStatusBtn.setAttribute('aria-label', `本地已保存，云端已同步${timeStr}`);
    return;
  }

  if (state.draftCloud === 'syncing') {
    draftStatusBtn.classList.add('is-syncing');
    draftStatusBtn.title = `${localDraftStatus()} · 正在上传云端…`;
    draftStatusBtn.setAttribute('aria-label', draftStatusBtn.title);
    return;
  }

  draftStatusBtn.classList.add(state.draftLocal === 'error' ? 'is-error' : 'is-local');
  draftStatusBtn.title = `${localDraftStatus()} · 点击同步云端`;
  draftStatusBtn.setAttribute('aria-label', draftStatusBtn.title);
}

function applyRecoveredCloudDraft(d) {
  if (!d) return;
  state.pendingCloudDraft = null;
  state.frozenClearSnapshot = null;
  state.rawText = d.rawText || '';
  state.lines = Array.isArray(d.lines) ? d.lines : [];
  state.presetTag = typeof d.presetTag === 'string' ? normalizeTagName(d.presetTag) : '';
  state.replyToNoteId =
    Number.isInteger(Number(d.replyToNoteId)) && Number(d.replyToNoteId) > 0
      ? Number(d.replyToNoteId)
      : null;
  state.replyToNote = null;
  if (
    state.rawText &&
    state.lines.length &&
    (typeof state.lines[0].blockId !== 'number' || typeof state.lines[0].sectionId !== 'number')
  ) {
    state.lines = buildTaggedLinesFromText(state.rawText, state.lines);
  }
  state.activeBatchId = d.activeBatchId || null;
  state.publishedResult = d.publishedResult || null;
  state.step = ['compose', 'tag', 'published'].includes(d.step) ? d.step : 'compose';
  state.draftCloud = 'synced';
  state.draftCloudSavedAt = d.updatedAt;
  draftSession = { revision: d.updatedAt, conflict: false };
  if (typeof d.autoMergeParagraphs === 'boolean') state.autoMergeParagraphs = d.autoMergeParagraphs;
  writeLocalDraftSnapshot(true);
  renderCurrentStep();
  if (state.replyToNoteId) loadReplyTargetNote(state.replyToNoteId);
  if (state.step === 'tag') loadExistingTags();
  showToast('已从云端恢复草稿', 2600);
}

async function probeCloudDraftIfBlank() {
  if (!state.user || state.step !== 'compose' || hasDraftContent()) return;
  const session = draftSession;
  try {
    const res = await draftRequest('/nian/api/draft');
    if (session !== draftSession || hasDraftContent()) return;
    const d = res?.draft;
    if (!d) return;
    if (d.step === 'published') {
      session.revision = d.updatedAt;
      return;
    }
    if (!(d.rawText?.trim() || d.lines?.length || d.activeBatchId)) return;
    if (state.step !== 'compose') return;
    state.pendingCloudDraft = d;
    updateDraftStatusUI();
  } catch {
    // Offline or unreachable: stay completely silent
  }
}

function writeLocalDraftSnapshot(cloudSynced = false) {
  if (!state.user) return false;
  if (!hasDraftContent()) {
    clearLocalDraft();
    state.draftLocal = 'empty';
    state.draftCloud = 'idle';
    state.draftCloudSavedAt = null;
    updateDraftStatusUI();
    return true;
  }

  try {
    localStorage.setItem(
      localDraftKey(),
      JSON.stringify({
        userId: state.user.id,
        step: state.step,
        autoMergeParagraphs: state.autoMergeParagraphs,
        presetTag: state.presetTag || '',
        replyToNoteId: state.replyToNoteId || null,
        replyToNote: state.replyToNote || null,
        rawText: state.rawText,
        lines: state.lines,
        activeBatchId: state.activeBatchId,
        publishedResult: state.publishedResult,
        cloudSynced,
        revision: draftSession.revision,
        conflict: draftSession.conflict,
        cloudSavedAt: state.draftCloudSavedAt,
        savedAt: Date.now(),
      })
    );
    state.draftLocal = 'saved';
    return true;
  } catch {
    state.draftLocal = 'error';
    return false;
  }
}

function syncCloudDraft(options = {}) {
  const session = draftSession;
  const userId = state.user?.id;
  return enqueueDraftOperation(() => {
    if (!userId || state.user?.id !== userId || session !== draftSession || session.conflict) return false;
    if (state.draftCloud === 'synced') return true;
    return uploadCloudDraft(session, options);
  });
}

async function uploadCloudDraft(session, {
  isRetry = false,
  isManual = false,
  silent = false,
  keepalive = false,
} = {}) {
  if (!state.user) return false;
  clearTimeout(cloudSyncTimer);

  if (!hasDraftContent()) {
    state.draftLocal = 'empty';
    state.draftCloud = 'idle';
    updateDraftStatusUI();
    return true;
  }

  const targetVersion = state.draftVersion;
  state.draftCloud = 'syncing';
  updateDraftStatusUI();

  try {
    const res = await draftRequest('/nian/api/draft', {
      method: 'PUT',
      keepalive,
      body: {
        expectedRevision: session.revision,
        step: state.step,
        autoMergeParagraphs: state.autoMergeParagraphs,
        presetTag: state.presetTag || '',
        replyToNoteId: state.replyToNoteId || null,
        rawText: state.rawText,
        lines: state.lines,
        activeBatchId: state.activeBatchId,
        publishedResult: state.publishedResult,
      },
    });

    session.revision = res.updatedAt;
    if (session !== draftSession) return false;
    state.draftCloudSavedAt = res.updatedAt;
    // Only mark synced if user hasn't typed newer edits while this request was in flight
    if (state.draftVersion === targetVersion) {
      state.draftCloud = 'synced';
      writeLocalDraftSnapshot(true);
      updateDraftStatusUI();
      if (!silent) {
        if (isRetry) {
          showToast(`${localDraftStatus()} · 云端已同步`, 2800);
        } else if (isManual) {
          showToast(`${localDraftStatus()} · 云端已同步`, 2400);
        }
      }
      return true;
    } else {
      writeLocalDraftSnapshot(false);
      // Newer content exists locally -> remain hollow and schedule next sync
      state.draftCloud = 'pending';
      updateDraftStatusUI();
      scheduleCloudDraftSync(800);
      return false;
    }
  } catch (err) {
    if (session !== draftSession) return false;
    if (err?.data?.code === 'DRAFT_CONFLICT') {
      session.conflict = true;
      state.draftCloud = 'error';
      writeLocalDraftSnapshot(false);
      updateDraftStatusUI();
      showToast(`${localDraftStatus()} · 云端有另一份草稿，点存稿图标核对`, 4500);
      return false;
    }
    if (state.draftVersion === targetVersion) {
      state.draftCloud = 'error';
      writeLocalDraftSnapshot(false);
      updateDraftStatusUI();
    }
    if (!silent && (isRetry || isManual)) {
      const localStatus = state.draftLocal === 'saved' ? '本地已保存' : '本地保存失败';
      const cloudReason = err?.status === 401 ? '登录已过期，云端上传失败' : '云端上传失败';
      const prefix = isRetry ? '重试失败 · ' : '';
      showToast(`${prefix}${localStatus}，${cloudReason}，建议另行备份当前内容`, 4200);
    }
    return false;
  }
}

function scheduleCloudDraftSync(delayMs = 1800) {
  clearTimeout(cloudSyncTimer);
  if (!state.user || !hasDraftContent() || draftSession.conflict) return;
  if (delayMs <= 0) {
    syncCloudDraft();
    return;
  }
  cloudSyncTimer = setTimeout(() => {
    syncCloudDraft();
  }, delayMs);
}

function saveDraft({ syncCloud = true, immediateCloud = false } = {}) {
  if (!state.user) return;
  // Never overwrite local or cloud draft while accidental-clear protection or cross-device cloud draft grace window is active
  if (state.frozenClearSnapshot || state.pendingCloudDraft) {
    clearTimeout(cloudSyncTimer);
    updateDraftUndoUI();
    updateDraftStatusUI();
    return;
  }
  if (!hasDraftContent()) {
    clearTimeout(cloudSyncTimer);
    clearLocalDraft();
    state.draftLocal = 'empty';
    state.draftCloud = 'idle';
    state.draftCloudSavedAt = null;
    updateDraftStatusUI();
    return;
  }

  state.draftVersion += 1;
  writeLocalDraftSnapshot(false);
  if (state.draftCloud !== 'error') {
    state.draftCloud = 'pending';
  }
  updateDraftStatusUI();

  if (syncCloud) {
    scheduleCloudDraftSync(immediateCloud ? 0 : 1800);
  }
}

function clearLocalDraft() {
  try {
    localStorage.removeItem(localDraftKey());
    for (const [store, key] of [[localStorage, DRAFT_STORAGE_KEY], [sessionStorage, LEGACY_SESSION_KEY]]) {
      const saved = JSON.parse(store.getItem(key) || 'null');
      if (saved?.userId === state.user.id) store.removeItem(key);
    }
  } catch {
    // ignore
  }
}

function clearDraft({ deleteCloud = false, keepalive = false } = {}) {
  clearTimeout(cloudSyncTimer);
  clearLocalDraft();
  state.frozenClearSnapshot = null;
  state.draftVersion += 1;
  state.draftLocal = 'empty';
  state.draftCloud = 'idle';
  state.draftCloudSavedAt = null;
  updateDraftUndoUI();
  updateDraftStatusUI();

  const previous = draftSession;
  const userId = state.user?.id;
  draftSession = { revision: 0, conflict: false };
  if (deleteCloud && userId) {
    enqueueDraftOperation(async () => {
      if (!previous.revision || previous.conflict || state.user?.id !== userId) return;
      await draftRequest(`/nian/api/draft?revision=${previous.revision}`, { method: 'DELETE', keepalive });
    }).catch(() => {});
  }
}

function restoreDraft() {
  if (!state.user) return false;
  clearTimeout(cloudSyncTimer);
  draftSession = { revision: 0, conflict: false };
  Object.assign(state, { step: 'compose', rawText: '', lines: [], presetTag: '', replyToNote: null,
    replyToNoteId: null, activeBatchId: null, publishedResult: null, frozenClearSnapshot: null,
    pendingCloudDraft: null, draftLocal: 'empty', draftCloud: 'idle', draftCloudSavedAt: null });
  setEditorText('');
  try {
    const raw =
      localStorage.getItem(localDraftKey()) ||
      localStorage.getItem(DRAFT_STORAGE_KEY) ||
      sessionStorage.getItem(LEGACY_SESSION_KEY);
    if (!raw) return false;
    const saved = JSON.parse(raw);
    if (!saved || saved.userId !== state.user.id) return false;
    draftSession = { revision: Number(saved.revision ?? saved.cloudSavedAt) || 0, conflict: Boolean(saved.conflict) };
    state.rawText = typeof saved.rawText === 'string' ? saved.rawText : '';
    state.lines = Array.isArray(saved.lines) ? saved.lines : [];
    state.presetTag = typeof saved.presetTag === 'string' ? normalizeTagName(saved.presetTag) : '';
    state.replyToNoteId =
      Number.isInteger(Number(saved.replyToNoteId)) && Number(saved.replyToNoteId) > 0
        ? Number(saved.replyToNoteId)
        : null;
    state.replyToNote =
      saved.replyToNote && Number(saved.replyToNote.id) === state.replyToNoteId
        ? saved.replyToNote
        : null;
    state.activeBatchId = saved.activeBatchId || null;
    state.publishedResult = saved.publishedResult || null;
    state.step = ['compose', 'tag', 'published'].includes(saved.step) ? saved.step : 'compose';
    if (typeof saved.autoMergeParagraphs === 'boolean') {
      state.autoMergeParagraphs = saved.autoMergeParagraphs;
    }
    if (
      state.rawText &&
      state.lines.length &&
      (typeof state.lines[0].blockId !== 'number' || typeof state.lines[0].sectionId !== 'number')
    ) {
      state.lines = buildTaggedLinesFromText(state.rawText, state.lines);
    }
    setEditorText(state.rawText);

    if (hasDraftContent()) {
      state.draftLocal = 'saved';
      state.draftCloud = saved.cloudSynced ? 'synced' : 'pending';
      state.draftCloudSavedAt = saved.cloudSavedAt || null;
      if (!saved.cloudSynced) scheduleCloudDraftSync();
    } else {
      state.draftLocal = 'empty';
      state.draftCloud = 'idle';
      state.draftCloudSavedAt = null;
    }
    return true;
  } catch {
    return false;
  }
}

async function resolveDraftConflict() {
  const session = draftSession;
  const dialog = document.getElementById('draft-conflict');
  if (dialog.open) return;
  try {
    const { draft } = await draftRequest('/nian/api/draft');
    if (session !== draftSession || dialog.open) return;
    dialog.querySelector('[data-local-preview]').textContent = state.rawText;
    dialog.querySelector('[data-cloud-preview]').textContent = draft?.rawText || '云端草稿已清除';
    dialog.querySelector('[value="cloud"]').disabled = !draft;
    dialog.returnValue = '';
    dialog.addEventListener('close', () => {
      if (session !== draftSession) return;
      if (dialog.returnValue === 'cloud' && draft) {
        applyRecoveredCloudDraft(draft);
      } else if (dialog.returnValue === 'local') {
        session.revision = draft?.updatedAt || 0;
        session.conflict = false;
        saveDraft({ immediateCloud: true });
      }
    }, { once: true });
    dialog.showModal();
  } catch {
    showToast('暂时无法读取云端草稿，请稍后再试');
  }
}

async function handleDraftStatusClick() {
  if (!state.user) return;

  if (draftSession.conflict) {
    await resolveDraftConflict();
    return;
  }
  if (state.pendingCloudDraft) {
    applyRecoveredCloudDraft(state.pendingCloudDraft);
    return;
  }

  if (state.frozenClearSnapshot) {
    showToast('检测到内容被清空，已暂停覆盖原草稿，点右侧撤销可恢复', 3000);
    return;
  }

  // Blank page: allow pulling unfinished draft from cloud (e.g. written on another device)
  if (!hasDraftContent()) {
    const session = draftSession;
    const version = state.draftVersion;
    const stillBlank = () => session === draftSession && version === state.draftVersion && !hasDraftContent();
    state.draftCloud = 'syncing';
    updateDraftStatusUI();
    try {
      const res = await draftRequest('/nian/api/draft');
      if (!stillBlank()) return;
      const d = res?.draft;
      if (d && (d.rawText?.trim() || d.lines?.length || d.activeBatchId)) {
        applyRecoveredCloudDraft(d);
      } else {
        state.draftCloud = 'idle';
        updateDraftStatusUI();
        showToast('当前为空白页 · 本地与云端均无未发草稿', 2600);
      }
    } catch {
      if (!stillBlank()) return;
      state.draftCloud = 'idle';
      updateDraftStatusUI();
      showToast('当前为空白页 · 本地无草稿，云端暂不可达', 2800);
    }
    return;
  }

  if (state.draftCloud === 'error') {
    await syncCloudDraft({ isRetry: true });
    return;
  }

  if (state.draftCloud === 'syncing') {
    showToast(`${localDraftStatus()} · 正在上传云端…`, 1800);
    return;
  }

  if (state.draftCloud === 'synced') {
    const localStr = state.draftLocal === 'saved' ? '本地已保存' : '本地保存异常';
    const timeStr = state.draftCloudSavedAt ? `（${formatHm(state.draftCloudSavedAt)}）` : '';
    showToast(`${localStr} · 云端已同步${timeStr}`, 2600);
    return;
  }

  // Hollow local-only state: trigger immediate cloud sync
  await syncCloudDraft({ isManual: true });
}

function syncPrefsUI() {
  applyFontPrefs(state.prefs);
  if (state.user) {
    applyAuthorAccent(state.user.color);
  }
  for (const btn of fontButtons) {
    btn.classList.toggle('is-active', btn.dataset.font === state.prefs.font);
  }
  const label = SIZE_LABELS[state.prefs.size] || '正常';
  sizeToggle.title = `切换字号（当前：${label}）`;
  if (themeToggle) {
    const isDark = state.prefs.theme === 'dark';
    themeToggle.title = isDark ? '切换日间模式' : '切换夜间模式';
    themeToggle.setAttribute('aria-label', isDark ? '切换日间模式' : '切换夜间模式');
  }
}

function updateInfoTriggerVisibility() {
  if (!infoTrigger) return;
  if (state.step === 'compose' && state.user) {
    const hasText = Boolean(getEditorText().trim());
    infoTrigger.classList.toggle('hidden', hasText);
  } else if (state.step === 'tag' && state.user) {
    infoTrigger.classList.remove('hidden');
  } else {
    infoTrigger.classList.add('hidden');
  }
}

function openInfoModal() {
  if (!infoModal || !infoModalTitle || !infoModalList) return;
  if (state.step === 'tag') {
    infoModalTitle.textContent = '贴标签说明';
    infoModalList.innerHTML = `
      <li class="info-modal-item"><strong>自动合并相邻段落</strong>：单次换行的相邻段落默认自动归入同一张卡片；如需逐行独立贴标签，可关闭列表底部的开关，再点「⤒」手动向上合并。</li>
      <li class="info-modal-item"><strong>每组一个标签</strong>：点击「+」新建标签，点击「···」从已有标签中选取；已贴标签的卡片仅保留标签胶囊。</li>
      <li class="info-modal-item"><strong>修改或拆散</strong>：点击标签旁的「×」即可移除标签并取消合并，重新归类。</li>
      <li class="info-modal-item"><strong>全部贴完即可发表</strong>：所有组别都贴好标签后，底部「发表」按钮会自动点亮。</li>
    `;
  } else {
    infoModalTitle.textContent = '书写说明';
    infoModalList.innerHTML = `
      <li class="info-modal-item"><strong>分段与拆条</strong>：单次换行在入库后会转为同一条内的自然分段；空一行（两次及以上换行）会拆分为下一组；单独一行输入 <code>---</code> 可强制分割为独立条目（即便贴同一个标签也不会合并）。</li>
      <li class="info-modal-item"><strong>行内格式</strong>：支持 <code>**粗体**</code>、<code>*斜体*</code> 与 <code>\`引文\`</code>（快捷键 <code>Ctrl+B</code> / <code>Ctrl+I</code> / <code>Ctrl+E</code>）。光标进入已格式化的文字内时，底部对应图标会点亮，轻点一下即可取消该语法。</li>
      <li class="info-modal-item"><strong>自动草稿</strong>：输入内容会自动保存在本机并同步到云端，顶部居中钢笔空心表示本机已存、实心表示云端已同步。</li>
      <li class="info-modal-item"><strong>去贴标签</strong>：按下 <code>Ctrl+Enter</code> 或点击右下角「去贴标签」。</li>
    `;
  }
  infoModal.classList.remove('hidden');
}

function closeInfoModal() {
  infoModal?.classList.add('hidden');
}

function updateAppUpdateButtonUI() {
  if (!updateAppBtn) return;
  const visible =
    Boolean(state.user) &&
    Boolean(state.availableVersion) &&
    state.step === 'compose';
  updateAppBtn.classList.toggle('hidden', !visible);
  if (visible) {
    updateAppBtn.title = '发现新版本，点击先保存草稿再更新';
  }
}

async function checkForAppUpdate({ force = false } = {}) {
  const now = Date.now();
  if (!force && now - state.lastUpdateCheckAt < 60_000) return;
  state.lastUpdateCheckAt = now;
  try {
    const res = await fetch(`/nian/assets/garden/version.json?t=${now}`, {
      cache: 'no-store',
      credentials: 'same-origin',
    });
    if (!res.ok) return;
    const data = await res.json();
    const remoteVersion = typeof data?.version === 'string' ? data.version.trim() : '';
    if (remoteVersion && remoteVersion !== APP_VERSION) {
      state.availableVersion = remoteVersion;
      updateAppUpdateButtonUI();
    }
  } catch {
    // Offline or transient failure: stay completely silent
  }
}

async function handleAppUpdate() {
  if (state.updatingApp) return;
  state.updatingApp = true;
  if (updateAppBtn) updateAppBtn.disabled = true;

  try {
    if (state.step === 'compose') {
      state.rawText = getEditorText();
    }

    // 1. Always save locally and upload cloud draft BEFORE updating (skip overwrite if frozen by accidental clear or pending cloud draft)
    if (hasDraftContent() && !state.frozenClearSnapshot && !state.pendingCloudDraft) {
      if (updateAppLabel) updateAppLabel.textContent = '存草稿…';
      state.draftVersion += 1;
      writeLocalDraftSnapshot(false);
      const synced = await syncCloudDraft({ silent: true });
      if (!synced) {
        showToast(`已暂停更新 · ${localDraftStatus()}，请核对草稿同步状态`, 3600);
        return;
      }
    }

    if (updateAppLabel) updateAppLabel.textContent = '更新中…';

    // 2. Verify fresh network reachability before clearing old cache
    const probe = await fetch(`/nian/write/?_check=${Date.now()}`, {
      cache: 'reload',
      credentials: 'same-origin',
    });
    if (!probe.ok) {
      throw new Error('网络暂不可用');
    }

    // 3. Update & wait for new Service Worker takeover (or refresh active cache) WITHOUT leaving Cache Storage empty
    if ('serviceWorker' in navigator) {
      try {
        const reg = swRegistration || (await navigator.serviceWorker.getRegistration('/'));
        if (reg) {
          const waitForController = new Promise((resolve) => {
            let done = false;
            const finish = () => {
              if (done) return;
              done = true;
              navigator.serviceWorker.removeEventListener('controllerchange', finish);
              resolve();
            };
            navigator.serviceWorker.addEventListener('controllerchange', finish);
            setTimeout(finish, 3000);
          });

          await reg.update().catch(() => {});
          const activateWorker = (worker) => {
            if (!worker) return;
            if (worker.state === 'installed') {
              worker.postMessage({ type: 'SKIP_WAITING' });
            } else {
              worker.addEventListener('statechange', () => {
                if (worker.state === 'installed') {
                  worker.postMessage({ type: 'SKIP_WAITING' });
                }
              });
            }
          };

          if (reg.waiting) {
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
            await waitForController;
          } else if (reg.installing) {
            activateWorker(reg.installing);
            await waitForController;
          } else {
            const activeWorker = navigator.serviceWorker.controller || reg.active;
            if (activeWorker) {
              await postSwMessageWithReply(activeWorker, { type: 'REFRESH_WRITE_CACHE' }, 5000);
            }
          }
        }
      } catch {
        // continue to reload
      }
    }

    window.location.reload();
  } catch {
    showToast('更新检查遇到网络问题，请稍后重试', 3200);
  } finally {
    state.updatingApp = false;
    if (updateAppBtn) updateAppBtn.disabled = false;
    if (updateAppLabel) updateAppLabel.textContent = '更新';
  }
}

function setTypoExpanded(open) {
  typoTrigger.classList.toggle('hidden', open);
  typoTrigger.setAttribute('aria-expanded', open ? 'true' : 'false');
  typoPanel.classList.toggle('hidden', !open);
  const topbar = document.getElementById('write-topbar');
  topbar?.classList.toggle('is-typo-open', open);
}

function flashSizeIcon() {
  sizeToggle.classList.remove('is-flashing');
  void sizeToggle.offsetWidth;
  sizeToggle.classList.add('is-flashing');
}

function applyAuthorTheme(user) {
  if (!user) return;
  applyAuthorAccent(user.color);
  authorNameEl.textContent = user.displayName || user.username || '';
}

function normalizeTagName(raw) {
  return String(raw || '')
    .trim()
    .replace(/^#+/, '')
    .replace(/\//g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40);
}

// Plain-text helpers for contenteditable="plaintext-only" editor (supports per-paragraph 2em indent)
function getEditorText() {
  return getPlainEditableText(noteInput);
}

function setEditorText(text) {
  if (!noteInput) return;
  const clean = String(text || '').replace(/\r\n?/g, '\n');
  if (getEditorText() !== clean) {
    noteInput.textContent = clean;
  }
}

function getEditorSelectionOffsets() {
  return getPlainEditableSelection(noteInput);
}

function setEditorSelectionOffsets(start, end) {
  setPlainEditableSelection(noteInput, start, end);
}

function splitNonEmptyLines(text) {
  return String(text || '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => Boolean(line) && !isDividerLine(line));
}

/**
 * Splits text by blank lines (2+ newlines) into blocks, by single newline into lines,
 * and by standalone `---` lines into forced separate sections (`sectionId`).
 * - Lines separated by a single newline within the same section share `blockId` (auto-mergeable).
 * - Lines separated by 2+ newlines get distinct `blockId`s (separate groups, still mergeable if given same tag).
 * - Lines across a `---` divider get distinct `sectionId`s (NEVER merged even if given the same tag).
 */
function parseStructuredLines(text) {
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

function hasAutoMergeableBlocks(lines) {
  const counts = new Map();
  for (const line of lines) {
    if (typeof line.blockId !== 'number') continue;
    const key = `${line.sectionId ?? 0}:${line.blockId}`;
    const next = (counts.get(key) || 0) + 1;
    if (next >= 2) return true;
    counts.set(key, next);
  }
  return false;
}

/**
 * Reconciles new structured lines with previous tagged lines so returning to Step 1
 * and fixing typos or inserting lines preserves existing tags as cleanly as possible.
 */
function buildTaggedLinesFromText(text, prevLines) {
  const result = parseStructuredLines(text);
  const usedPrev = new Set();

  // Preserve identity across moves before pairing remaining in-place edits.
  for (let i = 0; i < result.length; i++) {
    for (let j = 0; j < prevLines.length; j++) {
      if (!usedPrev.has(j) && prevLines[j].content === result[i].content) {
        result[i].tag = prevLines[j].tag || '';
        result[i].noteId = prevLines[j].noteId;
        usedPrev.add(j);
        break;
      }
    }
  }

  // Pass 2: positional fallback for edited-in-place lines
  for (let i = 0; i < result.length; i++) {
    if (!result[i].tag && i < prevLines.length && !usedPrev.has(i) && prevLines[i].tag) {
      result[i].tag = prevLines[i].tag;
      result[i].noteId = prevLines[i].noteId;
      usedPrev.add(i);
    }
  }

  return result;
}

function getAllSelectableTags() {
  const countByLower = new Map();
  for (const t of state.existingTags) {
    const clean = normalizeTagName(t?.name || '');
    if (!clean) continue;
    countByLower.set(clean.toLowerCase(), Number(t.count || 0));
  }

  const seen = new Set();
  const list = [];
  const push = (name, explicitCount = null) => {
    const clean = normalizeTagName(name);
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    const count =
      explicitCount !== null
        ? Number(explicitCount || 0)
        : countByLower.has(key)
          ? countByLower.get(key)
          : 0;
    list.push({ name: clean, count });
  };
  for (const line of state.lines) {
    if (line.tag) push(line.tag);
  }
  for (const t of state.existingTags) {
    push(t.name, t.count);
  }
  return list;
}

async function loadExistingTags() {
  try {
    const data = await apiFetch('/nian/api/tags');
    state.existingTags = data?.tags || [];
    saveCachedTagsList(state.existingTags);
    if (state.step === 'tag' && state.activePanel?.mode === 'pick') {
      renderTagStep();
    }
  } catch {
    // non-blocking (offline uses localStorage cache)
  }
}

function hideAllViews() {
  setTypoExpanded(false);
  closeInfoModal();
  setEmojiPopoverOpen(false);
  setupView.classList.add('hidden');
  loginView.classList.add('hidden');
  registerView?.classList.add('hidden');
  composeView.classList.add('hidden');
  composeToolbar.classList.add('hidden');
  tagView.classList.add('hidden');
  tagToolbar.classList.add('hidden');
  publishedView.classList.add('hidden');
  composeControls.classList.add('hidden');
  stepBackBtn.classList.add('hidden');
  infoTrigger?.classList.add('hidden');
  themeToggle?.classList.add('hidden');
  updateAppBtn?.classList.add('hidden');
  batchEditPill.classList.add('hidden');
  draftStatusBtn.classList.add('hidden');
  draftNoteBadge?.classList.add('hidden');
  draftUndoBtn?.classList.add('hidden');
}

function showSetupView() {
  hideAllViews();
  topbarHomeLink.classList.remove('hidden');
  themeToggle?.classList.remove('hidden');
  authorBadge.classList.add('hidden');
  setupView.classList.remove('hidden');
  renderColorPicker(setupColorPicker, {
    selected: state.setupColor,
    takenIds: new Set(),
    onChange: (nextColor) => {
      state.setupColor = nextColor;
      applyAuthorAccent(nextColor);
    },
  });
  setupUsername.focus();
}

let otpCooldownUntil = 0;
let otpCooldownTimer = null;

function getSelectedLoginAuthor() {
  if (!state.loginAuthors.length) return null;
  return (
    state.loginAuthors.find((a) => a.id === state.selectedLoginAuthorId) ||
    state.loginAuthors[0]
  );
}

function updateOtpSendButtonUI() {
  if (!otpSendBtn) return;
  const remain = Math.ceil((otpCooldownUntil - Date.now()) / 1000);
  if (remain > 0) {
    otpSendBtn.disabled = true;
    otpSendBtn.textContent = `重新发送 (${remain}s)`;
  } else {
    clearInterval(otpCooldownTimer);
    otpCooldownTimer = null;
    otpSendBtn.disabled = false;
    otpSendBtn.textContent = '发送验证码';
  }
}

function startOtpCooldown(seconds = 60) {
  otpCooldownUntil = Date.now() + Math.max(1, seconds) * 1000;
  updateOtpSendButtonUI();
  clearInterval(otpCooldownTimer);
  otpCooldownTimer = setInterval(updateOtpSendButtonUI, 500);
}

function syncOtpBoxesUI() {
  if (!otpCodeInput || !otpBoxesEl) return;
  const digits = String(otpCodeInput.value || '')
    .replace(/\D/g, '')
    .slice(0, 6);
  if (otpCodeInput.value !== digits) {
    otpCodeInput.value = digits;
  }
  const focused = document.activeElement === otpCodeInput;
  const activeIdx = Math.min(digits.length, 5);
  const boxes = otpBoxesEl.querySelectorAll('.otp-box');
  boxes.forEach((box, idx) => {
    const ch = digits[idx] || '';
    box.textContent = ch;
    box.classList.toggle('is-filled', Boolean(ch));
    box.classList.toggle('is-active', focused && idx === activeIdx);
  });
  if (otpSubmit && !otpSubmit.dataset.busy) {
    otpSubmit.disabled = digits.length !== 6;
  }
}

function syncLoginModeUI() {
  const author = getSelectedLoginAuthor();
  const canUseEmailOtp = Boolean(author && author.hasEmail && state.emailEnabled);
  if (!canUseEmailOtp && state.loginMode === 'otp') {
    state.loginMode = 'password';
  }

  const isOtp = state.loginMode === 'otp' && canUseEmailOtp;
  loginForm?.classList.toggle('hidden', isOtp);
  otpForm?.classList.toggle('hidden', !isOtp);
  loginModeRow?.classList.toggle('hidden', !canUseEmailOtp);

  const masked = author?.maskedEmail || '';
  if (otpMaskedEmailEl) {
    otpMaskedEmailEl.textContent = masked || '预留邮箱';
    otpMaskedEmailEl.title = masked || '预留邮箱';
  }

  if (loginModeToggle) {
    if (isOtp) {
      loginModeToggle.innerHTML = '<span>改用密码登录</span>';
    } else if (masked) {
      loginModeToggle.innerHTML = `<span>用邮箱验证码进入</span><span class="login-mode-sub">${escapeHtml(masked)}</span>`;
    } else {
      loginModeToggle.innerHTML = '<span>用邮箱验证码进入</span>';
    }
  }

  if (loginHintEl) {
    if (state.loginAuthors.length > 1) {
      loginHintEl.textContent = isOtp
        ? '验证码将发往你的预留邮箱，10 分钟内有效。'
        : '选择你的身份并输入密码，一次登录即可长期保持。';
    } else {
      loginHintEl.textContent = isOtp
        ? '验证码将发往你的预留邮箱，10 分钟内有效。'
        : '输入密码进入空白画布，一次登录即可长期保持。';
    }
  }

  syncOtpBoxesUI();
}

function renderLoginAuthorTabs() {
  if (!loginAuthorTabs) return;
  const authors = state.loginAuthors;
  if (!authors.length) {
    loginAuthorTabs.classList.add('hidden');
    usernameField?.classList.remove('hidden');
    loginUsername.placeholder = state.multiUser ? '账号' : '账号（单人时可留空）';
    syncLoginModeUI();
    return;
  }

  if (!authors.some((a) => a.id === state.selectedLoginAuthorId)) {
    state.selectedLoginAuthorId = authors[0].id;
  }

  // Hide raw username field completely when author nickname tabs are available
  usernameField?.classList.add('hidden');
  loginAuthorTabs.classList.toggle('hidden', authors.length <= 1);

  const selected = getSelectedLoginAuthor();
  if (selected) {
    applyAuthorAccent(selected.color);
  }

  loginAuthorTabs.innerHTML = authors
    .map((a) => {
      const c = getAuthorColor(a.color);
      const active = a.id === selected?.id;
      return `
        <button
          type="button"
          role="tab"
          aria-selected="${active ? 'true' : 'false'}"
          class="login-author-tab ${active ? 'is-active' : ''}"
          data-login-author="${escapeHtml(a.id)}"
          style="--tab-dot: ${c.dot}; --tab-text: ${c.text}; --tab-text-dark: ${c.darkText};"
        >
          <span class="login-author-dot" aria-hidden="true"></span>
          <span>${escapeHtml(a.displayName)}</span>
        </button>
      `;
    })
    .join('');

  for (const btn of loginAuthorTabs.querySelectorAll('[data-login-author]')) {
    btn.addEventListener('click', () => {
      const nextId = btn.dataset.loginAuthor || '';
      if (!nextId || nextId === state.selectedLoginAuthorId) return;
      state.selectedLoginAuthorId = nextId;
      state.loginMode = 'password';
      if (otpCodeInput) otpCodeInput.value = '';
      loginError.textContent = '';
      renderLoginAuthorTabs();
      loginPassword.focus();
    });
  }

  syncLoginModeUI();
}

function openOnboardingModal(user) {
  if (!onboardingModal || !user) return;
  if (onboardingTitle) {
    const name = user.displayName || '';
    onboardingTitle.textContent = name ? `欢迎来到「${SITE_NAME}」，${name}` : `欢迎来到「${SITE_NAME}」`;
  }
  onboardingModal.classList.remove('hidden');
}

function dismissOnboardingModal({ focusEditor = false } = {}) {
  if (!onboardingModal || onboardingModal.classList.contains('hidden')) return;
  onboardingModal.classList.add('hidden');
  if (state.user) {
    apiFetch('/nian/api/auth/onboarding-done', { method: 'POST', keepalive: true }).catch(() => {});
  }
  if (focusEditor && state.step === 'compose') {
    noteInput?.focus();
  }
}

function showLoginView() {
  hideAllViews();
  topbarHomeLink.classList.remove('hidden');
  themeToggle?.classList.remove('hidden');
  authorBadge.classList.add('hidden');
  loginView.classList.remove('hidden');
  loginError.textContent = '';
  renderLoginAuthorTabs();
  if (state.loginMode === 'otp') {
    otpCodeInput?.focus();
  } else {
    loginPassword.focus();
  }
}

function renderReplyQuoteBanner() {
  const hasReply = Boolean(state.replyToNoteId);
  const targets = [
    { el: replyQuoteBanner, allowDismiss: true },
    { el: tagReplyBanner, allowDismiss: false },
  ];

  for (const { el, allowDismiss } of targets) {
    if (!el) continue;
    if (!hasReply) {
      el.classList.add('hidden');
      el.innerHTML = '';
      continue;
    }

    const note = state.replyToNote;
    const authorLabel = note?.authorName ? ` · ${note.authorName}` : '';
    const tagLabel = note?.tag ? ` #${note.tag}` : '';
    const snippetText = note?.snippet || '正在加载原文……';

    el.innerHTML = `
      <div class="reply-quote-copy">
        <span class="reply-quote-kicker">引用回复${escapeHtml(authorLabel)}${escapeHtml(tagLabel)}</span>
        <span class="reply-quote-text">${escapeHtml(snippetText)}</span>
      </div>
      ${
        allowDismiss
          ? `<button type="button" class="reply-quote-clear" data-clear-reply-quote title="取消引用" aria-label="取消引用">×</button>`
          : ''
      }
    `;
    el.classList.remove('hidden');
    if (allowDismiss) {
      el.querySelector('[data-clear-reply-quote]')?.addEventListener('click', () => {
        state.replyToNoteId = null;
        state.replyToNote = null;
        renderReplyQuoteBanner();
        saveDraft({ syncCloud: true, immediateCloud: false });
        showToast('已取消引用回复');
      });
    }
  }
}

let replyFetchSeq = 0;
async function loadReplyTargetNote(noteId) {
  const cleanId = Number(noteId);
  if (!Number.isInteger(cleanId) || cleanId <= 0) return;
  const seq = ++replyFetchSeq;
  try {
    const res = await apiFetch(`/nian/api/notes/${cleanId}`);
    if (seq !== replyFetchSeq || state.replyToNoteId !== cleanId) return;
    const n = res?.note;
    if (!n) throw new Error('原笔记不存在');
    state.replyToNote = {
      id: n.id,
      tag: n.tag || '',
      snippet: n.snippet || '',
      authorName: n.author?.name || '',
    };
    renderReplyQuoteBanner();
    if (hasDraftContent()) {
      writeLocalDraftSnapshot(state.draftCloud === 'synced');
    }
  } catch (err) {
    if (seq !== replyFetchSeq || state.replyToNoteId !== cleanId) return;
    if (err?.status === 404) {
      state.replyToNoteId = null;
      state.replyToNote = null;
      renderReplyQuoteBanner();
      showToast('原笔记不存在或无权引用');
    }
  }
}

function updateComposeStats() {
  const lines = splitNonEmptyLines(getEditorText());
  const chars = lines.reduce((sum, s) => sum + s.length, 0);
  composeStatsEl.textContent = `${lines.length} 行 · ${chars} 字`;
  toTagBtn.textContent = state.activeBatchId ? '确认修改' : '去贴标签';
  toTagBtn.disabled = lines.length === 0;
  updateInfoTriggerVisibility();
}

function renderCurrentStep() {
  hideAllViews();
  applyAuthorTheme(state.user);

  const isEditingBatch = Boolean(state.activeBatchId);
  batchEditPill?.classList.add('hidden');
  toTagBtn.textContent = isEditingBatch ? '确认修改' : '去贴标签';

  if (state.step === 'compose') {
    topbarHomeLink.classList.remove('hidden');
    themeToggle?.classList.remove('hidden');
    authorBadge.classList.remove('hidden');
    composeControls.classList.remove('hidden');
    composeView.classList.remove('hidden');
    composeToolbar.classList.remove('hidden');
    renderReplyQuoteBanner();
    setEditorText(state.rawText);
    updateComposeStats();
    updateActiveFormatButtons();
    syncEditorSyntaxHighlights();
  } else if (state.step === 'tag') {
    clearMarkdownSyntaxHighlights();
    topbarHomeLink.classList.add('hidden');
    themeToggle?.classList.add('hidden');
    authorBadge.classList.add('hidden');
    stepBackBtn.classList.remove('hidden');
    stepBackBtn.textContent = '← 上一步';
    infoTrigger?.classList.remove('hidden');
    tagView.classList.remove('hidden');
    tagToolbar.classList.remove('hidden');
    renderReplyQuoteBanner();
    publishBatchBtn.textContent = isEditingBatch ? '保存修改' : '发表';
    renderTagStep();
  } else if (state.step === 'published') {
    clearMarkdownSyntaxHighlights();
    topbarHomeLink.classList.remove('hidden');
    themeToggle?.classList.add('hidden');
    authorBadge.classList.remove('hidden');
    publishedView.classList.remove('hidden');
    renderPublishedStep();
  }

  updateInfoTriggerVisibility();
  updateAppUpdateButtonUI();
  updateDraftUndoUI();
  updateDraftStatusUI();
}

/**
 * Groups lines into visual cards:
 * - Never merges across a `---` forced split barrier (distinct `sectionId`).
 * - Always merges contiguous lines in the same section with the exact same non-empty tag.
 * - When `autoMerge` is ON (default), also pre-groups untagged lines sharing the same `blockId`
 *   within the same section (separated by a single newline; 2+ newlines start a new block).
 */
function buildTagDisplayGroups(lines, autoMerge) {
  const groups = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineSection = line.sectionId ?? 0;
    const prevGroup = groups[groups.length - 1];
    const sameSection = Boolean(prevGroup && (prevGroup.sectionId ?? 0) === lineSection);
    const sameTag = Boolean(sameSection && line.tag && prevGroup.tag === line.tag);
    const sameUntaggedBlock = Boolean(
      sameSection &&
        autoMerge &&
        !line.tag &&
        !prevGroup.tag &&
        typeof line.blockId === 'number' &&
        line.blockId === prevGroup.blockId
    );

    if (sameTag || sameUntaggedBlock) {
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

function syncMergedExcerptClamps() {
  for (const box of tagLinesList.querySelectorAll('.tag-group-excerpts.is-merged')) {
    if (box.classList.contains('is-expanded')) {
      box.classList.remove('is-clamped');
      box.title = '点击收起全文';
      continue;
    }
    const overflows = box.scrollHeight > box.clientHeight + 3;
    box.classList.toggle('is-clamped', overflows);
    box.title = overflows ? '点击展开完整合并内容' : '';
  }
}

function renderUnifiedTagPanelHtml(startIdx, endIdx, availableTags, suspendedTag = '') {
  const suspendedLower = String(suspendedTag || '').toLowerCase();
  const chipsHtml = availableTags.length
    ? `<div class="line-picker-list" data-picker-list="${startIdx}">${availableTags
        .map((tag) => {
          const isCurrent = suspendedLower && tag.name.toLowerCase() === suspendedLower;
          return `
            <button
              type="button"
              class="line-picker-chip ${isCurrent ? 'is-current' : ''}"
              data-pick-tag="${escapeHtml(tag.name)}"
              data-group-start="${startIdx}"
              data-group-end="${endIdx}"
            ><span>${escapeHtml(tag.name)}</span><span class="chip-count">${tag.count}</span></button>
          `;
        })
        .join('')}</div>`
    : '<div class="line-picker-empty">暂无已有标签，直接在上方输入创建新标签。</div>';

  return `
    <div class="line-inline-panel">
      <form class="line-manual-form" data-manual-start="${startIdx}" data-manual-end="${endIdx}">
        <span class="line-manual-hash" aria-hidden="true">#</span>
        <input
          type="text"
          class="line-manual-input"
          data-manual-input="${startIdx}"
          value=""
          placeholder="${suspendedTag ? '输入新标签或点下方替换…' : '输入新标签，或从下方选择…'}"
          maxlength="40"
          autocomplete="off"
        />
        <button type="button" class="line-manual-cancel" data-cancel-panel="${startIdx}" title="收起" aria-label="收起">×</button>
        <button type="submit" class="line-manual-confirm" title="确定" aria-label="确定">${ICON_CHECK}</button>
      </form>
      ${chipsHtml}
    </div>
  `;
}

function renderTagStep() {
  const showAutoMerge = hasAutoMergeableBlocks(state.lines);
  if (autoMergeFooter) {
    autoMergeFooter.classList.toggle('hidden', !showAutoMerge);
  }
  if (autoMergeSwitch) {
    autoMergeSwitch.checked = state.autoMergeParagraphs;
  }

  const groups = buildTagDisplayGroups(state.lines, state.autoMergeParagraphs);
  const untaggedGroupsCount = groups.filter((g) => !g.tag).length;

  // Do not show tagged/total counts; show only remaining untagged count next to Publish,
  // and keep Publish button muted/disabled until every group is tagged.
  mergeSummaryEl.hidden = untaggedGroupsCount === 0;
  mergeSummaryEl.textContent = `还有 ${untaggedGroupsCount} 组待贴标签 ↑`;
  if (!state.publishing) {
    publishBatchBtn.disabled = untaggedGroupsCount > 0 || groups.length === 0;
  }

  const availableTags = getAllSelectableTags();

  tagLinesList.innerHTML = groups
    .map((group, groupIdx) => {
      const startIdx = group.start;
      const endIdx = group.end;
      const isTagged = Boolean(group.tag);
      const isMergedGroup = group.items.length > 1;
      const isExpanded = isMergedGroup && state.expandedGroups.has(startIdx);
      const isMissing =
        !isTagged &&
        group.items.some((item) => state.missingIndices.has(item.index));

      const prevGroup = groupIdx > 0 ? groups[groupIdx - 1] : null;
      const hasSectionBreakBefore = Boolean(
        prevGroup && (prevGroup.sectionId ?? 0) !== (group.sectionId ?? 0)
      );
      const sectionDividerHtml = hasSectionBreakBefore
        ? `<div class="tag-section-divider" aria-label="分隔为独立条目"><span>---</span></div>`
        : '';

      const cardClasses = ['tag-line-card'];
      if (isTagged) cardClasses.push('is-tagged');
      if (isMergedGroup) cardClasses.push('is-merged-group');
      if (isMissing) cardClasses.push('is-missing');

      const excerptWrapClasses = ['tag-group-excerpts'];
      if (isMergedGroup) excerptWrapClasses.push('is-merged');
      if (isExpanded) excerptWrapClasses.push('is-expanded');

      // Render complete Markdown FIRST so CSS clamping never cuts syntax fences
      const excerptsHtml = isMergedGroup
        ? renderNoteMarkdown(group.items.map((item) => item.content).join('\n\n'))
        : (() => {
            const html = renderNoteMarkdown(group.items[0]?.content || '');
            return html.startsWith('<p>')
              ? html.replace(/^<p>/, '<p class="tag-line-excerpt">')
              : html;
          })();

      const excerptsWrapAttr = isMergedGroup ? ` data-toggle-expand="${startIdx}"` : '';

      const isPanelOpen = state.activePanel?.start === startIdx;

      // Case 1: Tagged (single or merged group) -> show tag pill (click tag text to suspend & open unified panel; click × to clear & open unified panel)
      if (isTagged) {
        const isSuspended = isPanelOpen && Boolean(state.activePanel?.suspendedTag);
        const mergedHint = isMergedGroup
          ? `<span class="merged-count-hint">共 ${group.items.length} 段</span>`
          : '';
        const panelHtml = isPanelOpen
          ? renderUnifiedTagPanelHtml(startIdx, endIdx, availableTags, group.tag)
          : '';
        return `
          ${sectionDividerHtml}
          <article class="${cardClasses.join(' ')}" data-line-card="${startIdx}">
            <div class="${excerptWrapClasses.join(' ')}"${excerptsWrapAttr}>${excerptsHtml}</div>
            <div class="tag-line-controls">
              <div class="line-tag-display">
                <span class="line-tag-pill ${isSuspended ? 'is-suspended' : ''}">
                  <button
                    type="button"
                    class="line-tag-pill-body"
                    data-edit-group-tag="${escapeHtml(group.tag)}"
                    data-group-start="${startIdx}"
                    data-group-end="${endIdx}"
                    title="${isSuspended ? '取消更换，恢复当前标签' : '点击更换标签'}"
                    aria-expanded="${isSuspended ? 'true' : 'false'}"
                  >
                    <span class="tag-pill-dot" aria-hidden="true"></span>
                    <span>${escapeHtml(group.tag)}</span>
                  </button>
                  <button
                    type="button"
                    class="line-tag-pill-clear"
                    data-clear-group-start="${startIdx}"
                    data-clear-group-end="${endIdx}"
                    title="${isMergedGroup ? '取消合并并移除标签' : '移除标签'}"
                    aria-label="${isMergedGroup ? '取消合并并移除标签' : '移除标签'}"
                  >×</button>
                </span>
                ${mergedHint}
              </div>
            </div>
            ${panelHtml}
          </article>
        `;
      }

      // Case 2: Untagged card (1 line in manual mode, or 1 auto-merged block in auto-merge mode)
      const prevLine = startIdx > 0 ? state.lines[startIdx - 1] : null;
      const sameSectionAsPrev = Boolean(
        prevLine && (prevLine.sectionId ?? 0) === (group.sectionId ?? 0)
      );
      const showMergeUp = Boolean(sameSectionAsPrev && prevLine && prevLine.tag);
      const panelHtml = isPanelOpen
        ? renderUnifiedTagPanelHtml(startIdx, endIdx, availableTags, '')
        : '';

      const autoGroupHint = isMergedGroup
        ? `<span class="merged-count-hint">共 ${group.items.length} 段</span>`
        : '';

      return `
        ${sectionDividerHtml}
        <article class="${cardClasses.join(' ')}" data-line-card="${startIdx}">
          <div class="${excerptWrapClasses.join(' ')}"${excerptsWrapAttr}>${excerptsHtml}</div>

          <div class="tag-line-controls">
            <div class="tag-line-buttons">
              <button
                type="button"
                class="circle-action-btn ${isPanelOpen ? 'is-active' : ''}"
                data-action="tag-panel"
                data-group-start="${startIdx}"
                data-group-end="${endIdx}"
                title="输入或选择标签"
                aria-label="输入或选择标签"
                aria-expanded="${isPanelOpen ? 'true' : 'false'}"
              >${ICON_TAG_PICKER}</button>

              ${
                showMergeUp
                  ? `<button
                       type="button"
                       class="circle-action-btn"
                       data-action="ditto"
                       data-group-start="${startIdx}"
                       data-group-end="${endIdx}"
                       title="合并到上一条「${escapeHtml(prevLine.tag)}」"
                       aria-label="同上，合并到上一条标签 ${escapeHtml(prevLine.tag)}"
                     >${ICON_MERGE_UP}</button>`
                  : ''
              }
            </div>
            ${autoGroupHint}
          </div>

          ${panelHtml}
        </article>
      `;
    })
    .join('');

  bindTagLineEvents();
  requestAnimationFrame(syncMergedExcerptClamps);

  if (state.activePanel) {
    const isTouch = window.matchMedia?.('(pointer: coarse)')?.matches;
    if (!isTouch) {
      const input = tagLinesList.querySelector(`[data-manual-input="${state.activePanel.start}"]`);
      if (input) input.focus();
    }
  }
}

function setGroupTag(startIdx, endIdx, rawTag) {
  const clean = normalizeTagName(rawTag);
  if (!clean) return;
  for (let i = startIdx; i <= endIdx && i < state.lines.length; i++) {
    state.lines[i].tag = clean;
    state.missingIndices.delete(i);
  }
  state.activePanel = null;
  saveDraft({ syncCloud: true, immediateCloud: true });
  renderTagStep();
}

function clearGroupTag(startIdx, endIdx) {
  for (let i = startIdx; i <= endIdx && i < state.lines.length; i++) {
    state.lines[i].tag = '';
  }
  // Open the unified 2-in-1 tag input/picker panel directly after deleting the tag
  const nextGroups = buildTagDisplayGroups(state.lines, state.autoMergeParagraphs);
  const targetGroup = nextGroups.find((g) => g.start <= startIdx && g.end >= startIdx) || {
    start: startIdx,
    end: startIdx,
  };
  state.activePanel = {
    start: targetGroup.start,
    end: targetGroup.end,
    suspendedTag: '',
  };
  saveDraft({ syncCloud: true, immediateCloud: true });
  renderTagStep();
}

function bindTagLineEvents() {
  for (const box of tagLinesList.querySelectorAll('[data-toggle-expand]')) {
    box.addEventListener('click', () => {
      if (!box.classList.contains('is-clamped') && !box.classList.contains('is-expanded')) {
        return;
      }
      const start = Number(box.dataset.toggleExpand);
      if (state.expandedGroups.has(start)) {
        state.expandedGroups.delete(start);
        box.classList.remove('is-expanded');
      } else {
        state.expandedGroups.add(start);
        box.classList.add('is-expanded');
      }
      syncMergedExcerptClamps();
    });
  }

  for (const btn of tagLinesList.querySelectorAll('[data-action]')) {
    btn.addEventListener('click', () => {
      const start = Number(btn.dataset.groupStart);
      const end = Number(btn.dataset.groupEnd);
      const action = btn.dataset.action;

      if (action === 'ditto') {
        const prevTag = start > 0 ? state.lines[start - 1]?.tag : '';
        if (prevTag) {
          setGroupTag(start, end, prevTag);
        }
        return;
      }

      if (action === 'tag-panel') {
        const alreadyOpen = state.activePanel?.start === start;
        state.activePanel = alreadyOpen ? null : { start, end, suspendedTag: '' };
        renderTagStep();
      }
    });
  }

  for (const btn of tagLinesList.querySelectorAll('[data-edit-group-tag]')) {
    btn.addEventListener('click', () => {
      const start = Number(btn.dataset.groupStart);
      const end = Number(btn.dataset.groupEnd);
      const curTag = btn.dataset.editGroupTag || '';
      const alreadySuspended =
        state.activePanel?.start === start && Boolean(state.activePanel?.suspendedTag);
      state.activePanel = alreadySuspended ? null : { start, end, suspendedTag: curTag };
      renderTagStep();
    });
  }

  for (const btn of tagLinesList.querySelectorAll('[data-clear-group-start]')) {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const start = Number(btn.dataset.clearGroupStart);
      const end = Number(btn.dataset.clearGroupEnd);
      clearGroupTag(start, end);
    });
  }

  for (const btn of tagLinesList.querySelectorAll('[data-cancel-panel]')) {
    btn.addEventListener('click', () => {
      state.activePanel = null;
      renderTagStep();
    });
  }

  for (const btn of tagLinesList.querySelectorAll('[data-pick-tag]')) {
    btn.addEventListener('click', () => {
      const start = Number(btn.dataset.groupStart);
      const end = Number(btn.dataset.groupEnd);
      setGroupTag(start, end, btn.dataset.pickTag);
    });
  }

  for (const form of tagLinesList.querySelectorAll('[data-manual-start]')) {
    const start = Number(form.dataset.manualStart);
    const end = Number(form.dataset.manualEnd);
    const input = form.querySelector(`[data-manual-input="${start}"]`);
    const pickerList = tagLinesList.querySelector(`[data-picker-list="${start}"]`);
    input?.addEventListener('input', () => {
      if (!pickerList) return;
      const q = normalizeTagName(input.value || '').toLowerCase();
      for (const chip of pickerList.querySelectorAll('[data-pick-tag]')) {
        const name = (chip.dataset.pickTag || '').toLowerCase();
        chip.classList.toggle('hidden', Boolean(q) && !name.includes(q));
      }
    });
    input?.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        state.activePanel = null;
        renderTagStep();
      }
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = normalizeTagName(input?.value || '');
      if (!val) {
        showToast('请输入标签名称');
        input?.focus();
        return;
      }
      setGroupTag(start, end, val);
    });
  }
}

function renderPublishedStep() {
  const res = state.publishedResult;
  if (!res) {
    state.step = 'compose';
    renderCurrentStep();
    return;
  }

  publishedTitleEl.textContent = res.updated ? '本批次已更新' : `已收进「${SITE_NAME}」`;
  publishedSubtitleEl.textContent =
    res.lineCount === res.entryCount
      ? `本次发表 ${res.entryCount} 条思考`
      : `共 ${res.lineCount} 行，按连续同标签合并为 ${res.entryCount} 条`;

  const inWeChat = isWeChatBrowser();
  const targetAttrs = inWeChat ? '' : ' target="_blank" rel="noopener noreferrer"';
  publishedEntriesEl.innerHTML = (res.entries || [])
    .map((entry) => {
      const href = `/nian/${encodeURIComponent(entry.tag)}`;
      const lineNote = entry.lineCount > 1 ? `${entry.lineCount} 段合并` : '1 段';
      return `
        <li class="published-entry-row">
          <a class="published-entry-link" href="${href}"${targetAttrs}># ${escapeHtml(entry.tag)}</a>
          <span class="published-entry-meta">${lineNote}</span>
        </li>
      `;
    })
    .join('');
}

let lastEditorSelection = { start: 0, end: 0 };
let caretFollowRaf = 0;

function syncEditorSyntaxHighlights() {
  if (state.step !== 'compose') {
    clearMarkdownSyntaxHighlights();
    return;
  }
  updateMarkdownSyntaxHighlights(noteInput, { includeDivider: true });
}

function scrollCaretIntoViewIfNeeded() {
  if (state.step !== 'compose' || document.activeElement !== noteInput) return;
  const caretRect = getPlainEditableCaretRect(noteInput);
  if (!caretRect) return;

  const topbarEl = document.getElementById('write-topbar');
  const topbarBottom = topbarEl ? topbarEl.getBoundingClientRect().bottom : 52;
  const toolbarRect = composeToolbar ? composeToolbar.getBoundingClientRect() : null;
  const vvHeight = window.visualViewport ? window.visualViewport.height : window.innerHeight;
  const toolbarHeight = toolbarRect && toolbarRect.height > 0 ? toolbarRect.height : 56;
  const toolbarTop =
    toolbarRect && toolbarRect.height > 0
      ? Math.min(toolbarRect.top, vvHeight - toolbarHeight)
      : vvHeight - toolbarHeight;

  const lineHeight = caretRect.height || 34;
  const bottomMargin = Math.max(24, lineHeight * 1.25);
  const topMargin = 18;

  const safeBottom = toolbarTop - bottomMargin;
  const safeTop = topbarBottom + topMargin;

  if (safeBottom <= safeTop) {
    const tightBottom = toolbarTop - 8;
    const tightTop = topbarBottom + 8;
    if (caretRect.bottom > tightBottom) {
      window.scrollBy({ top: Math.ceil(caretRect.bottom - tightBottom), behavior: 'auto' });
    } else if (caretRect.top < tightTop) {
      window.scrollBy({ top: Math.floor(caretRect.top - tightTop), behavior: 'auto' });
    }
    return;
  }

  if (caretRect.bottom > safeBottom) {
    window.scrollBy({ top: Math.ceil(caretRect.bottom - safeBottom), behavior: 'auto' });
  } else if (caretRect.top < safeTop) {
    window.scrollBy({ top: Math.floor(caretRect.top - safeTop), behavior: 'auto' });
  }
}

function scheduleCaretFollow() {
  if (caretFollowRaf) cancelAnimationFrame(caretFollowRaf);
  caretFollowRaf = requestAnimationFrame(() => {
    caretFollowRaf = 0;
    scrollCaretIntoViewIfNeeded();
  });
}

function captureEditorSelection() {
  if (document.activeElement !== noteInput) return null;
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || !noteInput.contains(sel.anchorNode)) return null;
  const offsets = getEditorSelectionOffsets();
  lastEditorSelection = offsets;
  return offsets;
}

function updateActiveFormatButtons() {
  const offsets = captureEditorSelection();
  if (!offsets) {
    for (const btn of fmtButtons) btn.classList.remove('is-active');
    return;
  }
  const active = findEnclosingMarkdownSpans(getEditorText(), offsets.start, offsets.end, {
    includeWholeLine: getStoredPrefs().emptyFormatMode === 'line',
  });
  for (const btn of fmtButtons) {
    const kind = btn.dataset.fmt;
    btn.classList.toggle('is-active', Boolean(active[kind]));
  }
}

function setEmojiPopoverOpen(open) {
  if (!emojiPopover || !emojiTrigger) return;
  emojiPopover.classList.toggle('hidden', !open);
  emojiTrigger.classList.toggle('is-active', open);
  emojiTrigger.setAttribute('aria-expanded', open ? 'true' : 'false');
}

let isInsertingEmoji = false;

function insertComposeEmoji(emojiChar) {
  const liveOffsets = captureEditorSelection();
  const fallback = liveOffsets || lastEditorSelection || getEditorSelectionOffsets();
  isInsertingEmoji = true;
  let res = null;
  try {
    res = insertPlainEditableText(noteInput, emojiChar, fallback);
  } finally {
    isInsertingEmoji = false;
  }
  if (!res) return;
  lastEditorSelection = { start: res.start, end: res.end };
  // Keep emoji popover open for consecutive emoji taps; closes on outside click or typing
  handleComposeTextChange(res.text);
}

function renderEmojiGrid() {
  if (!emojiGrid || !emojiTrigger) return;
  if (EMOJI_STYLE === 'off') {
    emojiTrigger.closest('.emoji-picker-anchor')?.classList.add('hidden');
    return;
  }
  emojiTrigger.closest('.emoji-picker-anchor')?.classList.remove('hidden');
  const slots = getUserEmojiList(state.user);
  emojiGrid.innerHTML = slots
    .map(
      (item) => `
      <button
        type="button"
        class="emoji-cell"
        data-insert-emoji="${escapeHtml(item.emoji)}"
        title="${escapeHtml(item.label)}"
        aria-label="${escapeHtml(item.label)}"
      >${renderEmojiVisualHtml(item, { className: 'emoji-picker-visual' })}</button>
    `
    )
    .join('');
}

function initEmojiPicker() {
  if (!emojiGrid || !emojiTrigger || !emojiPopover) return;
  renderEmojiGrid();

  emojiTrigger.addEventListener('mousedown', (e) => e.preventDefault());
  emojiTrigger.addEventListener('click', (e) => {
    e.stopPropagation();
    const willOpen = emojiPopover.classList.contains('hidden');
    setEmojiPopoverOpen(willOpen);
  });

  emojiPopover.addEventListener('mousedown', (e) => e.preventDefault());
  emojiGrid.addEventListener('click', (e) => {
    const btn = e.target?.closest?.('[data-insert-emoji]');
    if (!btn) return;
    insertComposeEmoji(btn.dataset.insertEmoji);
  });

  document.addEventListener('click', (e) => {
    if (
      !emojiPopover.classList.contains('hidden') &&
      !emojiPopover.contains(e.target) &&
      !emojiTrigger.contains(e.target)
    ) {
      setEmojiPopoverOpen(false);
    }
  });
}

function applyInlineFormat(kind) {
  const liveOffsets = captureEditorSelection();
  const fallback = liveOffsets || lastEditorSelection || getEditorSelectionOffsets();
  const res = toggleInlineMarkdownFormat(noteInput, kind, fallback);
  if (!res) return;
  lastEditorSelection = { start: res.start, end: res.end };
  handleComposeTextChange(res.text);
}

async function refreshServerSessionAndTags() {
  triggerBackgroundCacheRefresh();
  loadExistingTags();
  try {
    const res = await apiFetch('/nian/api/auth/me');
    state.multiUser = Boolean(res?.multiUser);
    if (res?.authenticated && res?.user) {
      if (state.user && state.user.id !== res.user.id) {
        writeLocalDraftSnapshot(state.draftCloud === 'synced');
        completeSignedInTransition(res);
        return;
      }
      state.user = res.user;
      setCachedUser(res.user);
      if (res.token) setStoredToken(res.token);
      applyAuthorTheme(res.user);
    } else if (res && res.authenticated === false) {
      // Session expired on server: keep draft safely in localStorage & prompt re-login
      saveDraft();
      setStoredToken('');
      setCachedUser(null);
      state.user = null;
      state.emailEnabled = Boolean(res.emailEnabled);
      state.loginAuthors = Array.isArray(res.authors) ? res.authors : [];
      state.registrationMode = res.registrationMode || 'closed';
      state.allowColorReuse = Boolean(res.allowColorReuse);
      state.usedColors = Array.isArray(res.usedColors) ? res.usedColors : [];
      syncRegisterEntryRow();
      if (res.needsSetup) {
        showSetupView();
      } else if (incomingInviteCode && state.registrationMode !== 'closed') {
        showRegisterView(incomingInviteCode);
      } else {
        showLoginView();
      }
      showToast('登录已过期，草稿已自动保存');
    }
  } catch {
    // Offline or flaky mobile network: keep working smoothly without losing draft
  }
}

function goToTagStep() {
  state.rawText = getEditorText();
  const nextLines = buildTaggedLinesFromText(state.rawText, state.lines);
  if (!nextLines.length) {
    showToast('先写点什么再进入下一步吧');
    noteInput.focus();
    return;
  }

  // If arrived from /nian/:tag pen-nib button, auto-tag ONLY the first merged group and leave the rest untagged
  if (state.presetTag) {
    const initialGroups = buildTagDisplayGroups(nextLines, state.autoMergeParagraphs);
    const firstGroup = initialGroups[0];
    if (firstGroup && !firstGroup.tag) {
      for (let i = firstGroup.start; i <= firstGroup.end; i++) {
        nextLines[i].tag = state.presetTag;
      }
    }
    state.presetTag = '';
  }

  state.frozenClearSnapshot = null;
  state.pendingCloudDraft = null;
  state.lines = nextLines;
  state.activePanel = null;
  state.expandedGroups.clear();
  state.missingIndices.clear();
  state.step = 'tag';
  saveDraft({ syncCloud: true, immediateCloud: true });
  renderCurrentStep();
  refreshServerSessionAndTags();
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function goBackToCompose() {
  state.activePanel = null;
  state.missingIndices.clear();
  state.step = 'compose';
  saveDraft({ syncCloud: true, immediateCloud: false });
  renderCurrentStep();
}

async function handlePublishBatch() {
  if (state.publishing) return;

  // Validate every single line has exactly one tag
  const missing = [];
  state.lines.forEach((line, idx) => {
    if (!line.tag) missing.push(idx);
  });

  if (missing.length) {
    state.missingIndices = new Set(missing);
    renderTagStep();
    focusFirstUntaggedGroup();
    showToast(`第 ${missing[0] + 1} 行还没有贴标签`);
    return;
  }

  state.publishing = true;
  publishBatchBtn.disabled = true;
  const isUpdate = Boolean(state.activeBatchId);
  if (isUpdate && !state.publishedResult?.hasLineIds && state.publishedResult?.entries?.length) {
    // Older drafts saved the published entries but did not copy their IDs to individual lines.
    const previous = state.publishedResult.entries.flatMap(entry =>
      String(entry.content || '').split(/\n+/).map(content => ({ content, tag: entry.tag, noteId: entry.id }))
    );
    const used = new Set();
    for (const line of state.lines) {
      const match = previous.findIndex((old, i) => !used.has(i) && old.content === line.content && old.tag === line.tag);
      if (match >= 0) {
        used.add(match);
        line.noteId = previous[match].noteId;
      }
    }
    if (state.lines.every(line => line.noteId)) state.publishedResult.hasLineIds = true;
  }
  publishBatchBtn.textContent = isUpdate ? '保存中…' : '发表中…';

  try {
    const url = isUpdate
      ? `/nian/api/batches/${encodeURIComponent(state.activeBatchId)}`
      : '/nian/api/batches';
    const method = isUpdate ? 'PUT' : 'POST';

    const data = await apiFetch(url, {
      method,
      body: {
        replyToNoteId: !isUpdate && state.replyToNoteId ? state.replyToNoteId : null,
        lines: state.lines.map((l, idx) => ({
          content: l.content,
          tag: l.tag,
          noteId: isUpdate && state.publishedResult?.hasLineIds ? (l.noteId ?? null) : undefined,
          splitBefore:
            idx > 0 && (l.sectionId ?? 0) !== (state.lines[idx - 1].sectionId ?? 0),
        })),
      },
    });

    state.activeBatchId = data.batchId;
    let offset = 0;
    for (const entry of data.entries || []) {
      for (let i = 0; i < entry.lineCount && offset < state.lines.length; i++, offset++) {
        state.lines[offset].noteId = entry.id;
      }
    }
    state.publishedResult = {
      batchId: data.batchId,
      lineCount: data.lineCount,
      entryCount: data.entryCount,
      entries: data.entries || [],
      updated: isUpdate,
      hasLineIds: true,
    };
    state.activePanel = null;
    state.missingIndices.clear();
    state.step = 'published';
    saveDraft({ syncCloud: true, immediateCloud: true });
    loadExistingTags();
    renderCurrentStep();
  } catch (err) {
    if (err.status === 401) {
      saveDraft({ syncCloud: false });
      setStoredToken('');
      setCachedUser(null);
      state.user = null;
      showLoginView();
      showToast('登录已过期，草稿已保存在本地', 3200);
    } else {
      showToast(err.message || '发表失败');
    }
  } finally {
    state.publishing = false;
    const hasUntagged = state.lines.some((l) => !l.tag);
    publishBatchBtn.disabled = hasUntagged || state.lines.length === 0;
    publishBatchBtn.textContent = state.activeBatchId ? '保存修改' : '发表';
  }
}

function handleReviseBatch() {
  if (!state.activeBatchId) return;
  state.step = 'compose';
  state.activePanel = null;
  state.missingIndices.clear();
  saveDraft({ syncCloud: true, immediateCloud: true });
  renderCurrentStep();
  noteInput.focus();
  refreshServerSessionAndTags();
}

function focusFirstUntaggedGroup() {
  const picker = tagLinesList.querySelector('[data-action="tag-panel"]');
  if (!picker) return;
  picker.focus({ preventScroll: true });
  picker.closest('[data-line-card]').scrollIntoView({
    block: 'center',
    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
  });
}

function closePublishedBatchState({ deleteCloud = true, keepalive = false } = {}) {
  state.activeBatchId = null;
  state.publishedResult = null;
  state.rawText = '';
  state.lines = [];
  state.presetTag = '';
  state.replyToNoteId = null;
  state.replyToNote = null;
  state.activePanel = null;
  state.expandedGroups.clear();
  state.missingIndices.clear();
  state.step = 'compose';
  setEditorText('');
  clearDraft({ deleteCloud, keepalive });
}

function handleCloseBatch() {
  // Permanently end this batch session — clear both local and cloud draft
  closePublishedBatchState({ deleteCloud: true });
  renderCurrentStep();
  noteInput.focus();
}

// Event listeners
typoTrigger.addEventListener('click', () => setTypoExpanded(true));
typoClose.addEventListener('click', () => setTypoExpanded(false));

for (const btn of fontButtons) {
  btn.addEventListener('click', () => {
    state.prefs = { ...state.prefs, font: btn.dataset.font };
    saveStoredPrefs(state.prefs);
    syncPrefsUI();
  });
}

sizeToggle.addEventListener('click', () => {
  const idx = SIZE_ORDER.indexOf(state.prefs.size);
  const next = SIZE_ORDER[(idx + 1) % SIZE_ORDER.length];
  state.prefs = { ...state.prefs, size: next };
  saveStoredPrefs(state.prefs);
  syncPrefsUI();
  flashSizeIcon();
});

themeToggle?.addEventListener('click', () => {
  const nextTheme = state.prefs.theme === 'dark' ? 'light' : 'dark';
  state.prefs = { ...state.prefs, theme: nextTheme };
  saveStoredPrefs(state.prefs);
  syncPrefsUI();
});

infoTrigger?.addEventListener('click', openInfoModal);
for (const closer of document.querySelectorAll('[data-close-info]')) {
  closer.addEventListener('click', closeInfoModal);
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (infoModal && !infoModal.classList.contains('hidden')) {
      closeInfoModal();
    }
    if (emojiPopover && !emojiPopover.classList.contains('hidden')) {
      setEmojiPopoverOpen(false);
    }
    if (onboardingModal && !onboardingModal.classList.contains('hidden')) {
      dismissOnboardingModal({ focusEditor: true });
    }
  }
});

for (const closer of document.querySelectorAll('[data-close-onboarding]')) {
  closer.addEventListener('click', () => dismissOnboardingModal({ focusEditor: true }));
}
onboardingStartBtn?.addEventListener('click', () => dismissOnboardingModal({ focusEditor: true }));
onboardingSettingsLink?.addEventListener('click', () => dismissOnboardingModal({ focusEditor: false }));

for (const btn of fmtButtons) {
  btn.addEventListener('mousedown', (e) => e.preventDefault());
  btn.addEventListener('click', () => {
    applyInlineFormat(btn.dataset.fmt);
  });
}

function handleComposeTextChange(nextText, { fromCompositionEnd = false } = {}) {
  const prevText = state.rawText || '';
  const prevCount = countNonWhitespaceChars(prevText);
  const nextCount = countNonWhitespaceChars(nextText);

  // Detect sudden mass clear (e.g. IME "clear input" or Select-All + Delete)
  if (
    !state.frozenClearSnapshot &&
    prevCount >= ACCIDENTAL_CLEAR_THRESHOLD &&
    nextCount === 0
  ) {
    state.frozenClearSnapshot = {
      rawText: prevText,
      lines: state.lines,
      activeBatchId: state.activeBatchId,
      publishedResult: state.publishedResult,
    };
    clearTimeout(cloudSyncTimer);
  } else if (state.frozenClearSnapshot && nextCount > UNDO_GRACE_MAX_CHARS) {
    // Grace window (first 5 new non-whitespace chars) exceeded on 6th char -> unfreeze & resume saving
    state.frozenClearSnapshot = null;
  }

  // Save new typing locally; the revision check protects the outstanding cloud draft.
  if (state.pendingCloudDraft && nextCount > 0) {
    state.pendingCloudDraft = null;
  }

  state.rawText = nextText;
  updateComposeStats();
  updateDraftUndoUI();
  updateDraftStatusUI();
  if (!isImeComposing || fromCompositionEnd) {
    updateActiveFormatButtons();
    syncEditorSyntaxHighlights();
    scheduleCaretFollow();
    saveDraft();
  }
}

let isImeComposing = false;

noteInput.addEventListener('compositionstart', () => {
  isImeComposing = true;
  setEmojiPopoverOpen(false);
});

noteInput.addEventListener('compositionend', () => {
  isImeComposing = false;
  handleComposeTextChange(getEditorText(), { fromCompositionEnd: true });
});

noteInput.addEventListener('input', () => {
  if (!isInsertingEmoji) {
    setEmojiPopoverOpen(false);
  }
  let nextText = getEditorText();
  if (!nextText.trim() && noteInput.innerHTML) {
    // Clear phantom trailing <br> left by WeChat WebView so placeholder reappears
    noteInput.innerHTML = '';
    nextText = '';
  }
  handleComposeTextChange(nextText);
});

noteInput.addEventListener('keyup', () => {
  if (!isImeComposing) {
    updateActiveFormatButtons();
    scheduleCaretFollow();
  }
});
noteInput.addEventListener('mouseup', updateActiveFormatButtons);
noteInput.addEventListener('focus', () => {
  updateActiveFormatButtons();
  scheduleCaretFollow();
});
noteInput.addEventListener('blur', () => {
  for (const btn of fmtButtons) btn.classList.remove('is-active');
});
document.addEventListener('selectionchange', () => {
  if (!isImeComposing && state.step === 'compose' && document.activeElement === noteInput) {
    updateActiveFormatButtons();
  }
});
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', () => {
    if (state.step === 'compose' && document.activeElement === noteInput) {
      scheduleCaretFollow();
    }
  });
}

// Ensure pasting rich HTML from WeChat/webpages always inserts clean plain text
noteInput.addEventListener('paste', (e) => {
  e.preventDefault();
  const text = (e.clipboardData || window.clipboardData)?.getData('text/plain') || '';
  if (!text) return;
  const clean = text.replace(/\r\n?/g, '\n');
  if (document.queryCommandSupported && document.queryCommandSupported('insertText')) {
    document.execCommand('insertText', false, clean);
  } else {
    const { start, end } = getEditorSelectionOffsets();
    const cur = getEditorText();
    noteInput.textContent = cur.slice(0, start) + clean + cur.slice(end);
    setEditorSelectionOffsets(start + clean.length, start + clean.length);
  }
  handleComposeTextChange(getEditorText());
});

// Silent auto-save on background / tab hide / page exit (like WeChat Moments)
function flushDraftOnLeave() {
  if (!state.user) return;
  // Preserve protected draft intact if accidental-clear freeze or cross-device cloud draft grace is active
  if (state.frozenClearSnapshot || state.pendingCloudDraft) return;
  if (state.step === 'compose') {
    state.rawText = getEditorText();
  }
  if (!hasDraftContent()) return;
  writeLocalDraftSnapshot(state.draftCloud === 'synced');
  if (state.draftCloud !== 'synced') {
    syncCloudDraft({ silent: true, keepalive: true });
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    flushDraftOnLeave();
  } else if (document.visibilityState === 'visible') {
    checkForAppUpdate();
    if (state.user && state.step === 'compose' && !hasDraftContent() && !state.pendingCloudDraft) {
      probeCloudDraftIfBlank();
    }
  }
});
window.addEventListener('online', () => {
  if (state.user && hasDraftContent() && state.draftCloud !== 'synced') scheduleCloudDraftSync(0);
});
window.addEventListener('pagehide', flushDraftOnLeave);
window.addEventListener('beforeunload', flushDraftOnLeave);

noteInput.addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey;
  if (!mod || e.altKey) return;
  const key = e.key.toLowerCase();
  const code = e.code;
  if (key === 'enter') {
    e.preventDefault();
    goToTagStep();
    return;
  }
  if (e.shiftKey) return;
  if (key === 'b' || code === 'KeyB') {
    e.preventDefault();
    applyInlineFormat('bold');
  } else if (key === 'i' || code === 'KeyI') {
    e.preventDefault();
    applyInlineFormat('italic');
  } else if (key === 'e' || code === 'KeyE') {
    e.preventDefault();
    applyInlineFormat('quote');
  }
});

function handleLeavePublishedScreen() {
  if (state.step !== 'published') return;
  closePublishedBatchState({ deleteCloud: true, keepalive: true });
}

topbarHomeLink?.addEventListener('click', handleLeavePublishedScreen);
authorBadge?.addEventListener('click', handleLeavePublishedScreen);
publishedHomeLink?.addEventListener('click', handleLeavePublishedScreen);
publishedEntriesEl?.addEventListener('click', (e) => {
  const link = e.target?.closest?.('a.published-entry-link');
  if (!link) return;
  // Same-tab navigation (e.g. inside WeChat WebView) leaves the confirmation page -> close batch cleanly
  if (link.target !== '_blank') {
    handleLeavePublishedScreen();
  }
});
window.addEventListener('pageshow', (e) => {
  if (e.persisted && state.user) {
    renderCurrentStep();
  }
});
draftStatusBtn.addEventListener('click', handleDraftStatusClick);
draftUndoBtn?.addEventListener('click', restoreFromFrozenClear);
updateAppBtn?.addEventListener('click', handleAppUpdate);
autoMergeSwitch?.addEventListener('change', () => {
  state.autoMergeParagraphs = autoMergeSwitch.checked;
  state.activePanel = null;
  state.expandedGroups.clear();
  state.missingIndices.clear();
  if (state.rawText) {
    state.lines = buildTaggedLinesFromText(state.rawText, state.lines);
  }
  saveDraft({ syncCloud: true, immediateCloud: false });
  renderTagStep();
});
toTagBtn.addEventListener('click', goToTagStep);
mergeSummaryEl.addEventListener('click', focusFirstUntaggedGroup);
stepBackBtn.addEventListener('click', goBackToCompose);
publishBatchBtn.addEventListener('click', handlePublishBatch);
reviseBatchBtn.addEventListener('click', handleReviseBatch);
closeBatchBtn.addEventListener('click', handleCloseBatch);

setupForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  setupError.textContent = '';

  const username = setupUsername.value.trim();
  const displayName = setupName.value.trim();
  const password = setupPassword.value;
  const password2 = setupPassword2.value;
  const color = state.setupColor || 'orange';

  if (password !== password2) {
    setupError.textContent = '两次输入的密码不一致';
    return;
  }

  setupSubmit.disabled = true;
  setupSubmit.textContent = '正在创建…';

  try {
    const res = await apiFetch('/nian/api/auth/setup', {
      method: 'POST',
      body: { username, displayName, password, color },
    });
    state.user = res.user;
    state.multiUser = false;
    setCachedUser(res.user);
    if (res.token) setStoredToken(res.token);
    setupPassword.value = '';
    setupPassword2.value = '';
    state.step = 'compose';
    renderCurrentStep();
    showToast('欢迎来到「念」');
  } catch (err) {
    setupError.textContent = err.message || '初始化失败';
  } finally {
    setupSubmit.disabled = false;
    setupSubmit.textContent = '创建并进入笔记本';
  }
});

let pendingEntryIntent = { incomingPresetTag: '', incomingReplyTo: null, wantsFreshPage: false };

function isPageReloadNavigation() {
  try {
    const entries = performance.getEntriesByType?.('navigation');
    if (entries && entries.length > 0) {
      return entries[0].type === 'reload';
    }
  } catch {
    // ignore
  }
  return false;
}

function applyEntryIntentAfterRestore() {
  const { incomingPresetTag, incomingReplyTo, wantsFreshPage } = pendingEntryIntent;
  pendingEntryIntent = { incomingPresetTag: '', incomingReplyTo: null, wantsFreshPage: false };

  // Keep the published confirmation screen ONLY on same-page manual reload;
  // any fresh open (pen-nib link, PWA icon, URL entry, returning from another page) opens a clean sheet.
  const shouldCloseFinishedBatch =
    state.step === 'published' && (wantsFreshPage || !isPageReloadNavigation());

  if (shouldCloseFinishedBatch) {
    closePublishedBatchState({ deleteCloud: true });
  }

  let keptDraftNotice = false;
  if (incomingReplyTo) {
    state.replyToNoteId = incomingReplyTo;
    state.replyToNote = null;
    if (state.step !== 'compose') {
      state.step = 'compose';
    }
    loadReplyTargetNote(incomingReplyTo);
    if (hasDraftContent()) {
      keptDraftNotice = true;
    }
  } else if (state.replyToNoteId && !state.replyToNote) {
    loadReplyTargetNote(state.replyToNoteId);
  }

  if (incomingPresetTag) {
    if (!hasDraftContent()) {
      state.presetTag = incomingPresetTag;
    } else if (state.step === 'compose' && !state.lines.some((l) => l.tag)) {
      state.presetTag = incomingPresetTag;
      keptDraftNotice = true;
    } else {
      keptDraftNotice = true;
    }
  }

  if (keptDraftNotice) {
    showToast('检测到未发表草稿，已为你保留', 2600);
  }
}

function completeSignedInTransition(res) {
  state.user = res.user;
  state.multiUser = Boolean(res.multiUser);
  setCachedUser(res.user);
  if (res.token) setStoredToken(res.token);
  renderEmojiGrid();
  loginPassword.value = '';
  if (otpCodeInput) otpCodeInput.value = '';
  if (!restoreDraft()) {
    state.step = 'compose';
  }
  applyEntryIntentAfterRestore();
  renderCurrentStep();
  if (res.needsOnboarding) {
    openOnboardingModal(res.user);
  }
  if (state.step === 'tag') {
    loadExistingTags();
  } else if (!hasDraftContent()) {
    probeCloudDraftIfBlank();
  }
}

loginModeToggle?.addEventListener('click', () => {
  state.loginMode = state.loginMode === 'otp' ? 'password' : 'otp';
  loginError.textContent = '';
  syncLoginModeUI();
  if (state.loginMode === 'otp') {
    otpCodeInput?.focus();
  } else {
    loginPassword.focus();
  }
});

otpSendBtn?.addEventListener('click', async () => {
  const author = getSelectedLoginAuthor();
  if (!author) return;
  loginError.textContent = '';
  otpSendBtn.disabled = true;
  otpSendBtn.textContent = '发送中…';
  try {
    const res = await apiFetch('/nian/api/auth/email-code/send', {
      method: 'POST',
      body: { userId: author.id },
    });
    startOtpCooldown(Number(res?.cooldownSeconds || 60));
    showToast('验证码已发送至你的预留邮箱，请查收', 3200);
    otpCodeInput?.focus();
  } catch (err) {
    if (err?.data?.waitSeconds) {
      startOtpCooldown(Number(err.data.waitSeconds));
    } else {
      otpSendBtn.disabled = false;
      otpSendBtn.textContent = '发送验证码';
    }
    loginError.textContent = err.message || '发送失败，请稍后重试';
  }
});

otpCodeInput?.addEventListener('input', () => {
  loginError.textContent = '';
  syncOtpBoxesUI();
});
otpCodeInput?.addEventListener('focus', syncOtpBoxesUI);
otpCodeInput?.addEventListener('blur', syncOtpBoxesUI);

otpForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const author = getSelectedLoginAuthor();
  if (!author) return;
  loginError.textContent = '';
  const code = (otpCodeInput?.value || '').replace(/\D/g, '').slice(0, 6);
  if (!/^\d{6}$/.test(code)) {
    loginError.textContent = '请输入 6 位数字验证码';
    otpCodeInput?.focus();
    return;
  }

  otpSubmit.dataset.busy = '1';
  otpSubmit.disabled = true;
  otpSubmit.textContent = '验证中…';
  try {
    const res = await apiFetch('/nian/api/auth/email-code/verify', {
      method: 'POST',
      body: { userId: author.id, code },
    });
    completeSignedInTransition(res);
  } catch (err) {
    loginError.textContent = err.message || '验证码无效或已过期';
  } finally {
    delete otpSubmit.dataset.busy;
    otpSubmit.textContent = '验证并进入笔记本';
    syncOtpBoxesUI();
  }
});

loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  loginError.textContent = '';
  loginSubmit.disabled = true;
  loginSubmit.textContent = '正在进入…';

  const selectedAuthor = getSelectedLoginAuthor();
  const payload = selectedAuthor
    ? { userId: selectedAuthor.id, password: loginPassword.value }
    : { username: loginUsername.value.trim(), password: loginPassword.value };

  try {
    const res = await apiFetch('/nian/api/auth/login', {
      method: 'POST',
      body: payload,
    });
    completeSignedInTransition(res);
  } catch (err) {
    loginError.textContent = err.message || '登录失败';
  } finally {
    loginSubmit.disabled = false;
    loginSubmit.textContent = '进入笔记本';
  }
});

let registerColor = 'orange';
let incomingInviteCode = '';

function syncRegisterEntryRow() {
  if (!loginRegisterRow || !openRegisterBtn) return;
  const mode = state.registrationMode || 'closed';
  if (mode === 'closed') {
    loginRegisterRow.classList.add('hidden');
    return;
  }
  loginRegisterRow.classList.remove('hidden');
  openRegisterBtn.textContent = mode === 'invite' ? '收到邀请码？注册加入' : '没有账号？注册新作者';
}

function showRegisterView(prefillCode = '') {
  hideAllViews();
  topbarHomeLink.classList.remove('hidden');
  themeToggle?.classList.remove('hidden');
  authorBadge.classList.add('hidden');
  registerView?.classList.remove('hidden');
  if (registerTitle) registerTitle.textContent = `加入「${SITE_NAME}」`;
  if (registerError) registerError.textContent = '';

  const isInvite = state.registrationMode === 'invite';
  registerInviteField?.classList.toggle('hidden', !isInvite);
  if (registerInviteCodeInput) {
    registerInviteCodeInput.required = isInvite;
    if (prefillCode) registerInviteCodeInput.value = prefillCode;
  }
  if (registerInviteStatus) {
    if (isInvite && prefillCode) {
      registerInviteStatus.textContent = `已填入邀请码：${prefillCode}`;
      registerInviteStatus.classList.remove('hidden');
    } else {
      registerInviteStatus.classList.add('hidden');
    }
  }

  const disabledColors = state.allowColorReuse ? [] : state.usedColors || [];
  const takenColorSet = new Set(disabledColors);
  registerColor = pickFirstAvailableColor(takenColorSet) || 'orange';
  if (registerColorPicker) {
    renderColorPicker(registerColorPicker, {
      selected: registerColor,
      takenIds: takenColorSet,
      onChange: (c) => {
        registerColor = c;
      },
    });
  }
  (isInvite && !registerInviteCodeInput?.value ? registerInviteCodeInput : registerUsername)?.focus();
}

openRegisterBtn?.addEventListener('click', () => {
  showRegisterView(incomingInviteCode);
});

backToLoginBtn?.addEventListener('click', () => {
  showLoginView();
});

registerForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (registerError) registerError.textContent = '';
  const username = registerUsername?.value.trim() || '';
  const displayName = registerName?.value.trim() || '';
  const password = registerPassword?.value || '';
  const password2 = registerPassword2?.value || '';
  const email = registerEmail?.value.trim() || '';
  const inviteCode = registerInviteCodeInput?.value.trim().toUpperCase() || '';

  if (password !== password2) {
    if (registerError) registerError.textContent = '两次输入的密码不一致';
    return;
  }
  if (registerSubmit) {
    registerSubmit.disabled = true;
    registerSubmit.textContent = '正在创建…';
  }
  try {
    const res = await apiFetch('/nian/api/auth/register', {
      method: 'POST',
      body: { username, displayName, password, color: registerColor, email, inviteCode },
    });
    completeSignedInTransition(res);
  } catch (err) {
    if (registerError) registerError.textContent = err.message || '注册失败';
  } finally {
    if (registerSubmit) {
      registerSubmit.disabled = false;
      registerSubmit.textContent = '完成注册并进入笔记本';
    }
  }
});

async function init() {
  // Capture pen-nib / reply / invite entry intent before cleaning URL
  const urlParams = new URLSearchParams(window.location.search);
  const incomingPresetTag = normalizeTagName(urlParams.get('presetTag') || '');
  const rawReplyTo = Number(urlParams.get('replyTo'));
  const incomingReplyTo = Number.isInteger(rawReplyTo) && rawReplyTo > 0 ? rawReplyTo : null;
  incomingInviteCode = (urlParams.get('invite') || '').trim().toUpperCase();
  const wantsFreshPage =
    urlParams.get('new') === '1' || Boolean(incomingPresetTag) || Boolean(incomingReplyTo);
  pendingEntryIntent = { incomingPresetTag, incomingReplyTo, wantsFreshPage };
  if (
    urlParams.has('presetTag') ||
    urlParams.has('new') ||
    urlParams.has('replyTo') ||
    urlParams.has('invite')
  ) {
    try {
      window.history.replaceState({}, '', '/nian/write/');
    } catch {
      // ignore
    }
  }

  initWeChatRuntime({ lockFontSize: true, keyboardFix: true });
  ensurePlainTextEditable(noteInput);
  initEmojiPicker();
  syncPrefsUI();
  const writeTitle = SITE_CONFIG.writeTitle || '写';
  updateShareMeta({
    title: `${writeTitle} · ${SITE_NAME}`,
    docTitle: writeTitle,
    description: SITE_CONFIG.writeDescription || `随时落笔的一页空白圆点纸 · ${SITE_NAME}`,
    url: `${window.location.origin}/nian/write/`,
  });
  registerServiceWorker();
  checkForAppUpdate({ force: true });

  // Zero-network instant open when already logged in locally
  const cachedUser = getCachedUser();
  const token = getStoredToken();
  if (cachedUser && token) {
    state.user = cachedUser;
    renderEmojiGrid();
    if (!restoreDraft()) {
      state.step = 'compose';
    }
    applyEntryIntentAfterRestore();
    renderCurrentStep();
    if (state.step === 'tag') {
      loadExistingTags();
    } else if (!hasDraftContent()) {
      probeCloudDraftIfBlank();
    }
    if (incomingInviteCode) {
      showToast('当前已登录，如需使用邀请码注册新账号请先退出登录', 3200);
    }
    return;
  }

  // First-time launch / logged-out state: check server auth/setup status
  try {
    const res = await apiFetch('/nian/api/auth/me');
    state.multiUser = Boolean(res?.multiUser);
    state.emailEnabled = Boolean(res?.emailEnabled);
    state.loginAuthors = Array.isArray(res?.authors) ? res.authors : [];
    state.registrationMode = res?.registrationMode || 'closed';
    state.allowColorReuse = Boolean(res?.allowColorReuse);
    state.usedColors = Array.isArray(res?.usedColors) ? res.usedColors : [];
    syncRegisterEntryRow();
    if (res?.authenticated && res?.user) {
      completeSignedInTransition(res);
    } else if (res?.needsSetup) {
      showSetupView();
    } else if (incomingInviteCode && state.registrationMode !== 'closed') {
      showRegisterView(incomingInviteCode);
    } else {
      showLoginView();
      if (incomingInviteCode && state.registrationMode === 'closed') {
        showToast('当前站点未开启邀请注册，请联系管理员', 3200);
      }
    }
  } catch {
    showLoginView();
  }
}

init();

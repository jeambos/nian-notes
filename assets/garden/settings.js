import {
  applyAuthorAccent,
  getAuthorColor,
  pickFirstAvailableColor,
  renderColorPicker,
} from './colors.js';
import {
  apiFetch,
  applyFontPrefs,
  escapeHtml,
  formatTimestamp,
  getCachedUser,
  getStoredPrefs,
  getStoredToken,
  lockLocalSession,
  saveStoredPrefs,
  setCachedUser,
  setStoredToken,
} from './markdown.js';
import { SITE_TZ_OFFSET_MS } from './site-config.js';
import { initAdminSiteControls, initPersonalExtensions } from './settings-admin.js';
import { initWeChatRuntime, isWeChatBrowser } from './wechat.js';

const settingsApp = document.getElementById('settings-app');
const settingsLoading = document.getElementById('settings-loading');
const settingsTabsNav = document.getElementById('settings-tabs');
const personalPanel = document.getElementById('settings-panel-personal');
const adminPanel = document.getElementById('settings-panel-admin');
const accountDot = document.getElementById('account-dot');
const accountMetaText = document.getElementById('account-meta-text');

const profileEditToggle = document.getElementById('profile-edit-toggle');
const profileEditDrawer = document.getElementById('profile-edit-drawer');
const profileEditCancel = document.getElementById('profile-edit-cancel');
const profileForm = document.getElementById('profile-form');
const profileName = document.getElementById('profile-name');
const profileColorPicker = document.getElementById('profile-color-picker');
const profileColorActions = document.getElementById('profile-color-actions');
const profileColorMsg = document.getElementById('profile-color-msg');
const profileColorReset = document.getElementById('profile-color-reset');
const profileColorSave = document.getElementById('profile-color-save');
const profileSave = document.getElementById('profile-save');
const profileMsg = document.getElementById('profile-msg');

const sigPreview = document.getElementById('sig-preview');
const sigPreviewDot = document.getElementById('sig-preview-dot');
const sigPreviewName = document.getElementById('sig-preview-name');
const sigPreviewTime = document.getElementById('sig-preview-time');
const previewThemeToggle = document.getElementById('preview-theme-toggle');
const prefIsolationToggle = document.getElementById('pref-isolation-toggle');
const prefIndentToggle = document.getElementById('pref-indent-toggle');
const prefEmptyFormatGroup = document.getElementById('pref-empty-format-mode');

const pwDrawerToggle = document.getElementById('pw-drawer-toggle');
const pwDrawer = document.getElementById('pw-drawer');
const passwordForm = document.getElementById('password-form');
const pwCardDesc = document.getElementById('pw-card-desc');
const pwCurrentGroup = document.getElementById('pw-current-group');
const pwCurrent = document.getElementById('pw-current');
const pwNew = document.getElementById('pw-new');
const pwConfirm = document.getElementById('pw-confirm');
const pwSave = document.getElementById('pw-save');
const pwMsg = document.getElementById('pw-msg');

const exportDesc = document.getElementById('export-desc');
const exportMdBtn = document.getElementById('export-md-btn');
const exportJsonBtn = document.getElementById('export-json-btn');
const logoutBtn = document.getElementById('logout-btn');
const exportModal = document.getElementById('export-modal');
const exportModalTitle = document.getElementById('export-modal-title');
const exportModalText = document.getElementById('export-modal-text');
const exportCopyBtn = document.getElementById('export-copy-btn');

const authorsSection = document.getElementById('authors-section');
const authorsList = document.getElementById('authors-list');
const addAuthorToggle = document.getElementById('add-author-toggle');
const addAuthorDrawer = document.getElementById('add-author-drawer');
const addAuthorForm = document.getElementById('add-author-form');
const newUserUsername = document.getElementById('new-user-username');
const newUserName = document.getElementById('new-user-name');
const newUserPw = document.getElementById('new-user-pw');
const newUserEmail = document.getElementById('new-user-email');
const newUserColorPicker = document.getElementById('new-user-color-picker');
const addAuthorBtn = document.getElementById('add-author-btn');
const addAuthorMsg = document.getElementById('add-author-msg');
const testEmailToggle = document.getElementById('test-email-toggle');
const testEmailDrawer = document.getElementById('test-email-drawer');
const testEmailForm = document.getElementById('test-email-form');
const testEmailStatus = document.getElementById('test-email-status');
const testEmailInput = document.getElementById('test-email-input');
const testEmailBtn = document.getElementById('test-email-btn');
const testEmailMsg = document.getElementById('test-email-msg');

const digestSection = document.getElementById('digest-section');
const digestStatusDot = document.getElementById('digest-status-dot');
const digestAutoTitle = document.getElementById('digest-auto-title');
const digestScheduleBanner = document.getElementById('digest-schedule-banner');
const digestConfigToggle = document.getElementById('digest-config-toggle');
const digestConfigDrawer = document.getElementById('digest-config-drawer');
const digestConfigForm = document.getElementById('digest-config-form');
const digestScheduleWeekday = document.getElementById('digest-schedule-weekday');
const digestScheduleHour = document.getElementById('digest-schedule-hour');
const digestAutoToggle = document.getElementById('digest-auto-toggle');
const digestAuthorRecipients = document.getElementById('digest-author-recipients');
const digestExtraRecipients = document.getElementById('digest-extra-recipients');
const digestConfigMsg = document.getElementById('digest-config-msg');
const digestConfigSave = document.getElementById('digest-config-save');
const dailyDigestStatusDot = document.getElementById('daily-digest-status-dot');
const dailyDigestAutoTitle = document.getElementById('daily-digest-auto-title');
const dailyDigestScheduleBanner = document.getElementById('daily-digest-schedule-banner');
const dailyDigestConfigToggle = document.getElementById('daily-digest-config-toggle');
const dailyDigestConfigDrawer = document.getElementById('daily-digest-config-drawer');
const dailyDigestConfigForm = document.getElementById('daily-digest-config-form');
const dailyDigestScheduleHour = document.getElementById('daily-digest-schedule-hour');
const dailyDigestAutoToggle = document.getElementById('daily-digest-auto-toggle');
const dailyDigestAuthorRecipients = document.getElementById('daily-digest-author-recipients');
const dailyDigestExtraRecipients = document.getElementById('daily-digest-extra-recipients');
const dailyDigestConfigMsg = document.getElementById('daily-digest-config-msg');
const dailyDigestConfigSave = document.getElementById('daily-digest-config-save');
const digestManualToggle = document.getElementById('digest-manual-toggle');
const digestManualDrawer = document.getElementById('digest-manual-drawer');
const digestStartDate = document.getElementById('digest-start-date');
const digestEndDate = document.getElementById('digest-end-date');
const digestManualMoreToggle = document.getElementById('digest-manual-more-toggle');
const digestManualMoreDrawer = document.getElementById('digest-manual-more-drawer');
const digestCustomNote = document.getElementById('digest-custom-note');
const digestManualRecipients = document.getElementById('digest-manual-recipients');
const digestManualMsg = document.getElementById('digest-manual-msg');
const digestPreviewBtn = document.getElementById('digest-preview-btn');
const digestSendBtn = document.getElementById('digest-send-btn');
const digestPreviewBox = document.getElementById('digest-preview-box');
const digestPreviewSubject = document.getElementById('digest-preview-subject');
const digestPreviewStats = document.getElementById('digest-preview-stats');
const digestPreviewFrame = document.getElementById('digest-preview-frame');
const digestPreviewText = document.getElementById('digest-preview-text');
const digestCopyTextBtn = document.getElementById('digest-copy-text-btn');
const digestPreviewClose = document.getElementById('digest-preview-close');
const digestHistoryToggle = document.getElementById('digest-history-toggle');
const digestHistoryDrawer = document.getElementById('digest-history-drawer');
const digestHistoryCount = document.getElementById('digest-history-count');
const digestHistoryList = document.getElementById('digest-history-list');

const toastEl = document.getElementById('toast');

let currentUser = null;
let allUsers = [];
let emailEnabled = false;
let allowColorReuse = false;
let adminDataLoaded = false;
let adminSiteCtrlRef = null;
let canSetPasswordDirectly = false;
let selectedProfileColor = 'orange';
let selectedNewUserColor = 'blue';
let activeSettingsTab = 'personal';
let editingEmailUserId = null;
let toastTimer = null;
let digestState = {
  loaded: false,
  config: null,
  dailyConfig: null,
  authors: [],
  resolvedRecipients: [],
  dailyResolvedRecipients: [],
  nextScheduled: null,
  dailyNextScheduled: null,
  history: [],
  preview: null,
  previewMode: 'html',
  sendArmedUntil: 0,
};

function showToast(msg, duration = 2200) {
  toastEl.textContent = msg;
  toastEl.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('is-visible'), Number(duration) || 2200);
}

function setMsg(el, text, isError = false) {
  if (!el) return;
  el.textContent = text;
  el.classList.toggle('is-error', isError);
}

function setDrawerOpen(btn, drawer, open, { closedLabel, openLabel } = {}) {
  if (!drawer) return;
  drawer.classList.toggle('hidden', !open);
  if (btn) {
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    const lbl = btn.querySelector('.disclosure-pill-label');
    if (lbl && closedLabel && openLabel) {
      lbl.textContent = open ? openLabel : closedLabel;
    }
  }
}

function bindDrawerToggle(btn, drawer, labels = {}) {
  if (!btn || !drawer) return;
  btn.addEventListener('click', () => {
    const isOpen = !drawer.classList.contains('hidden');
    setDrawerOpen(btn, drawer, !isOpen, labels);
  });
}

function ensureAdminTabDataLoaded() {
  if (adminDataLoaded || currentUser?.role !== 'admin') return;
  adminDataLoaded = true;
  Promise.all([loadDigestAdminPanel(), adminSiteCtrlRef?.load?.()]).catch(() => {});
}

function switchSettingsTab(tab) {
  const isAdmin = currentUser?.role === 'admin';
  const next = isAdmin && tab === 'admin' ? 'admin' : 'personal';
  activeSettingsTab = next;
  personalPanel?.classList.toggle('hidden', next !== 'personal');
  adminPanel?.classList.toggle('hidden', next !== 'admin');
  if (settingsTabsNav) {
    for (const btn of settingsTabsNav.querySelectorAll('[data-settings-tab]')) {
      const active = btn.dataset.settingsTab === next;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    }
  }
  if (next === 'admin') {
    ensureAdminTabDataLoaded();
  }
}

bindDrawerToggle(profileEditToggle, profileEditDrawer, { closedLabel: '改昵称', openLabel: '收起' });
profileEditCancel?.addEventListener('click', () => {
  setDrawerOpen(profileEditToggle, profileEditDrawer, false, { closedLabel: '改昵称', openLabel: '收起' });
});
bindDrawerToggle(pwDrawerToggle, pwDrawer, { closedLabel: '修改', openLabel: '收起' });
bindDrawerToggle(digestConfigToggle, digestConfigDrawer, { closedLabel: '详细设置', openLabel: '收起' });
bindDrawerToggle(dailyDigestConfigToggle, dailyDigestConfigDrawer, { closedLabel: '详细设置', openLabel: '收起' });
bindDrawerToggle(digestManualToggle, digestManualDrawer);
bindDrawerToggle(digestManualMoreToggle, digestManualMoreDrawer);
bindDrawerToggle(digestHistoryToggle, digestHistoryDrawer);
bindDrawerToggle(addAuthorToggle, addAuthorDrawer);
bindDrawerToggle(testEmailToggle, testEmailDrawer);

function populateHourSelect(selectEl, defaultHour) {
  if (!selectEl || selectEl.options.length) return;
  for (let h = 0; h < 24; h++) {
    const opt = document.createElement('option');
    opt.value = String(h);
    opt.textContent = `${String(h).padStart(2, '0')}:00`;
    if (h === defaultHour) opt.selected = true;
    selectEl.appendChild(opt);
  }
}

populateHourSelect(digestScheduleHour, 10);
populateHourSelect(dailyDigestScheduleHour, 9);

if (settingsTabsNav) {
  for (const btn of settingsTabsNav.querySelectorAll('[data-settings-tab]')) {
    btn.addEventListener('click', () => {
      switchSettingsTab(btn.dataset.settingsTab);
    });
  }
}

function syncAccountHeader() {
  if (!currentUser) return;
  const c = getAuthorColor(currentUser.color);
  if (accountDot) accountDot.style.background = c.dot;
  if (accountMetaText) {
    const roleLabel = currentUser.role === 'admin' ? '管理员' : '作者';
    accountMetaText.textContent = `@${currentUser.username} · ${roleLabel}`;
  }
}

function syncPreviewThemeButton() {
  if (!previewThemeToggle) return;
  const isDark = document.documentElement.dataset.theme === 'dark';
  previewThemeToggle.title = isDark ? '切换日间模式' : '切换夜间模式';
  previewThemeToggle.setAttribute('aria-label', isDark ? '切换日间模式' : '切换夜间模式');
}

function updateSignaturePreview() {
  const name = profileName.value.trim() || '昵称';
  const c = getAuthorColor(selectedProfileColor);
  const isDark = document.documentElement.dataset.theme === 'dark';
  sigPreviewName.textContent = name;
  sigPreviewTime.textContent = formatTimestamp(Date.now());
  sigPreview.style.color = isDark ? c.darkText : c.text;
  sigPreviewDot.style.background = c.dot;
  syncPreviewThemeButton();
}

previewThemeToggle?.addEventListener('click', () => {
  const prefs = getStoredPrefs();
  const nextTheme = prefs.theme === 'dark' ? 'light' : 'dark';
  const next = { ...prefs, theme: nextTheme };
  saveStoredPrefs(next);
  applyFontPrefs(next);
  if (currentUser) applyAuthorAccent(currentUser.color);
  updateSignaturePreview();
  // Refresh admin author list text colors for light/dark contrast
  if (currentUser?.role === 'admin' && allUsers.length) {
    renderAuthorsList();
  }
});

function syncProfileColorActions() {
  if (!profileColorActions || !currentUser) return;
  const dirty = selectedProfileColor !== (currentUser.color || 'orange');
  profileColorActions.classList.toggle('hidden', !dirty);
  if (!dirty) setMsg(profileColorMsg, '');
}

function renderAllColorPickers() {
  // Colors taken by OTHER authors are disabled in own profile picker unless allowColorReuse (maxUsers > 12) is enabled
  const takenByOthers = allowColorReuse
    ? new Set()
    : new Set(allUsers.filter((u) => u.id !== currentUser?.id).map((u) => u.color));
  renderColorPicker(profileColorPicker, {
    selected: selectedProfileColor,
    takenIds: takenByOthers,
    onChange: (nextColor) => {
      selectedProfileColor = nextColor;
      updateSignaturePreview();
      syncProfileColorActions();
    },
  });
  syncProfileColorActions();

  // Colors taken by ANY existing author are disabled in add-author picker unless allowColorReuse is enabled
  if (currentUser?.role === 'admin') {
    const takenByAll = allowColorReuse ? new Set() : new Set(allUsers.map((u) => u.color));
    if (!selectedNewUserColor || takenByAll.has(selectedNewUserColor)) {
      selectedNewUserColor = pickFirstAvailableColor(takenByAll, 'blue');
    }
    renderColorPicker(newUserColorPicker, {
      selected: selectedNewUserColor,
      takenIds: takenByAll,
      onChange: (nextColor) => {
        selectedNewUserColor = nextColor;
      },
    });
    addAuthorBtn.disabled = !selectedNewUserColor;
  }
}

profileName.addEventListener('input', updateSignaturePreview);

function syncPasswordFormMode() {
  if (pwCurrentGroup) {
    pwCurrentGroup.classList.toggle('hidden', canSetPasswordDirectly);
  }
  if (pwCurrent) {
    pwCurrent.required = !canSetPasswordDirectly;
  }
  if (pwCardDesc) {
    pwCardDesc.textContent = canSetPasswordDirectly
      ? '你刚通过一次性邮箱验证码登录，可直接设置自己的专属登录密码'
      : '密码经加盐哈希加密保存，更新后保持当前登录状态';
  }
  // Auto-open password drawer ONLY when user needs to set their initial password via OTP
  if (canSetPasswordDirectly) {
    setDrawerOpen(pwDrawerToggle, pwDrawer, true, { closedLabel: '修改', openLabel: '收起' });
  }
}

function maskEmailBrief(email) {
  const clean = String(email || '').trim();
  if (!clean) return '未设邮箱';
  const at = clean.indexOf('@');
  if (at <= 1) return clean;
  return `${clean[0]}***${clean.slice(at)}`;
}

let tempPwByUserId = {};
let confirmingRemoveUserId = null;

function renderAuthorsList() {
  if (currentUser?.role !== 'admin') return;
  authorsList.innerHTML = allUsers
    .map((u) => {
      const c = getAuthorColor(u.color);
      const isDark = document.documentElement.dataset.theme === 'dark';
      const roleTag = u.role === 'admin' ? '管理员' : '作者';
      const isSelfOrAdmin = u.id === currentUser?.id || u.role === 'admin';
      const isEditing = editingEmailUserId === u.id;
      const isConfirmingRemove = confirmingRemoveUserId === u.id;
      const emailSummary = maskEmailBrief(u.email);
      const tempPw = tempPwByUserId[u.id] || '';
      return `
        <li class="author-row author-row--compact">
          <div class="author-row-top">
            <span class="author-row-main" style="color: ${isDark ? c.darkText : c.text};">
              <span class="sig-preview-dot" style="background: ${c.dot};"></span>
              <span>${escapeHtml(u.displayName)}</span>
              <span class="author-row-meta">@${escapeHtml(u.username)} · ${roleTag}</span>
              ${u.disabled ? '<span class="author-disabled-badge">已停用</span>' : ''}
            </span>
            <span class="author-row-right">
              <span class="author-email-status" title="${escapeHtml(u.email || '未设邮箱')}">${escapeHtml(emailSummary)}</span>
              <button
                type="button"
                class="author-email-edit-btn ${isEditing ? 'is-open' : ''}"
                data-toggle-email-user="${escapeHtml(u.id)}"
              >${isEditing ? '收起' : u.email ? '改邮箱' : '设邮箱'}</button>
            </span>
          </div>
          ${
            !isSelfOrAdmin
              ? `<div class="author-admin-actions">
                  <button type="button" class="author-email-edit-btn" data-reset-pw-user="${escapeHtml(u.id)}">重置密码</button>
                  <button type="button" class="author-email-edit-btn" data-toggle-disable-user="${escapeHtml(u.id)}" data-next-disabled="${u.disabled ? '0' : '1'}">${u.disabled ? '重新启用' : '停用账号'}</button>
                  <button type="button" class="author-email-edit-btn is-danger" data-ask-remove-user="${escapeHtml(u.id)}">${isConfirmingRemove ? '取消移除' : '移除'}</button>
                </div>`
              : ''
          }
          ${
            tempPw
              ? `<div class="author-temp-pw-box">
                  <span>临时密码：<code>${escapeHtml(tempPw)}</code></span>
                  <button type="button" class="author-email-edit-btn" data-copy-temp-pw="${escapeHtml(tempPw)}">复制</button>
                </div>`
              : ''
          }
          ${
            isConfirmingRemove
              ? `<div class="author-admin-actions">
                  <span style="color:var(--ink-secondary);">请选择移除方式：</span>
                  <button type="button" class="author-email-edit-btn" data-confirm-remove-user="${escapeHtml(u.id)}" data-delete-notes="0">保留历史笔记仅移除登录</button>
                  <button type="button" class="author-email-edit-btn is-danger" data-confirm-remove-user="${escapeHtml(u.id)}" data-delete-notes="1">连同笔记永久删除</button>
                </div>`
              : ''
          }
          ${
            isEditing
              ? `<form class="author-email-form" data-email-user="${escapeHtml(u.id)}" autocomplete="off">
                   <input
                     class="author-email-input"
                     type="email"
                     maxlength="120"
                     value="${escapeHtml(u.email || '')}"
                     placeholder="预留登录邮箱（留空则清除）"
                   />
                   <button type="submit" class="btn-secondary author-email-save">保存</button>
                 </form>`
              : ''
          }
        </li>
      `;
    })
    .join('');

  for (const btn of authorsList.querySelectorAll('[data-toggle-email-user]')) {
    btn.addEventListener('click', () => {
      const uid = btn.dataset.toggleEmailUser || '';
      editingEmailUserId = editingEmailUserId === uid ? null : uid;
      renderAuthorsList();
      if (editingEmailUserId) {
        authorsList.querySelector('.author-email-input')?.focus();
      }
    });
  }

  for (const btn of authorsList.querySelectorAll('[data-reset-pw-user]')) {
    btn.addEventListener('click', async () => {
      const uid = btn.dataset.resetPwUser || '';
      btn.disabled = true;
      try {
        const res = await apiFetch('/nian/api/users', {
          method: 'PATCH',
          body: { userId: uid, action: 'reset_password' },
        });
        tempPwByUserId[uid] = res.tempPassword || '';
        renderAuthorsList();
        showToast('已生成新的临时密码，旧登录态已失效');
      } catch (err) {
        showToast(err?.message || '重置密码失败');
        btn.disabled = false;
      }
    });
  }

  for (const btn of authorsList.querySelectorAll('[data-copy-temp-pw]')) {
    btn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(btn.dataset.copyTempPw || '');
        showToast('临时密码已复制');
      } catch {
        showToast('请手动复制临时密码');
      }
    });
  }

  for (const btn of authorsList.querySelectorAll('[data-toggle-disable-user]')) {
    btn.addEventListener('click', async () => {
      const uid = btn.dataset.toggleDisableUser || '';
      const disabled = btn.dataset.nextDisabled === '1';
      btn.disabled = true;
      try {
        await apiFetch('/nian/api/users', {
          method: 'PATCH',
          body: { userId: uid, action: 'set_disabled', disabled },
        });
        const target = allUsers.find((u) => u.id === uid);
        if (target) target.disabled = disabled;
        renderAuthorsList();
        showToast(disabled ? '已停用该作者账号' : '已重新启用该作者账号');
      } catch (err) {
        showToast(err?.message || '更新账号状态失败');
        btn.disabled = false;
      }
    });
  }

  for (const btn of authorsList.querySelectorAll('[data-ask-remove-user]')) {
    btn.addEventListener('click', () => {
      const uid = btn.dataset.askRemoveUser || '';
      confirmingRemoveUserId = confirmingRemoveUserId === uid ? null : uid;
      renderAuthorsList();
    });
  }

  for (const btn of authorsList.querySelectorAll('[data-confirm-remove-user]')) {
    btn.addEventListener('click', async () => {
      const uid = btn.dataset.confirmRemoveUser || '';
      const deleteNotes = btn.dataset.deleteNotes === '1' ? '1' : '0';
      btn.disabled = true;
      try {
        await apiFetch(`/nian/api/users?userId=${encodeURIComponent(uid)}&deleteNotes=${deleteNotes}`, {
          method: 'DELETE',
        });
        confirmingRemoveUserId = null;
        delete tempPwByUserId[uid];
        await loadUsersAndPickers();
        showToast(deleteNotes === '1' ? '已移除作者并清除其笔记' : '已移除作者登录权限，历史笔记已保留');
      } catch (err) {
        showToast(err?.message || '移除作者失败');
        btn.disabled = false;
      }
    });
  }

  for (const form of authorsList.querySelectorAll('[data-email-user]')) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const userId = form.dataset.emailUser || '';
      const input = form.querySelector('.author-email-input');
      const btn = form.querySelector('.author-email-save');
      const email = (input?.value || '').trim();
      if (btn) {
        btn.disabled = true;
        btn.textContent = '保存中…';
      }
      try {
        const res = await apiFetch('/nian/api/users', {
          method: 'PUT',
          body: { userId, email },
        });
        const target = allUsers.find((u) => u.id === userId);
        if (target) target.email = res.email || '';
        editingEmailUserId = null;
        renderAuthorsList();
        showToast(res.email ? '预留邮箱已保存' : '已清除预留邮箱');
        if (digestState.loaded) {
          loadDigestAdminPanel({ preserveManualDates: true });
        }
      } catch (err) {
        showToast(err.message || '保存邮箱失败');
        if (btn) {
          btn.disabled = false;
          btn.textContent = '保存';
        }
      }
    });
  }

  if (testEmailStatus) {
    testEmailStatus.textContent = emailEnabled
      ? 'Resend 密钥已就绪，可向下方测试邮箱发信验证到达率（多个邮箱用逗号分隔）。'
      : '尚未检测到 RESEND_API_KEY 密钥，请先配置 Worker Secret 后再测试发信。';
  }
  if (testEmailBtn) {
    testEmailBtn.disabled = !emailEnabled;
  }
  if (testEmailInput && !testEmailInput.value.trim()) {
    const me = allUsers.find((u) => u.id === currentUser?.id);
    if (me?.email) {
      testEmailInput.value = me.email;
    }
  }
}

async function loadUsersAndPickers() {
  try {
    const data = await apiFetch('/nian/api/users');
    allUsers = data?.users || [];
    if (typeof data?.emailEnabled === 'boolean') {
      emailEnabled = data.emailEnabled;
    }
    if (typeof data?.allowColorReuse === 'boolean') {
      allowColorReuse = data.allowColorReuse;
    }
  } catch {
    allUsers = currentUser ? [currentUser] : [];
  }

  renderAllColorPickers();
  renderAuthorsList();
}

// ---------- Admin Weekly Digest Workbench ----------
function getBeijingTodayKey() {
  const d = new Date(Date.now() + SITE_TZ_OFFSET_MS);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

function shiftDateKeyStr(dateKey, deltaDays) {
  const m = String(dateKey || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + Number(deltaDays)));
  const pad = (n) => String(n).padStart(2, '0');
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

function applyDigestDatePreset(preset) {
  const today = getBeijingTodayKey();
  let start = '';
  let end = today;
  let manualType = 'weekly';

  if (preset === 'yesterday') {
    start = shiftDateKeyStr(today, -1);
    end = start;
    manualType = 'daily';
  } else if (preset === 'today') {
    start = today;
    end = today;
    manualType = 'daily';
  } else if (preset === 'last7') {
    start = shiftDateKeyStr(today, -6);
    end = today;
  } else if (preset === 'lastCycle') {
    // Most recent completed 7-day cycle aligned with configured scheduleWeekday
    const targetDow =
      typeof digestState.config?.scheduleWeekday === 'number'
        ? digestState.config.scheduleWeekday
        : 3;
    const m = today.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const dow = m
      ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).getUTCDay()
      : targetDow;
    const daysSinceTarget = (dow - targetDow + 7) % 7;
    const latestSendDay = shiftDateKeyStr(today, -daysSinceTarget);
    end = shiftDateKeyStr(latestSendDay, -1);
    start = shiftDateKeyStr(latestSendDay, -7);
  } else if (preset === 'thisMonth') {
    start = `${today.slice(0, 7)}-01`;
    end = today;
  } else {
    return;
  }

  if (digestStartDate) digestStartDate.value = start;
  if (digestEndDate) digestEndDate.value = end;
  setRadioValue('digest-manual-type', manualType);
  resetDigestSendArm();
}

function getCheckedRadioValue(name, fallback = 'all') {
  const checked = document.querySelector(`input[name="${name}"]:checked`);
  return checked ? checked.value : fallback;
}

function setRadioValue(name, val) {
  for (const input of document.querySelectorAll(`input[name="${name}"]`)) {
    input.checked = input.value === val;
  }
}

function resetDigestSendArm() {
  digestState.sendArmedUntil = 0;
  if (digestSendBtn && !digestSendBtn.dataset.busy) {
    digestSendBtn.textContent = '立即发送';
  }
}

function renderDigestScheduleBanner() {
  if (!digestScheduleBanner) return;
  const next = digestState.nextScheduled;
  const enabled = digestState.config?.enabled !== false;
  const recipientCount = digestState.resolvedRecipients?.length || 0;
  const weekdayNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const dow =
    typeof digestState.config?.scheduleWeekday === 'number'
      ? digestState.config.scheduleWeekday
      : 3;
  const hour =
    typeof digestState.config?.scheduleHour === 'number'
      ? digestState.config.scheduleHour
      : 10;
  const scheduleLabel = `每${weekdayNames[dow] || '周三'} ${String(hour).padStart(2, '0')}:00`;

  if (digestAutoTitle) {
    digestAutoTitle.textContent = `周报 · ${scheduleLabel} 自动发信`;
  }

  const setDot = (cls) => {
    if (!digestStatusDot) return;
    digestStatusDot.className = `digest-dot ${cls}`;
  };

  if (!emailEnabled) {
    setDot('is-warn');
    digestScheduleBanner.innerHTML = '未配置 <code>RESEND_API_KEY</code>，仅可预览与复制文本';
    return;
  }

  if (!enabled) {
    setDot('is-off');
    digestScheduleBanner.textContent = '自动发信已关闭，仍可随时手动总结发信';
    return;
  }

  if (!next) {
    setDot('is-on');
    digestScheduleBanner.textContent = `${scheduleLabel} 自动汇总过去 7 天并发送`;
    return;
  }

  setDot(recipientCount > 0 ? 'is-on' : 'is-warn');
  const sendDot = String(next.sendDate || '').replace(/-/g, '.');
  const rangeStr = `${String(next.startDate || '').slice(5).replace(/-/g, '.')}—${String(next.endDate || '').slice(5).replace(/-/g, '.')}`;
  const recStr = recipientCount > 0 ? `订阅 ${recipientCount} 人` : '未选收件人';

  digestScheduleBanner.innerHTML = `下期 <strong>${escapeHtml(sendDot)}（${escapeHtml(next.weekday)}）${escapeHtml(next.sendTime)}</strong> · 读取 ${escapeHtml(rangeStr)} · ${escapeHtml(recStr)}`;
}

function renderDailyDigestScheduleBanner() {
  if (!dailyDigestScheduleBanner) return;
  const next = digestState.dailyNextScheduled;
  const enabled = Boolean(digestState.dailyConfig?.enabled);
  const recipientCount = digestState.dailyResolvedRecipients?.length || 0;
  const hour =
    typeof digestState.dailyConfig?.scheduleHour === 'number'
      ? digestState.dailyConfig.scheduleHour
      : 9;
  const scheduleLabel = `每日 ${String(hour).padStart(2, '0')}:00`;

  if (dailyDigestAutoTitle) {
    dailyDigestAutoTitle.textContent = `日报 · ${scheduleLabel} 自动发信`;
  }

  const setDot = (cls) => {
    if (!dailyDigestStatusDot) return;
    dailyDigestStatusDot.className = `digest-dot ${cls}`;
  };

  if (!emailEnabled) {
    setDot('is-warn');
    dailyDigestScheduleBanner.innerHTML = '未配置 <code>RESEND_API_KEY</code>，仅可预览与复制文本';
    return;
  }

  if (!enabled) {
    setDot('is-off');
    const recHint = recipientCount > 0 ? `已配订阅 ${recipientCount} 人` : '未选收件人';
    dailyDigestScheduleBanner.textContent = `自动发信已关闭 · ${recHint}，开启后每日汇总前一日笔记`;
    return;
  }

  if (!next) {
    setDot('is-on');
    dailyDigestScheduleBanner.textContent = `${scheduleLabel} 自动汇总前一日笔记并发送`;
    return;
  }

  setDot(recipientCount > 0 ? 'is-on' : 'is-warn');
  const sendDot = String(next.sendDate || '').replace(/-/g, '.');
  const targetStr = String(next.startDate || '').slice(5).replace(/-/g, '.');
  const recStr = recipientCount > 0 ? `订阅 ${recipientCount} 人` : '未选收件人';

  dailyDigestScheduleBanner.innerHTML = `下期 <strong>${escapeHtml(sendDot)}（${escapeHtml(next.weekday || '')}）${escapeHtml(next.sendTime)}</strong> · 读取昨日 ${escapeHtml(targetStr)} · ${escapeHtml(recStr)}`;
}

function renderAuthorRecipientChips(containerEl, selectedIdsList, dataAttr) {
  if (!containerEl) return;
  const authors = digestState.authors || [];
  const selectedIds = new Set(selectedIdsList || []);

  if (!authors.length) {
    containerEl.innerHTML = '<span class="field-hint">暂无作者</span>';
    return;
  }

  containerEl.innerHTML = authors
    .map((a) => {
      const c = getAuthorColor(a.color);
      const hasEmail = Boolean(a.email);
      const checked = hasEmail && selectedIds.has(a.id);
      return `
        <label class="digest-recipient-chip ${checked ? 'is-checked' : ''} ${hasEmail ? '' : 'is-disabled'}">
          <input
            type="checkbox"
            ${dataAttr}="${escapeHtml(a.id)}"
            ${checked ? 'checked' : ''}
            ${hasEmail ? '' : 'disabled'}
          />
          <span class="sig-preview-dot" style="background: ${c.dot};"></span>
          <span class="digest-recipient-name">${escapeHtml(a.displayName)}</span>
          <span class="digest-recipient-mail">${escapeHtml(hasEmail ? a.email : '未设邮箱')}</span>
        </label>
      `;
    })
    .join('');

  for (const cb of containerEl.querySelectorAll(`[${dataAttr}]`)) {
    cb.addEventListener('change', () => {
      cb.closest('.digest-recipient-chip')?.classList.toggle('is-checked', cb.checked);
    });
  }
}

function renderDigestAuthorRecipients() {
  renderAuthorRecipientChips(
    digestAuthorRecipients,
    digestState.config?.recipientUserIds,
    'data-digest-user-id'
  );
  renderAuthorRecipientChips(
    dailyDigestAuthorRecipients,
    digestState.dailyConfig?.recipientUserIds,
    'data-daily-digest-user-id'
  );
}

function renderDigestHistory() {
  if (!digestHistoryList) return;
  const items = digestState.history || [];
  if (digestHistoryCount) {
    digestHistoryCount.textContent = `${items.length} 条`;
  }
  if (!items.length) {
    digestHistoryList.innerHTML = '<li class="digest-history-empty">暂无发送记录</li>';
    return;
  }

  const statusLabels = {
    sent: { text: '已发送', cls: 'is-sent' },
    partial: { text: '部分失败', cls: 'is-warn' },
    skipped: { text: '已跳过', cls: 'is-skipped' },
    failed: { text: '发送失败', cls: 'is-failed' },
  };

  digestHistoryList.innerHTML = items
    .map((item) => {
      const st = statusLabels[item.status] || { text: item.status, cls: '' };
      const isDaily = item.type === 'daily';
      const typeText = isDaily ? '日报' : '周报';
      const modeText = item.mode === 'auto' ? '自动' : '手动';
      const startDot = String(item.startDate || '').replace(/-/g, '.');
      const endDot = String(item.endDate || '').replace(/-/g, '.');
      const rangeText = startDot && startDot === endDot ? startDot : `${startDot} — ${endDot}`;
      const timeText = item.createdAt ? formatTimestamp(item.createdAt) : '';
      const recCount = Array.isArray(item.recipients) ? item.recipients.length : 0;
      const detailParts = [
        `${item.noteCount} 段`,
        `${Number(item.charCount || 0).toLocaleString('en-US')} 字`,
        item.scope === 'public' ? '仅公开' : '全部',
      ];
      if (recCount > 0) detailParts.push(`${recCount} 个收件人`);

      return `
        <li class="digest-history-row">
          <div class="digest-history-top">
            <span class="digest-history-range">
              <span class="digest-type-badge ${isDaily ? 'is-daily' : ''}">${typeText}</span>
              <span class="digest-mode-badge ${item.mode === 'auto' ? 'is-auto' : ''}">${modeText}</span>
              <span>${escapeHtml(rangeText)}</span>
            </span>
            <span class="digest-status-badge ${st.cls}">${escapeHtml(st.text)}</span>
          </div>
          <div class="digest-history-meta">
            <span>${escapeHtml(detailParts.join(' · '))}</span>
            <span>${escapeHtml(timeText)}</span>
          </div>
          ${item.errorMessage ? `<div class="digest-history-note">${escapeHtml(item.errorMessage)}</div>` : ''}
        </li>
      `;
    })
    .join('');
}

function renderDigestPreviewBox() {
  if (!digestPreviewBox) return;
  const preview = digestState.preview;
  if (!preview) {
    digestPreviewBox.classList.add('hidden');
    return;
  }

  digestPreviewBox.classList.remove('hidden');
  if (digestPreviewSubject) {
    digestPreviewSubject.textContent = preview.subject || '';
  }
  if (digestPreviewStats && preview.summary) {
    const s = preview.summary;
    const parts = [
      `${s.noteCount} 段思考`,
      `${Number(s.charCount || 0).toLocaleString('en-US')} 字`,
    ];
    if (s.dayCount > 1) parts.push(`活跃 ${s.activeDays}/${s.dayCount} 天`);
    parts.push(`${s.tagCount} 个主题`);
    if (s.replyCount > 0) parts.push(`${s.replyCount} 处引用回响`);
    digestPreviewStats.textContent = parts.join(' · ');
  }

  const isHtml = digestState.previewMode === 'html';
  digestPreviewFrame?.classList.toggle('hidden', !isHtml);
  digestPreviewText?.classList.toggle('hidden', isHtml);

  for (const tab of digestPreviewBox.querySelectorAll('[data-preview-mode]')) {
    tab.classList.toggle('is-active', tab.dataset.previewMode === digestState.previewMode);
  }

  if (digestPreviewFrame && isHtml) {
    digestPreviewFrame.srcdoc = preview.html || '';
  }
  if (digestPreviewText) {
    digestPreviewText.value = preview.text || '';
  }
}

async function loadDigestAdminPanel({ preserveManualDates = false } = {}) {
  if (currentUser?.role !== 'admin' || !digestSection) return;
  digestSection.classList.remove('hidden');

  try {
    const data = await apiFetch('/nian/api/admin/digest/config');
    digestState.loaded = true;
    digestState.config = data?.config || { enabled: true, scope: 'all', recipientUserIds: [], extraRecipients: [] };
    digestState.dailyConfig = data?.dailyConfig || {
      enabled: false,
      scope: 'all',
      scheduleHour: 9,
      recipientUserIds: [],
      extraRecipients: [],
    };
    digestState.authors = data?.authors || allUsers;
    digestState.resolvedRecipients = data?.resolvedRecipients || [];
    digestState.dailyResolvedRecipients = data?.dailyResolvedRecipients || [];
    digestState.nextScheduled = data?.nextScheduled || null;
    digestState.dailyNextScheduled = data?.dailyNextScheduled || null;
    digestState.history = data?.history || [];
    if (typeof data?.emailEnabled === 'boolean') emailEnabled = data.emailEnabled;

    if (digestAutoToggle) digestAutoToggle.checked = digestState.config.enabled !== false;
    if (digestScheduleWeekday) {
      digestScheduleWeekday.value = String(
        typeof digestState.config.scheduleWeekday === 'number'
          ? digestState.config.scheduleWeekday
          : 3
      );
    }
    if (digestScheduleHour) {
      digestScheduleHour.value = String(
        typeof digestState.config.scheduleHour === 'number'
          ? digestState.config.scheduleHour
          : 10
      );
    }
    setRadioValue('digest-auto-scope', digestState.config.scope === 'public' ? 'public' : 'all');
    if (digestExtraRecipients) {
      digestExtraRecipients.value = (digestState.config.extraRecipients || []).join(', ');
    }

    if (dailyDigestAutoToggle) dailyDigestAutoToggle.checked = Boolean(digestState.dailyConfig.enabled);
    if (dailyDigestScheduleHour) {
      dailyDigestScheduleHour.value = String(
        typeof digestState.dailyConfig.scheduleHour === 'number'
          ? digestState.dailyConfig.scheduleHour
          : 9
      );
    }
    setRadioValue(
      'daily-digest-auto-scope',
      digestState.dailyConfig.scope === 'public' ? 'public' : 'all'
    );
    if (dailyDigestExtraRecipients) {
      dailyDigestExtraRecipients.value = (digestState.dailyConfig.extraRecipients || []).join(', ');
    }

    if (!preserveManualDates) {
      setRadioValue('digest-manual-scope', digestState.config.scope === 'public' ? 'public' : 'all');
      applyDigestDatePreset('last7');
    }

    if (digestSendBtn) digestSendBtn.disabled = !emailEnabled;
    renderDigestScheduleBanner();
    renderDailyDigestScheduleBanner();
    renderDigestAuthorRecipients();
    renderDigestHistory();
  } catch (err) {
    if (digestScheduleBanner) {
      digestScheduleBanner.textContent = err?.message || '读取周报设置失败';
    }
    if (dailyDigestScheduleBanner) {
      dailyDigestScheduleBanner.textContent = err?.message || '读取日报设置失败';
    }
  }
}

digestAutoToggle?.addEventListener('change', async () => {
  const nextEnabled = Boolean(digestAutoToggle.checked);
  digestAutoToggle.disabled = true;
  try {
    const res = await apiFetch('/nian/api/admin/digest/config', {
      method: 'PUT',
      body: { type: 'weekly', enabled: nextEnabled },
    });
    digestState.config = res.config;
    digestState.resolvedRecipients = res.resolvedRecipients || [];
    if (res.nextScheduled) digestState.nextScheduled = res.nextScheduled;
    renderDigestScheduleBanner();
    showToast(nextEnabled ? '已开启每周自动发信' : '已关闭每周自动发信');
  } catch (err) {
    digestAutoToggle.checked = !nextEnabled;
    showToast(err.message || '切换失败');
  } finally {
    digestAutoToggle.disabled = false;
  }
});

dailyDigestAutoToggle?.addEventListener('change', async () => {
  const nextEnabled = Boolean(dailyDigestAutoToggle.checked);
  dailyDigestAutoToggle.disabled = true;
  try {
    const res = await apiFetch('/nian/api/admin/digest/config', {
      method: 'PUT',
      body: { type: 'daily', enabled: nextEnabled },
    });
    digestState.dailyConfig = res.dailyConfig;
    digestState.dailyResolvedRecipients = res.dailyResolvedRecipients || [];
    if (res.dailyNextScheduled) digestState.dailyNextScheduled = res.dailyNextScheduled;
    renderDailyDigestScheduleBanner();
    showToast(nextEnabled ? '已开启每日自动发信' : '已关闭每日自动发信');
  } catch (err) {
    dailyDigestAutoToggle.checked = !nextEnabled;
    showToast(err.message || '切换失败');
  } finally {
    dailyDigestAutoToggle.disabled = false;
  }
});

digestPreviewClose?.addEventListener('click', () => {
  digestState.preview = null;
  renderDigestPreviewBox();
});

digestConfigForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  setMsg(digestConfigMsg, '');
  const enabled = Boolean(digestAutoToggle?.checked);
  const scope = getCheckedRadioValue('digest-auto-scope', 'all');
  const scheduleWeekday = Number(digestScheduleWeekday?.value ?? 3);
  const scheduleHour = Number(digestScheduleHour?.value ?? 10);
  const recipientUserIds = Array.from(
    digestAuthorRecipients?.querySelectorAll('[data-digest-user-id]:checked') || []
  ).map((el) => el.dataset.digestUserId);
  const extraRecipients = (digestExtraRecipients?.value || '').trim();

  if (digestConfigSave) {
    digestConfigSave.disabled = true;
    digestConfigSave.textContent = '保存中…';
  }
  try {
    const res = await apiFetch('/nian/api/admin/digest/config', {
      method: 'PUT',
      body: { type: 'weekly', enabled, scope, scheduleWeekday, scheduleHour, recipientUserIds, extraRecipients },
    });
    digestState.config = res.config;
    digestState.resolvedRecipients = res.resolvedRecipients || [];
    if (res.nextScheduled) digestState.nextScheduled = res.nextScheduled;
    if (digestExtraRecipients) {
      digestExtraRecipients.value = (res.config?.extraRecipients || []).join(', ');
    }
    renderDigestScheduleBanner();
    setMsg(digestConfigMsg, '');
    setDrawerOpen(digestConfigToggle, digestConfigDrawer, false, {
      closedLabel: '详细设置',
      openLabel: '收起',
    });
    showToast('周报设置已保存');
  } catch (err) {
    setMsg(digestConfigMsg, err.message || '保存失败', true);
  } finally {
    if (digestConfigSave) {
      digestConfigSave.disabled = false;
      digestConfigSave.textContent = '保存周报设置';
    }
  }
});

dailyDigestConfigForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  setMsg(dailyDigestConfigMsg, '');
  const enabled = Boolean(dailyDigestAutoToggle?.checked);
  const scope = getCheckedRadioValue('daily-digest-auto-scope', 'all');
  const scheduleHour = Number(dailyDigestScheduleHour?.value ?? 9);
  const recipientUserIds = Array.from(
    dailyDigestAuthorRecipients?.querySelectorAll('[data-daily-digest-user-id]:checked') || []
  ).map((el) => el.dataset.dailyDigestUserId);
  const extraRecipients = (dailyDigestExtraRecipients?.value || '').trim();

  if (dailyDigestConfigSave) {
    dailyDigestConfigSave.disabled = true;
    dailyDigestConfigSave.textContent = '保存中…';
  }
  try {
    const res = await apiFetch('/nian/api/admin/digest/config', {
      method: 'PUT',
      body: { type: 'daily', enabled, scope, scheduleHour, recipientUserIds, extraRecipients },
    });
    digestState.dailyConfig = res.dailyConfig;
    digestState.dailyResolvedRecipients = res.dailyResolvedRecipients || [];
    if (res.dailyNextScheduled) digestState.dailyNextScheduled = res.dailyNextScheduled;
    if (dailyDigestExtraRecipients) {
      dailyDigestExtraRecipients.value = (res.dailyConfig?.extraRecipients || []).join(', ');
    }
    renderDailyDigestScheduleBanner();
    setMsg(dailyDigestConfigMsg, '');
    setDrawerOpen(dailyDigestConfigToggle, dailyDigestConfigDrawer, false, {
      closedLabel: '详细设置',
      openLabel: '收起',
    });
    showToast('日报设置已保存');
  } catch (err) {
    setMsg(dailyDigestConfigMsg, err.message || '保存失败', true);
  } finally {
    if (dailyDigestConfigSave) {
      dailyDigestConfigSave.disabled = false;
      dailyDigestConfigSave.textContent = '保存日报设置';
    }
  }
});

for (const btn of document.querySelectorAll('[data-digest-preset]')) {
  btn.addEventListener('click', () => {
    applyDigestDatePreset(btn.dataset.digestPreset);
  });
}

function syncManualTypeFromDates() {
  const s = digestStartDate?.value || '';
  const e = digestEndDate?.value || '';
  if (s && e) {
    setRadioValue('digest-manual-type', s === e ? 'daily' : 'weekly');
  }
  resetDigestSendArm();
}

digestStartDate?.addEventListener('change', syncManualTypeFromDates);
digestEndDate?.addEventListener('change', syncManualTypeFromDates);

for (const radio of document.querySelectorAll('input[name="digest-manual-type"]')) {
  radio.addEventListener('change', resetDigestSendArm);
}

for (const tab of document.querySelectorAll('[data-preview-mode]')) {
  tab.addEventListener('click', () => {
    digestState.previewMode = tab.dataset.previewMode === 'text' ? 'text' : 'html';
    renderDigestPreviewBox();
  });
}

digestCopyTextBtn?.addEventListener('click', async () => {
  const txt = digestState.preview?.text || '';
  if (!txt) return;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(txt);
    } else if (digestPreviewText) {
      digestState.previewMode = 'text';
      renderDigestPreviewBox();
      digestPreviewText.select();
      document.execCommand('copy');
    }
    const label = digestState.preview?.summary?.type === 'daily' ? '日报' : '周报';
    showToast(`已复制${label}纯文本`);
  } catch {
    showToast('复制失败，请切换到纯文本手动复制');
  }
});

digestPreviewBtn?.addEventListener('click', async () => {
  setMsg(digestManualMsg, '');
  const type = getCheckedRadioValue('digest-manual-type', 'weekly');
  const startDate = digestStartDate?.value || '';
  const endDate = digestEndDate?.value || '';
  const scope = getCheckedRadioValue('digest-manual-scope', 'all');
  const customNote = (digestCustomNote?.value || '').trim();

  if (!startDate || !endDate) {
    setMsg(digestManualMsg, '请选择起止日期', true);
    return;
  }

  digestPreviewBtn.disabled = true;
  digestPreviewBtn.textContent = '生成中…';
  try {
    const res = await apiFetch('/nian/api/admin/digest/preview', {
      method: 'POST',
      body: { type, startDate, endDate, scope, customNote },
    });
    digestState.preview = res;
    renderDigestPreviewBox();
    setMsg(
      digestManualMsg,
      res?.summary?.noteCount > 0
        ? `已汇总 ${res.summary.noteCount} 段思考，可在下方查看效果`
        : '该日期范围内暂无笔记'
    );
  } catch (err) {
    setMsg(digestManualMsg, err.message || '生成预览失败', true);
  } finally {
    digestPreviewBtn.disabled = false;
    digestPreviewBtn.textContent = '生成预览';
  }
});

digestSendBtn?.addEventListener('click', async () => {
  setMsg(digestManualMsg, '');
  const type = getCheckedRadioValue('digest-manual-type', 'weekly');
  const isDaily = type === 'daily';
  const typeLabel = isDaily ? '日报' : '周报';
  const startDate = digestStartDate?.value || '';
  const endDate = digestEndDate?.value || '';
  const scope = getCheckedRadioValue('digest-manual-scope', 'all');
  const customNote = (digestCustomNote?.value || '').trim();
  const manualRecipients = (digestManualRecipients?.value || '').trim();

  if (!startDate || !endDate) {
    setMsg(digestManualMsg, '请选择起止日期', true);
    return;
  }

  const defaultRecList = isDaily
    ? digestState.dailyResolvedRecipients
    : digestState.resolvedRecipients;
  const targetSummary = manualRecipients
    ? manualRecipients
    : defaultRecList?.length
      ? `${defaultRecList.length} 个${typeLabel}默认订阅邮箱`
      : '';

  if (!targetSummary) {
    setMsg(digestManualMsg, `请先在${typeLabel}详细设置中勾选订阅邮箱或填写本次收件人`, true);
    return;
  }

  const rangeDesc = startDate === endDate ? startDate : `${startDate} 至 ${endDate}`;

  // Calm two-step inline confirmation (no native window.confirm)
  if (Date.now() > digestState.sendArmedUntil) {
    digestState.sendArmedUntil = Date.now() + 6000;
    digestSendBtn.textContent = '确认发送';
    setMsg(digestManualMsg, `将发送 ${rangeDesc} ${typeLabel}给 ${targetSummary}，再次点击确认`);
    setTimeout(() => {
      if (Date.now() >= digestState.sendArmedUntil && !digestSendBtn.dataset.busy) {
        resetDigestSendArm();
      }
    }, 6100);
    return;
  }

  digestState.sendArmedUntil = 0;
  digestSendBtn.dataset.busy = '1';
  digestSendBtn.disabled = true;
  digestSendBtn.textContent = '发送中…';
  try {
    const body = { type, startDate, endDate, scope, customNote };
    if (manualRecipients) {
      body.recipients = manualRecipients;
    }
    const res = await apiFetch('/nian/api/admin/digest/send', {
      method: 'POST',
      body,
    });
    if (Array.isArray(res?.history)) {
      digestState.history = res.history;
      renderDigestHistory();
    }
    const list = Array.isArray(res?.results) ? res.results : [];
    const receipt = list
      .map((r) => (r.ok ? `✓ ${r.to}` : `✗ ${r.to}（${r.error || '失败'}）`))
      .join(' · ');
    const allOk = Boolean(res?.ok);
    setMsg(digestManualMsg, receipt || (allOk ? `${typeLabel}已发送` : '部分收件人发送失败'), !allOk);
    showToast(allOk ? `${typeLabel}已发出` : '部分收件人发送失败，请查看详情');
  } catch (err) {
    setMsg(digestManualMsg, err.message || `发送${typeLabel}失败`, true);
  } finally {
    delete digestSendBtn.dataset.busy;
    digestSendBtn.disabled = !emailEnabled;
    digestSendBtn.textContent = '立即发送';
  }
});

profileColorReset?.addEventListener('click', () => {
  if (!currentUser) return;
  selectedProfileColor = currentUser.color || 'orange';
  renderAllColorPickers();
  updateSignaturePreview();
  syncProfileColorActions();
});

profileColorSave?.addEventListener('click', async () => {
  if (!currentUser) return;
  setMsg(profileColorMsg, '');
  const displayName = (profileName.value || currentUser.displayName || '').trim();
  profileColorSave.disabled = true;
  profileColorSave.textContent = '保存中…';
  try {
    const res = await apiFetch('/nian/api/profile', {
      method: 'PUT',
      body: { displayName, color: selectedProfileColor },
    });
    currentUser = res.user;
    selectedProfileColor = currentUser.color;
    setCachedUser(currentUser);
    if (res.token) setStoredToken(res.token);
    applyAuthorAccent(currentUser.color);
    syncAccountHeader();
    updateSignaturePreview();
    syncProfileColorActions();
    showToast('代表颜色已更新');
    await loadUsersAndPickers();
  } catch (err) {
    setMsg(profileColorMsg, err.message || '保存失败', true);
    await loadUsersAndPickers();
  } finally {
    profileColorSave.disabled = false;
    profileColorSave.textContent = '保存颜色';
  }
});

profileForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  setMsg(profileMsg, '');
  const displayName = profileName.value.trim();

  profileSave.disabled = true;
  profileSave.textContent = '保存中…';
  try {
    const res = await apiFetch('/nian/api/profile', {
      method: 'PUT',
      body: { displayName, color: selectedProfileColor },
    });
    currentUser = res.user;
    selectedProfileColor = currentUser.color;
    setCachedUser(currentUser);
    if (res.token) setStoredToken(res.token);
    applyAuthorAccent(currentUser.color);
    syncAccountHeader();
    updateSignaturePreview();
    syncProfileColorActions();
    setMsg(profileMsg, '');
    setDrawerOpen(profileEditToggle, profileEditDrawer, false, {
      closedLabel: '改昵称',
      openLabel: '收起',
    });
    showToast('落款资料已更新');
    await loadUsersAndPickers();
  } catch (err) {
    setMsg(profileMsg, err.message || '保存失败', true);
    await loadUsersAndPickers();
  } finally {
    profileSave.disabled = false;
    profileSave.textContent = '保存资料';
  }
});

passwordForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  setMsg(pwMsg, '');

  const currentPassword = pwCurrent.value;
  const newPassword = pwNew.value;
  const confirm = pwConfirm.value;

  if (newPassword !== confirm) {
    setMsg(pwMsg, '两次输入的新密码不一致', true);
    return;
  }

  pwSave.disabled = true;
  pwSave.textContent = '更新中…';
  try {
    const res = await apiFetch('/nian/api/profile', {
      method: 'PUT',
      body: canSetPasswordDirectly ? { newPassword } : { currentPassword, newPassword },
    });
    if (res.token) setStoredToken(res.token);
    canSetPasswordDirectly = false;
    syncPasswordFormMode();
    pwCurrent.value = '';
    pwNew.value = '';
    pwConfirm.value = '';
    setMsg(pwMsg, '');
    setDrawerOpen(pwDrawerToggle, pwDrawer, false, { closedLabel: '修改', openLabel: '收起' });
    showToast('密码已更新');
  } catch (err) {
    setMsg(pwMsg, err.message || '更新失败', true);
  } finally {
    pwSave.disabled = false;
    pwSave.textContent = '更新密码';
  }
});

addAuthorForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  setMsg(addAuthorMsg, '');

  if (!selectedNewUserColor) {
    setMsg(addAuthorMsg, '12 种代表颜色均已被占用', true);
    return;
  }

  const username = newUserUsername.value.trim();
  const displayName = newUserName.value.trim();
  const password = newUserPw.value;
  const email = (newUserEmail?.value || '').trim();

  addAuthorBtn.disabled = true;
  addAuthorBtn.textContent = '添加中…';
  try {
    await apiFetch('/nian/api/users', {
      method: 'POST',
      body: { username, displayName, password, color: selectedNewUserColor, email },
    });
    newUserUsername.value = '';
    newUserName.value = '';
    newUserPw.value = '';
    if (newUserEmail) newUserEmail.value = '';
    setMsg(addAuthorMsg, '');
    setDrawerOpen(addAuthorToggle, addAuthorDrawer, false);
    showToast('新作者账号已创建');
    await loadUsersAndPickers();
  } catch (err) {
    setMsg(addAuthorMsg, err.message || '添加失败', true);
    await loadUsersAndPickers();
  } finally {
    addAuthorBtn.disabled = !selectedNewUserColor;
    addAuthorBtn.textContent = '添加作者';
  }
});

testEmailForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  setMsg(testEmailMsg, '');
  const to = (testEmailInput?.value || '').trim();
  if (!to) {
    setMsg(testEmailMsg, '请输入至少一个测试邮箱地址', true);
    return;
  }

  testEmailBtn.disabled = true;
  testEmailBtn.textContent = '发送中…';
  try {
    const res = await apiFetch('/nian/api/admin/test-email', {
      method: 'POST',
      body: { to },
    });
    const list = Array.isArray(res?.results) ? res.results : [];
    const summary = list
      .map((r) => (r.ok ? `✓ ${r.to}` : `✗ ${r.to}（${r.error || '失败'}）`))
      .join(' · ');
    const allOk = Boolean(res?.ok);
    setMsg(testEmailMsg, summary || (allOk ? '测试邮件已发送' : '部分发送失败'), !allOk);
    showToast(allOk ? '测试邮件已发送，请检查收件箱' : '部分邮箱发送失败，请查看下方详情');
  } catch (err) {
    setMsg(testEmailMsg, err.message || '测试邮件发送失败', true);
  } finally {
    testEmailBtn.disabled = !emailEnabled;
    testEmailBtn.textContent = '发送测试邮件';
  }
});

function closeExportModal() {
  exportModal?.classList.add('hidden');
}

for (const el of document.querySelectorAll('[data-close-export]')) {
  el.addEventListener('click', closeExportModal);
}

exportCopyBtn?.addEventListener('click', async () => {
  const text = exportModalText?.value || '';
  if (!text) return;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
    } else {
      exportModalText.focus();
      exportModalText.select();
      document.execCommand('copy');
    }
    showToast('已复制全部备份内容');
  } catch {
    exportModalText.focus();
    exportModalText.select();
    showToast('请长按上方文本框全选复制');
  }
});

async function triggerExport(format, btn) {
  const originalText = btn ? btn.textContent : '';
  if (btn) {
    btn.disabled = true;
    btn.textContent = '导出中…';
  }
  try {
    const token = getStoredToken();
    const headers = token ? { Authorization: `Bearer ${token}` } : {};
    const tzOffset = new Date().getTimezoneOffset();
    const res = await fetch(
      `/nian/api/export?format=${encodeURIComponent(format)}&tzOffset=${encodeURIComponent(tzOffset)}`,
      {
        credentials: 'same-origin',
        headers,
      }
    );
    if (!res.ok) throw new Error('导出失败');

    // WeChat built-in browser blocks blob downloads: show copyable full-text sheet instead
    if (isWeChatBrowser() && exportModal && exportModalText) {
      const content = await res.text();
      if (exportModalTitle) {
        exportModalTitle.textContent = format === 'json' ? '导出 JSON 备份' : '导出 Markdown 备份';
      }
      exportModalText.value = content;
      exportModal.classList.remove('hidden');
      return;
    }

    const blob = await res.blob();
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const dateStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const filename = `nian-backup-${dateStr}.${format === 'json' ? 'json' : 'md'}`;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    showToast('备份已开始下载');
  } catch (err) {
    showToast(err.message || '导出失败');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = originalText;
    }
  }
}

exportMdBtn?.addEventListener('click', () => triggerExport('md', exportMdBtn));
exportJsonBtn?.addEventListener('click', () => triggerExport('json', exportJsonBtn));

logoutBtn?.addEventListener('click', () => {
  logoutBtn.disabled = true;
  logoutBtn.textContent = '退出中…';
  try {
    lockLocalSession().catch(() => {});
  } catch {
    showToast('无法保存本机退出状态，请检查浏览器存储后重试');
    logoutBtn.disabled = false;
    logoutBtn.textContent = '退出登录';
    return;
  }
  window.location.replace('/nian');
});

function applyUserToSettingsUI(user, { isolationEnabled = true } = {}) {
  currentUser = user;
  selectedProfileColor = user.color || 'orange';
  applyAuthorAccent(user.color);
  syncAccountHeader();
  syncPasswordFormMode();
  profileName.value = user.displayName || '';
  updateSignaturePreview();
  if (prefIsolationToggle) {
    prefIsolationToggle.checked = isolationEnabled !== false;
  }
  if (exportDesc) {
    exportDesc.textContent =
      user?.role === 'admin'
        ? '随时将全站全部记录与标签导出至本地留档'
        : '随时将你的全部记录与标签导出至本地留档';
  }
  document.documentElement.classList.add('has-cached-user');
  settingsLoading?.classList.add('hidden');
  settingsApp?.classList.remove('hidden');
  if (user?.role === 'admin') {
    settingsTabsNav?.classList.remove('hidden');
    const initialTab = window.location.hash === '#admin' ? 'admin' : activeSettingsTab || 'personal';
    switchSettingsTab(initialTab);
  } else {
    settingsTabsNav?.classList.add('hidden');
    switchSettingsTab('personal');
  }
}

async function init() {
  initWeChatRuntime({ lockFontSize: true });
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    setTimeout(() => navigator.serviceWorker.register('/nian/sw.js', { scope: '/nian/' }).catch(() => {}), 300);
  }
  const prefs = getStoredPrefs();
  applyFontPrefs(prefs);
  if (prefIndentToggle) {
    prefIndentToggle.checked = prefs.indent !== false;
    prefIndentToggle.addEventListener('change', () => {
      const next = { ...getStoredPrefs(), indent: prefIndentToggle.checked };
      saveStoredPrefs(next);
      applyFontPrefs(next);
      showToast(next.indent ? '已开启段落首行缩进' : '已关闭段落首行缩进');
    });
  }

  if (prefEmptyFormatGroup) {
    const modeButtons = Array.from(prefEmptyFormatGroup.querySelectorAll('[data-empty-format-mode]'));
    const syncEmptyFormatButtons = (activeMode) => {
      const resolved = activeMode === 'markers' ? 'markers' : 'line';
      for (const btn of modeButtons) {
        const isActive = btn.dataset.emptyFormatMode === resolved;
        btn.classList.toggle('is-active', isActive);
        btn.setAttribute('aria-checked', isActive ? 'true' : 'false');
      }
    };
    syncEmptyFormatButtons(prefs.emptyFormatMode);
    for (const btn of modeButtons) {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.emptyFormatMode === 'markers' ? 'markers' : 'line';
        const current = getStoredPrefs();
        if (current.emptyFormatMode === mode) return;
        const next = { ...current, emptyFormatMode: mode };
        saveStoredPrefs(next);
        syncEmptyFormatButtons(mode);
        showToast(mode === 'line' ? '未选字时：给整行加样式' : '未选字时：插入样式符号');
      });
    }
  }

  if (prefIsolationToggle) {
    prefIsolationToggle.addEventListener('change', async () => {
      const nextVal = Boolean(prefIsolationToggle.checked);
      prefIsolationToggle.disabled = true;
      try {
        const saved = await apiFetch('/nian/api/profile', {
          method: 'PUT',
          body: { isolationEnabled: nextVal },
        });
        if (saved?.user) {
          currentUser = { ...saved.user, isolationEnabled: nextVal };
          setCachedUser(currentUser);
        } else if (currentUser) {
          currentUser = { ...currentUser, isolationEnabled: nextVal };
          setCachedUser(currentUser);
        }
        if (saved?.token) setStoredToken(saved.token);
        showToast(nextVal ? '已开启仅看自己隔离模式' : '已关闭隔离，可浏览全部作者内容');
      } catch (err) {
        prefIsolationToggle.checked = !nextVal;
        showToast(err.message || '切换隔离模式失败');
      } finally {
        prefIsolationToggle.disabled = false;
      }
    });
  }

  const personalExt = initPersonalExtensions({
    getCurrentUser: () => currentUser,
    onUserUpdated: (u) => {
      currentUser = { ...currentUser, ...u };
    },
    showToast,
  });
  const adminSiteCtrl = initAdminSiteControls({ showToast });
  adminSiteCtrlRef = adminSiteCtrl;

  // 0ms instant startup from local cached user profile (zero wait on "正在读取设置……")
  const cachedUser = getCachedUser();
  if (cachedUser && cachedUser.id) {
    applyUserToSettingsUI(cachedUser, {
      isolationEnabled: cachedUser.isolationEnabled !== false,
    });
    personalExt.syncFromUser(cachedUser);
    renderAllColorPickers();
  }

  try {
    const res = await apiFetch('/nian/api/auth/me');
    if (!res?.authenticated || !res?.user) {
      setStoredToken('');
      setCachedUser(null);
      try {
        for (const store of [localStorage, sessionStorage]) {
          for (let i = store.length - 1; i >= 0; i--) {
            const k = store.key(i);
            if (k && k.startsWith('nian_swr_v1:')) store.removeItem(k);
          }
        }
      } catch {
        // ignore
      }
      window.location.replace('/nian/write/');
      return;
    }
    const enrichedUser = {
      ...res.user,
      isolationEnabled: res.isolationEnabled !== false,
      multiUser: Boolean(res.multiUser),
    };
    canSetPasswordDirectly = Boolean(res.canSetPasswordDirectly);
    emailEnabled = Boolean(res.emailEnabled);
    allowColorReuse = Boolean(res.allowColorReuse);
    setCachedUser(enrichedUser);
    if (res.token) setStoredToken(res.token);

    applyUserToSettingsUI(enrichedUser, {
      isolationEnabled: res.isolationEnabled !== false,
    });
    personalExt.syncFromUser(enrichedUser);

    await loadUsersAndPickers();
    if (currentUser?.role === 'admin' && activeSettingsTab === 'admin') {
      ensureAdminTabDataLoaded();
    }
  } catch {
    if (!cachedUser) {
      window.location.replace('/nian/write/');
    } else {
      showToast('网络暂不可达，已显示本地缓存设置');
    }
  }
}

init();

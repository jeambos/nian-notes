import {
  ALL_EMOJIS,
  ALL_EMOJIS_BY_ID,
  apiFetch,
  escapeHtml,
  getUserEmojiList,
  renderEmojiVisualHtml,
  setCachedUser,
  setStoredToken,
} from './markdown.js';
import { DEFAULT_NINE_EMOJI_IDS, EMOJI_PRESET_CATALOG } from './emoji-catalog.js';
import { cacheRuntimeSiteConfig, SITE_CONFIG } from './site-config.js';

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('读取文件失败'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('无法解析该图片文件'));
    img.src = dataUrl;
  });
}

function invalidateClientReadingCaches({ refreshSwShells = false } = {}) {
  try {
    localStorage.removeItem('nian_cached_tags_v1');
    for (const store of [localStorage, sessionStorage]) {
      for (let i = store.length - 1; i >= 0; i--) {
        const k = store.key(i);
        if (k && k.startsWith('nian_swr_v1:')) store.removeItem(k);
      }
    }
  } catch {
    // ignore storage errors
  }
  if (refreshSwShells && typeof navigator !== 'undefined' && navigator.serviceWorker?.controller) {
    try {
      navigator.serviceWorker.controller.postMessage({ type: 'REFRESH_SITE_SHELLS' });
    } catch {
      // ignore
    }
  }
}

function estimateDataUrlBytes(dataUrl) {
  const comma = String(dataUrl || '').indexOf(',');
  const b64 = comma >= 0 ? dataUrl.slice(comma + 1) : String(dataUrl || '');
  return Math.floor((b64.length * 3) / 4);
}

function encodeCanvasUnderLimit(canvas, maxBytes) {
  const pngUrl = canvas.toDataURL('image/png');
  if (estimateDataUrlBytes(pngUrl) <= maxBytes) {
    return { mimeType: 'image/png', dataBase64: pngUrl };
  }
  for (const q of [0.9, 0.8, 0.68]) {
    const webpUrl = canvas.toDataURL('image/webp', q);
    if (webpUrl.startsWith('data:image/webp;') && estimateDataUrlBytes(webpUrl) <= maxBytes) {
      return { mimeType: 'image/webp', dataBase64: webpUrl };
    }
  }
  for (const q of [0.88, 0.76, 0.62]) {
    const jpegUrl = canvas.toDataURL('image/jpeg', q);
    if (jpegUrl.startsWith('data:image/jpeg;') && estimateDataUrlBytes(jpegUrl) <= maxBytes) {
      return { mimeType: 'image/jpeg', dataBase64: jpegUrl };
    }
  }
  return { mimeType: 'image/png', dataBase64: pngUrl };
}

/**
 * Center-crops and scales any browser-supported image (SVG/PNG/JPG/WebP/GIF)
 * into a crisp square asset (PNG by default, auto-falling back to WebP/JPEG if PNG exceeds size budget).
 */
async function rasterizeSquareAsset(dataUrl, size, { maxBytes = 360 * 1024 } = {}) {
  const img = await loadImageElement(dataUrl);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('浏览器不支持画布缩放');
  const sw = img.naturalWidth || img.width || size;
  const sh = img.naturalHeight || img.height || size;
  const side = Math.min(sw, sh);
  const sx = Math.max(0, Math.round((sw - side) / 2));
  const sy = Math.max(0, Math.round((sh - side) / 2));
  ctx.clearRect(0, 0, size, size);
  ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
  return encodeCanvasUnderLimit(canvas, maxBytes);
}

async function prepareContainedImage(
  file,
  { maxDim = 256, maxBytes = 240 * 1024, preserveSvgAndGif = true } = {}
) {
  const mime = (file.type || '').toLowerCase();
  const dataUrl = await fileToBase64(file);
  if (preserveSvgAndGif && (mime === 'image/svg+xml' || mime === 'image/gif')) {
    if (file.size > maxBytes) {
      throw new Error(`文件超过大小上限（最大 ${Math.round(maxBytes / 1024)} KB）`);
    }
    return { mimeType: mime, dataBase64: dataUrl };
  }
  const img = await loadImageElement(dataUrl);
  const sw = img.naturalWidth || img.width || maxDim;
  const sh = img.naturalHeight || img.height || maxDim;
  if (
    sw <= maxDim &&
    sh <= maxDim &&
    ['image/png', 'image/webp', 'image/jpeg'].includes(mime) &&
    file.size <= Math.min(120 * 1024, maxBytes)
  ) {
    return { mimeType: mime, dataBase64: dataUrl };
  }
  const scale = Math.min(1, maxDim / Math.max(sw, sh));
  const dw = Math.max(1, Math.round(sw * scale));
  const dh = Math.max(1, Math.round(sh * scale));
  const canvas = document.createElement('canvas');
  canvas.width = dw;
  canvas.height = dh;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { mimeType: mime || 'image/png', dataBase64: dataUrl };
  ctx.drawImage(img, 0, 0, dw, dh);
  return encodeCanvasUnderLimit(canvas, maxBytes);
}

function wireSimpleDrawer(toggleId, drawerId) {
  const btn = document.getElementById(toggleId);
  const drawer = document.getElementById(drawerId);
  if (!btn || !drawer) return;
  btn.addEventListener('click', () => {
    const isHidden = drawer.classList.contains('hidden');
    drawer.classList.toggle('hidden', !isHidden);
    btn.setAttribute('aria-expanded', isHidden ? 'true' : 'false');
    btn.classList.toggle('is-open', isHidden);
  });
}

// =========================================================================
// 1. Personal 36-select-9 Emoji Picker & JSON Backup Import
// =========================================================================
export function initPersonalExtensions({ getCurrentUser, onUserUpdated, showToast }) {
  // JSON Import
  const importBtn = document.getElementById('import-json-btn');
  const importInput = document.getElementById('import-json-input');
  let unfinishedImport = null;
  importBtn?.addEventListener('click', () => importInput?.click());
  importInput?.addEventListener('change', async () => {
    const file = importInput.files?.[0];
    importInput.value = '';
    if (!file) return;
    importBtn.disabled = true;
    importBtn.textContent = '导入中…';
    const report = document.getElementById('import-desc');
    let totalImported = 0;
    let totalSkipped = 0;
    let totalInvalid = 0;
    let totalReassigned = 0;
    let issues = [];
    try {
      const text = await file.text();
      const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
      const fileKey = Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
      const parsed = JSON.parse(text);
      const rawNotes = Array.isArray(parsed?.notes)
        ? parsed.notes
        : Array.isArray(parsed)
          ? parsed
          : null;
      if (!rawNotes || !rawNotes.length) {
        throw new Error('备份文件中未找到可导入的笔记列表');
      }
      const CHUNK = 400;
      const saved = unfinishedImport?.fileKey === fileKey ? unfinishedImport : null;
      if (saved) ({ totalImported, totalSkipped, totalInvalid, totalReassigned, issues } = saved);
      for (let i = saved?.offset || 0; i < rawNotes.length; i += CHUNK) {
        const chunk = rawNotes.slice(i, i + CHUNK);
        if (rawNotes.length > CHUNK) {
          importBtn.textContent = `导入中 (${Math.min(i + chunk.length, rawNotes.length)}/${rawNotes.length})…`;
        }
        const res = await apiFetch('/nian/api/import', {
          method: 'POST',
          body: { notes: chunk, sourceId: parsed.sourceId },
        });
        totalImported += Number(res?.imported || 0);
        totalSkipped += Number(res?.skipped || 0);
        totalInvalid += Number(res?.invalid || 0);
        totalReassigned += Number(res?.reassigned || 0);
        for (const issue of res?.invalidItems || []) {
          issues.push(`第 ${i + issue.index + 1} 条：${issue.reason}`);
        }
        unfinishedImport = { fileKey, offset: i + chunk.length, totalImported, totalSkipped, totalInvalid, totalReassigned, issues };
      }
      invalidateClientReadingCaches();
      unfinishedImport = null;
      const summary = `新增 ${totalImported} 条，重复 ${totalSkipped} 条，未恢复 ${totalInvalid} 条` +
        (totalReassigned ? `，其中 ${totalReassigned} 条原作者账号不存在，已归入当前账号` : '');
      showToast(summary, 3600);
      if (report) report.textContent = [summary, ...issues].join('；');
    } catch (err) {
      if (report) report.textContent = [`已确认新增 ${totalImported} 条。可重新选择同一份备份继续恢复。`, ...issues].join('；');
      showToast(err?.message || '导入失败，请确认是「念」导出的 JSON 文件', 3600);
    } finally {
      importBtn.disabled = false;
      importBtn.textContent = '选择 JSON';
    }
  });

  // Personal 36-select-9 Emoji Picker
  wireSimpleDrawer('user-emoji-toggle', 'user-emoji-drawer');
  const previewEl = document.getElementById('user-emoji-selected-preview');
  const gridEl = document.getElementById('user-emoji-grid');
  const saveBtn = document.getElementById('user-emoji-save');
  const resetBtn = document.getElementById('user-emoji-reset');
  const msgEl = document.getElementById('user-emoji-msg');

  let selectedIds = [];

  function renderPersonalEmojiPicker() {
    if (!gridEl || !previewEl) return;
    previewEl.innerHTML =
      `<span class="user-emoji-count">已选 ${selectedIds.length} / 9</span>` +
      `<div class="user-emoji-strip">${selectedIds
        .map((id) => {
          const item = ALL_EMOJIS_BY_ID.get(id);
          return item
            ? `<span class="user-emoji-chip" title="${escapeHtml(item.label)}">${renderEmojiVisualHtml(item, { className: 'settings-emoji-visual' })}</span>`
            : '';
        })
        .join('')}</div>`;

    gridEl.innerHTML = ALL_EMOJIS.map((item) => {
      const idx = selectedIds.indexOf(item.id);
      const isSelected = idx !== -1;
      return `
        <button
          type="button"
          class="emoji-36-cell ${isSelected ? 'is-selected' : ''}"
          data-user-emoji-id="${escapeHtml(item.id)}"
          title="${escapeHtml(item.label)} (${escapeHtml(item.emoji)})"
        >
          ${isSelected ? `<span class="emoji-slot-badge">${idx + 1}</span>` : ''}
          ${renderEmojiVisualHtml(item, { className: 'settings-emoji-visual' })}
          <span class="emoji-36-label">${escapeHtml(item.label)}</span>
        </button>
      `;
    }).join('');

    for (const btn of gridEl.querySelectorAll('[data-user-emoji-id]')) {
      btn.addEventListener('click', () => {
        const id = btn.dataset.userEmojiId;
        const pos = selectedIds.indexOf(id);
        if (pos !== -1) {
          if (selectedIds.length <= 1) {
            showToast('至少保留 1 枚常用表情');
            return;
          }
          selectedIds.splice(pos, 1);
        } else {
          if (selectedIds.length >= 9) {
            showToast('最多只能选择 9 枚表情，请先取消 1 枚再选');
            return;
          }
          selectedIds.push(id);
        }
        if (msgEl) msgEl.textContent = '';
        renderPersonalEmojiPicker();
      });
    }
  }

  resetBtn?.addEventListener('click', () => {
    const defIds =
      Array.isArray(SITE_CONFIG.features?.defaultEmojiSlots) &&
      SITE_CONFIG.features.defaultEmojiSlots.length
        ? SITE_CONFIG.features.defaultEmojiSlots
        : DEFAULT_NINE_EMOJI_IDS;
    selectedIds = [...defIds];
    renderPersonalEmojiPicker();
    if (msgEl) msgEl.textContent = '已恢复默认 9 枚（点击保存生效）';
  });

  saveBtn?.addEventListener('click', async () => {
    if (!selectedIds.length) return;
    saveBtn.disabled = true;
    saveBtn.textContent = '保存中…';
    if (msgEl) msgEl.textContent = '';
    try {
      const res = await apiFetch('/nian/api/profile', {
        method: 'PUT',
        body: { emojiSlots: selectedIds },
      });
      if (res?.user) {
        setCachedUser(res.user);
        onUserUpdated?.(res.user);
      }
      if (res?.token) setStoredToken(res.token);
      if (msgEl) msgEl.textContent = '已保存';
      showToast('常用 9 枚表情已保存');
    } catch (err) {
      if (msgEl) msgEl.textContent = err?.message || '保存失败';
      showToast(err?.message || '保存表情失败');
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = '保存我的 9 枚表情';
    }
  });

  return {
    syncFromUser(user) {
      selectedIds = getUserEmojiList(user).map((x) => x.id);
      renderPersonalEmojiPicker();
    },
  };
}

// =========================================================================
// 2. Admin Site Appearance, Uploads, 36-Emoji Library, Policies & Invites
// =========================================================================
export function initAdminSiteControls({ showToast }) {
  wireSimpleDrawer('site-basic-toggle', 'site-basic-drawer');
  wireSimpleDrawer('site-brand-toggle', 'site-brand-drawer');
  wireSimpleDrawer('site-emoji-toggle', 'site-emoji-drawer');
  wireSimpleDrawer('site-policy-toggle', 'site-policy-drawer');
  wireSimpleDrawer('invites-toggle', 'invites-drawer');

  let adminSite = null;
  let adminDigest = null;
  let adminAssets = {};
  let editingEmojiId = '';

  const nameInput = document.getElementById('site-name-input');
  const shortNameInput = document.getElementById('site-short-name-input');
  const writeTitleInput = document.getElementById('site-write-title-input');
  const tzSelect = document.getElementById('site-tz-select');
  const descInput = document.getElementById('site-desc-input');
  const basicForm = document.getElementById('site-basic-form');
  const basicMsg = document.getElementById('site-basic-msg');
  const basicSave = document.getElementById('site-basic-save');

  const logoModeSelect = document.getElementById('site-logo-mode');
  const logoInvertCheck = document.getElementById('site-logo-invert');
  const logoPreview = document.getElementById('brand-logo-preview');
  const iconPreview = document.getElementById('brand-icon-preview');
  const sharePreview = document.getElementById('brand-share-preview');
  const brandMsg = document.getElementById('site-brand-msg');

  const emojiStyleSelect = document.getElementById('site-emoji-style');
  const adminEmojiGrid = document.getElementById('admin-emoji-grid');
  const adminEmojiEditor = document.getElementById('admin-emoji-editor');
  const adminEmojiEditPreview = document.getElementById('admin-emoji-edit-preview');
  const adminEmojiEditTitle = document.getElementById('admin-emoji-edit-title');
  const adminEmojiLabel = document.getElementById('admin-emoji-label');
  const adminEmojiChar = document.getElementById('admin-emoji-char');
  const adminEmojiAliases = document.getElementById('admin-emoji-aliases');
  const adminEmojiFile = document.getElementById('admin-emoji-file');
  const siteEmojiMsg = document.getElementById('site-emoji-msg');

  const policyForm = document.getElementById('site-policy-form');
  const policyMsg = document.getElementById('site-policy-msg');
  const policySave = document.getElementById('site-policy-save');
  const visibilitySelect = document.getElementById('site-visibility-select');
  const regModeSelect = document.getElementById('site-reg-mode-select');
  const maxUsersInput = document.getElementById('site-max-users-input');
  const footerHomeSelect = document.getElementById('site-footer-home-select');
  const defaultTagPublicCheck = document.getElementById('site-default-tag-public');
  const ambientCheck = document.getElementById('site-ambient-header');
  const showAuthorPickerCheck = document.getElementById('site-show-author-picker');
  const guestEnabledCheck = document.getElementById('site-guest-banner-enabled');
  const guestTitleInput = document.getElementById('site-guest-title');
  const guestDescInput = document.getElementById('site-guest-desc');
  const footerCustomTextInput = document.getElementById('site-footer-custom-text');
  const digestSubjectTplInput = document.getElementById('site-digest-subject-tpl');
  const dailyDigestSubjectTplInput = document.getElementById('site-daily-digest-subject-tpl');

  const inviteNoteInput = document.getElementById('invite-note-input');
  const inviteHoursSelect = document.getElementById('invite-hours-select');
  const inviteCreateBtn = document.getElementById('invite-create-btn');
  const inviteLatestBox = document.getElementById('invite-latest-box');
  const invitesListEl = document.getElementById('invites-list');

  function applyAdminDataToUI() {
    if (!adminSite) return;
    if (nameInput) nameInput.value = adminSite.name || '';
    if (shortNameInput) shortNameInput.value = adminSite.shortName || '';
    if (writeTitleInput) writeTitleInput.value = adminSite.writeTitle || '';
    if (descInput) descInput.value = adminSite.description || '';
    if (tzSelect) {
      const tzKey = `${adminSite.timezone?.offsetMinutes ?? 480}|${adminSite.timezone?.iana || 'Asia/Shanghai'}|${adminSite.timezone?.label || '东八区'}`;
      const match = Array.from(tzSelect.options).find((o) => o.value.startsWith(`${adminSite.timezone?.offsetMinutes ?? 480}|`));
      if (match) tzSelect.value = match.value;
      else if (Array.from(tzSelect.options).some((o) => o.value === tzKey)) tzSelect.value = tzKey;
    }

    if (logoModeSelect) logoModeSelect.value = adminSite.logo?.mode || 'nian-svg';
    if (logoInvertCheck) logoInvertCheck.checked = Boolean(adminSite.logo?.invertInDark);
    renderBrandPreviews();

    if (emojiStyleSelect) emojiStyleSelect.value = adminSite.features?.emojiStyle || 'ink-wash';
    renderAdminEmojiGrid();

    if (visibilitySelect) visibilitySelect.value = adminSite.privacy?.siteVisibility || 'public_plaza';
    if (regModeSelect) regModeSelect.value = adminSite.auth?.registrationMode || 'closed';
    if (maxUsersInput) maxUsersInput.value = String(adminSite.auth?.maxUsers ?? 12);
    if (footerHomeSelect) {
      const v = adminSite.footer?.showHomeLink;
      footerHomeSelect.value = v === true ? 'true' : v === false ? 'false' : 'auto';
    }
    if (defaultTagPublicCheck) defaultTagPublicCheck.checked = adminSite.privacy?.defaultTagPublic !== false;
    if (ambientCheck) ambientCheck.checked = adminSite.features?.ambientHeader !== false;
    if (showAuthorPickerCheck) showAuthorPickerCheck.checked = adminSite.login?.showAuthorPicker !== false;
    if (guestEnabledCheck) guestEnabledCheck.checked = adminSite.guestBanner?.enabled !== false;
    if (guestTitleInput) guestTitleInput.value = adminSite.guestBanner?.title || '';
    if (guestDescInput) guestDescInput.value = adminSite.guestBanner?.description || '';
    if (footerCustomTextInput) footerCustomTextInput.value = adminSite.footer?.customText || '';
    if (digestSubjectTplInput) {
      digestSubjectTplInput.value = adminDigest?.subjectTemplate || '';
    }
    if (dailyDigestSubjectTplInput) {
      dailyDigestSubjectTplInput.value = adminDigest?.dailySubjectTemplate || '';
    }
  }

  function renderBrandPreviews() {
    if (!adminSite) return;
    if (logoPreview) {
      if (adminSite.logo?.mode === 'image' && adminSite.logo?.imageUrl) {
        logoPreview.innerHTML = `<img src="${escapeHtml(adminSite.logo.imageUrl)}" alt="Logo" />`;
      } else {
        logoPreview.innerHTML = `<span class="brand-preview-text">${escapeHtml(adminSite.name || '念')}</span>`;
      }
    }
    if (iconPreview) {
      const src = adminSite.icons?.icon192 || '/nian/assets/icons/nian-icon-192.png';
      iconPreview.innerHTML = `<img src="${escapeHtml(src)}" alt="App Icon" />`;
    }
    if (sharePreview) {
      const src = adminSite.shareImage || adminSite.icons?.icon512 || '/nian/assets/icons/nian-icon-512.png';
      sharePreview.innerHTML = `<img src="${escapeHtml(src)}" alt="Share Cover" />`;
    }
  }

  function getAdminEmojiItem(id) {
    const preset = EMOJI_PRESET_CATALOG.find((p) => p.id === id);
    if (!preset) return null;
    const ov = adminSite?.features?.emojiOverrides?.[id] || {};
    const customSrc = adminSite?.features?.customEmojiImages?.[id] || '';
    return {
      ...preset,
      label: ov.label || preset.label,
      emoji: ov.emoji || preset.emoji,
      aliases: Array.isArray(ov.aliases) ? ov.aliases : preset.aliases || [],
      src: customSrc,
    };
  }

  function renderAdminEmojiGrid() {
    if (!adminEmojiGrid || !adminSite) return;
    const style = emojiStyleSelect?.value || adminSite.features?.emojiStyle || 'ink-wash';
    adminEmojiGrid.innerHTML = EMOJI_PRESET_CATALOG.map((preset) => {
      const item = getAdminEmojiItem(preset.id);
      const hasCustom = Boolean(adminAssets[`emoji:${preset.id}`]);
      return `
        <button
          type="button"
          class="emoji-36-cell ${editingEmojiId === preset.id ? 'is-selected' : ''} ${hasCustom ? 'has-custom-img' : ''}"
          data-admin-emoji-id="${escapeHtml(preset.id)}"
          title="${escapeHtml(item.label)} (${escapeHtml(item.emoji)})"
        >
          ${hasCustom ? '<span class="emoji-custom-dot" title="已上传自定义图"></span>' : ''}
          ${renderEmojiVisualHtml(item, { className: 'settings-emoji-visual', styleOverride: style === 'off' ? 'ink-wash' : style })}
          <span class="emoji-36-label">${escapeHtml(item.label)}</span>
        </button>
      `;
    }).join('');

    for (const btn of adminEmojiGrid.querySelectorAll('[data-admin-emoji-id]')) {
      btn.addEventListener('click', () => {
        editingEmojiId = btn.dataset.adminEmojiId || '';
        renderAdminEmojiGrid();
        openAdminEmojiEditor(editingEmojiId);
      });
    }
  }

  function openAdminEmojiEditor(id) {
    if (!adminEmojiEditor) return;
    const item = getAdminEmojiItem(id);
    if (!item) {
      adminEmojiEditor.classList.add('hidden');
      return;
    }
    adminEmojiEditor.classList.remove('hidden');
    const style = emojiStyleSelect?.value || adminSite?.features?.emojiStyle || 'ink-wash';
    if (adminEmojiEditPreview) {
      adminEmojiEditPreview.innerHTML = renderEmojiVisualHtml(item, {
        className: 'settings-emoji-visual is-lg',
        styleOverride: style === 'off' ? 'ink-wash' : style,
      });
    }
    if (adminEmojiEditTitle) adminEmojiEditTitle.textContent = `编辑表情：${item.label}（${item.id}）`;
    if (adminEmojiLabel) adminEmojiLabel.value = item.label;
    if (adminEmojiChar) adminEmojiChar.value = item.emoji;
    if (adminEmojiAliases) adminEmojiAliases.value = (item.aliases || []).join(', ');
  }

  async function saveAdminSitePatch(patch, msgEl, btnEl, origLabel) {
    if (btnEl) {
      btnEl.disabled = true;
      btnEl.textContent = '保存中…';
    }
    if (msgEl) msgEl.textContent = '';
    try {
      const res = await apiFetch('/nian/api/admin/site', { method: 'PUT', body: patch });
      adminSite = res.site;
      adminDigest = res.digest;
      adminAssets = res.assets || {};
      cacheRuntimeSiteConfig(adminSite);
      invalidateClientReadingCaches({ refreshSwShells: true });
      applyAdminDataToUI();
      if (msgEl) msgEl.textContent = '已保存并实时生效';
      showToast('站点配置已更新');
    } catch (err) {
      if (msgEl) msgEl.textContent = err?.message || '保存失败';
      showToast(err?.message || '保存站点配置失败');
    } finally {
      if (btnEl) {
        btnEl.disabled = false;
        btnEl.textContent = origLabel;
      }
    }
  }

  basicForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    const [offsetStr, iana, label] = String(tzSelect?.value || '480|Asia/Shanghai|东八区').split('|');
    saveAdminSitePatch(
      {
        site: {
          name: nameInput?.value.trim() || '念',
          shortName: shortNameInput?.value.trim() || nameInput?.value.trim() || '念',
          writeTitle: writeTitleInput?.value.trim() || '写',
          description: descInput?.value.trim() || '',
        },
        timezone: {
          offsetMinutes: Number.isFinite(Number(offsetStr)) ? Number(offsetStr) : 480,
          iana: iana || 'Asia/Shanghai',
          label: label || 'UTC+8',
        },
      },
      basicMsg,
      basicSave,
      '保存基本信息'
    );
  });

  document.getElementById('site-logo-mode-save')?.addEventListener('click', (e) => {
    saveAdminSitePatch(
      {
        site: {
          logo: {
            mode: logoModeSelect?.value || 'nian-svg',
            invertInDark: Boolean(logoInvertCheck?.checked),
          },
        },
      },
      brandMsg,
      e.currentTarget,
      '保存抬头样式'
    );
  });

  // Upload custom Logo (SVG/PNG/WebP/JPG/GIF)
  const logoFileInput = document.getElementById('brand-logo-file');
  document.getElementById('brand-logo-upload-btn')?.addEventListener('click', () => logoFileInput?.click());
  logoFileInput?.addEventListener('change', async () => {
    const file = logoFileInput.files?.[0];
    logoFileInput.value = '';
    if (!file) return;
    if (brandMsg) brandMsg.textContent = '正在处理 Logo…';
    try {
      const prepared = await prepareContainedImage(file, {
        maxDim: 360,
        maxBytes: 250 * 1024,
        preserveSvgAndGif: true,
      });
      const res = await apiFetch('/nian/api/admin/site/assets', {
        method: 'POST',
        body: { assets: [{ key: 'logo', ...prepared }] },
      });
      adminSite = res.site;
      adminAssets = res.assets || {};
      // Automatically switch logo mode to 'image' after uploading custom logo
      const modeRes = await apiFetch('/nian/api/admin/site', {
        method: 'PUT',
        body: { site: { logo: { mode: 'image', invertInDark: Boolean(logoInvertCheck?.checked) } } },
      });
      adminSite = modeRes.site;
      adminAssets = modeRes.assets || {};
      cacheRuntimeSiteConfig(adminSite);
      invalidateClientReadingCaches({ refreshSwShells: true });
      applyAdminDataToUI();
      if (brandMsg) brandMsg.textContent = 'Logo 已上传并启用';
      showToast('自定义 Logo 已更新');
    } catch (err) {
      if (brandMsg) brandMsg.textContent = err?.message || '上传失败';
      showToast(err?.message || '上传 Logo 失败');
    }
  });

  document.getElementById('brand-logo-reset-btn')?.addEventListener('click', async () => {
    try {
      await apiFetch('/nian/api/admin/site/assets?key=logo', { method: 'DELETE' });
      const res = await apiFetch('/nian/api/admin/site', {
        method: 'PUT',
        body: { site: { logo: { mode: 'nian-svg' } } },
      });
      adminSite = res.site;
      adminAssets = res.assets || {};
      cacheRuntimeSiteConfig(adminSite);
      invalidateClientReadingCaches({ refreshSwShells: true });
      applyAdminDataToUI();
      showToast('已恢复默认「念」Logo');
    } catch (err) {
      showToast(err?.message || '恢复失败');
    }
  });

  // 1-Click Full Icon Pack Upload (SVG/PNG/WebP/JPG/GIF -> 64/180/192/512 PNG + SVG)
  const iconFileInput = document.getElementById('brand-icon-file');
  document.getElementById('brand-icon-upload-btn')?.addEventListener('click', () => iconFileInput?.click());
  iconFileInput?.addEventListener('change', async () => {
    const file = iconFileInput.files?.[0];
    iconFileInput.value = '';
    if (!file) return;
    if (brandMsg) brandMsg.textContent = '正在生成多尺寸图标套装…';
    try {
      const dataUrl = await fileToBase64(file);
      const [p64, p180, p192, p512] = await Promise.all([
        rasterizeSquareAsset(dataUrl, 64, { maxBytes: 120 * 1024 }),
        rasterizeSquareAsset(dataUrl, 180, { maxBytes: 240 * 1024 }),
        rasterizeSquareAsset(dataUrl, 192, { maxBytes: 240 * 1024 }),
        rasterizeSquareAsset(dataUrl, 512, { maxBytes: 360 * 1024 }),
      ]);
      const assets = [
        { key: 'favicon-64', ...p64 },
        { key: 'icon-180', ...p180 },
        { key: 'icon-192', ...p192 },
        { key: 'icon-512', ...p512 },
      ];
      const isSvgUpload = (file.type || '').toLowerCase() === 'image/svg+xml' && file.size <= 128 * 1024;
      if (isSvgUpload) {
        assets.push({ key: 'favicon-svg', mimeType: 'image/svg+xml', dataBase64: dataUrl });
      }
      let res = await apiFetch('/nian/api/admin/site/assets', {
        method: 'POST',
        body: { assets },
      });
      // Remove stale SVG favicon if user replaced an SVG icon pack with a raster image
      if (!isSvgUpload && adminAssets['favicon-svg']) {
        res = await apiFetch('/nian/api/admin/site/assets?key=favicon-svg', { method: 'DELETE' });
      }
      adminSite = res.site;
      adminAssets = res.assets || {};
      cacheRuntimeSiteConfig(adminSite);
      invalidateClientReadingCaches({ refreshSwShells: true });
      applyAdminDataToUI();
      if (brandMsg) brandMsg.textContent = '全套 Favicon 与 App 图标已生成并生效';
      showToast('站点图标套装已更新');
    } catch (err) {
      if (brandMsg) brandMsg.textContent = err?.message || '上传失败';
      showToast(err?.message || '生成图标套装失败');
    }
  });

  document.getElementById('brand-icon-reset-btn')?.addEventListener('click', async () => {
    try {
      const res = await apiFetch(
        '/nian/api/admin/site/assets?key=favicon-svg,favicon-64,icon-180,icon-192,icon-512,desktop-512',
        { method: 'DELETE' }
      );
      adminSite = res.site;
      adminAssets = res.assets || {};
      cacheRuntimeSiteConfig(adminSite);
      invalidateClientReadingCaches({ refreshSwShells: true });
      applyAdminDataToUI();
      showToast('已恢复默认站点图标');
    } catch (err) {
      showToast(err?.message || '恢复失败');
    }
  });

  // Share Cover Image Upload
  const shareFileInput = document.getElementById('brand-share-file');
  document.getElementById('brand-share-upload-btn')?.addEventListener('click', () => shareFileInput?.click());
  shareFileInput?.addEventListener('change', async () => {
    const file = shareFileInput.files?.[0];
    shareFileInput.value = '';
    if (!file) return;
    if (brandMsg) brandMsg.textContent = '正在处理分享封面图…';
    try {
      const dataUrl = await fileToBase64(file);
      const p512 = await rasterizeSquareAsset(dataUrl, 512, { maxBytes: 360 * 1024 });
      const res = await apiFetch('/nian/api/admin/site/assets', {
        method: 'POST',
        body: { assets: [{ key: 'share-image', ...p512 }] },
      });
      adminSite = res.site;
      adminAssets = res.assets || {};
      cacheRuntimeSiteConfig(adminSite);
      invalidateClientReadingCaches({ refreshSwShells: true });
      applyAdminDataToUI();
      if (brandMsg) brandMsg.textContent = '分享封面图已更新';
      showToast('分享封面图已更新');
    } catch (err) {
      if (brandMsg) brandMsg.textContent = err?.message || '上传失败';
      showToast(err?.message || '上传分享封面失败');
    }
  });

  document.getElementById('brand-share-reset-btn')?.addEventListener('click', async () => {
    try {
      const res = await apiFetch('/nian/api/admin/site/assets?key=share-image', { method: 'DELETE' });
      adminSite = res.site;
      adminAssets = res.assets || {};
      cacheRuntimeSiteConfig(adminSite);
      invalidateClientReadingCaches({ refreshSwShells: true });
      applyAdminDataToUI();
      showToast('已恢复默认分享封面图');
    } catch (err) {
      showToast(err?.message || '恢复失败');
    }
  });

  // Admin 36-Emoji Library Controls
  emojiStyleSelect?.addEventListener('change', () => {
    renderAdminEmojiGrid();
    if (editingEmojiId) openAdminEmojiEditor(editingEmojiId);
  });

  document.getElementById('site-emoji-style-save')?.addEventListener('click', (e) => {
    saveAdminSitePatch(
      { features: { emojiStyle: emojiStyleSelect?.value || 'ink-wash' } },
      siteEmojiMsg,
      e.currentTarget,
      '保存风格设置'
    );
  });

  document.getElementById('admin-emoji-upload-btn')?.addEventListener('click', () => {
    if (!editingEmojiId) return;
    adminEmojiFile?.click();
  });

  adminEmojiFile?.addEventListener('change', async () => {
    const file = adminEmojiFile.files?.[0];
    adminEmojiFile.value = '';
    if (!file || !editingEmojiId) return;
    if (siteEmojiMsg) siteEmojiMsg.textContent = '正在上传表情图片…';
    try {
      const prepared = await prepareContainedImage(file, {
        maxDim: 96,
        maxBytes: 124 * 1024,
        preserveSvgAndGif: true,
      });
      const res = await apiFetch('/nian/api/admin/site/assets', {
        method: 'POST',
        body: { assets: [{ key: `emoji:${editingEmojiId}`, ...prepared }] },
      });
      adminSite = res.site;
      adminAssets = res.assets || {};
      cacheRuntimeSiteConfig(adminSite);
      invalidateClientReadingCaches({ refreshSwShells: true });
      renderAdminEmojiGrid();
      openAdminEmojiEditor(editingEmojiId);
      if (siteEmojiMsg) siteEmojiMsg.textContent = '自定义表情图片已上传';
      showToast('表情图片已更新');
    } catch (err) {
      if (siteEmojiMsg) siteEmojiMsg.textContent = err?.message || '上传失败';
      showToast(err?.message || '上传表情图片失败');
    }
  });

  document.getElementById('admin-emoji-reset-img-btn')?.addEventListener('click', async () => {
    if (!editingEmojiId) return;
    try {
      const res = await apiFetch(`/nian/api/admin/site/assets?key=${encodeURIComponent(`emoji:${editingEmojiId}`)}`, {
        method: 'DELETE',
      });
      adminSite = res.site;
      adminAssets = res.assets || {};
      cacheRuntimeSiteConfig(adminSite);
      invalidateClientReadingCaches({ refreshSwShells: true });
      renderAdminEmojiGrid();
      openAdminEmojiEditor(editingEmojiId);
      showToast('已清除该槽位自定义图片');
    } catch (err) {
      showToast(err?.message || '清除失败');
    }
  });

  document.getElementById('admin-emoji-save-meta-btn')?.addEventListener('click', (e) => {
    if (!editingEmojiId || !adminSite) return;
    const nextOverrides = { ...(adminSite.features?.emojiOverrides || {}) };
    const aliases = String(adminEmojiAliases?.value || '')
      .split(/[,，\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    nextOverrides[editingEmojiId] = {
      label: adminEmojiLabel?.value.trim() || undefined,
      emoji: adminEmojiChar?.value.trim() || undefined,
      aliases,
    };
    saveAdminSitePatch(
      { features: { emojiOverrides: nextOverrides } },
      siteEmojiMsg,
      e.currentTarget,
      '保存该表情'
    );
  });

  // Policy Form
  policyForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    const footerHomeVal =
      footerHomeSelect?.value === 'true'
        ? true
        : footerHomeSelect?.value === 'false'
          ? false
          : 'auto';
    saveAdminSitePatch(
      {
        privacy: {
          siteVisibility: visibilitySelect?.value === 'private_site' ? 'private_site' : 'public_plaza',
          defaultTagPublic: Boolean(defaultTagPublicCheck?.checked),
        },
        auth: {
          registrationMode: regModeSelect?.value || 'closed',
          maxUsers: Number.parseInt(String(maxUsersInput?.value || '12'), 10) || 12,
        },
        features: {
          ambientHeader: Boolean(ambientCheck?.checked),
        },
        login: {
          showAuthorPicker: Boolean(showAuthorPickerCheck?.checked),
        },
        guestBanner: {
          enabled: Boolean(guestEnabledCheck?.checked),
          title: guestTitleInput?.value.trim() || '落笔 · 进入写作',
          description: guestDescInput?.value.trim() || '',
        },
        footer: {
          showHomeLink: footerHomeVal,
          customText: footerCustomTextInput?.value.trim() || '',
        },
        digest: {
          subjectTemplate: digestSubjectTplInput?.value.trim() || '',
          dailySubjectTemplate: dailyDigestSubjectTplInput?.value.trim() || '',
        },
      },
      policyMsg,
      policySave,
      '保存策略设置'
    );
  });

  // Invites Management
  async function loadInvites() {
    if (!invitesListEl) return;
    try {
      const res = await apiFetch('/nian/api/auth/invites');
      renderInvitesList(res?.invites || []);
    } catch {
      invitesListEl.innerHTML = '';
    }
  }

  function renderInvitesList(invites) {
    if (!invitesListEl) return;
    if (!invites.length) {
      invitesListEl.innerHTML = '<li class="invite-empty">暂无邀请码记录</li>';
      return;
    }
    const now = Date.now();
    invitesListEl.innerHTML = invites
      .map((inv) => {
        const isRevoked = Boolean(inv.revokedAt);
        const isExpired = Boolean(inv.expiresAt && inv.expiresAt < now);
        const isUsedUp = inv.usedCount >= inv.maxUses;
        const active = !isRevoked && !isExpired && !isUsedUp;
        const statusText = isRevoked
          ? '已作废'
          : isUsedUp
            ? '已使用'
            : isExpired
              ? '已过期'
              : `有效 (${inv.usedCount}/${inv.maxUses})`;
        const inviteUrl = `${window.location.origin}/nian/write/?invite=${encodeURIComponent(inv.code)}`;
        return `
          <li class="invite-row ${active ? '' : 'is-inactive'}">
            <div class="invite-row-main">
              <code class="invite-code-tag">${escapeHtml(inv.code)}</code>
              ${inv.note ? `<span class="invite-note">${escapeHtml(inv.note)}</span>` : ''}
              <span class="invite-status">${statusText}</span>
            </div>
            <div class="invite-row-actions">
              ${active ? `<button type="button" class="author-email-edit-btn" data-copy-invite="${escapeHtml(inviteUrl)}">复制链接</button>` : ''}
              ${active ? `<button type="button" class="author-email-edit-btn is-danger" data-revoke-invite="${escapeHtml(inv.code)}">作废</button>` : ''}
            </div>
          </li>
        `;
      })
      .join('');

    for (const btn of invitesListEl.querySelectorAll('[data-copy-invite]')) {
      btn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(btn.dataset.copyInvite || '');
          showToast('邀请链接已复制');
        } catch {
          showToast('复制失败，请手动复制');
        }
      });
    }
    for (const btn of invitesListEl.querySelectorAll('[data-revoke-invite]')) {
      btn.addEventListener('click', async () => {
        const code = btn.dataset.revokeInvite || '';
        try {
          await apiFetch(`/nian/api/auth/invites?code=${encodeURIComponent(code)}`, { method: 'DELETE' });
          showToast('邀请码已作废');
          loadInvites();
        } catch (err) {
          showToast(err?.message || '作废失败');
        }
      });
    }
  }

  inviteCreateBtn?.addEventListener('click', async () => {
    inviteCreateBtn.disabled = true;
    inviteCreateBtn.textContent = '生成中…';
    try {
      const res = await apiFetch('/nian/api/auth/invites', {
        method: 'POST',
        body: {
          note: inviteNoteInput?.value.trim() || '',
          expiresInHours: Number(inviteHoursSelect?.value || 72),
          maxUses: 1,
        },
      });
      if (inviteNoteInput) inviteNoteInput.value = '';
      const inv = res?.invite;
      if (inv && inviteLatestBox) {
        const link = `${window.location.origin}/nian/write/?invite=${encodeURIComponent(inv.code)}`;
        inviteLatestBox.innerHTML = `
          <span>新邀请链接：<code>${escapeHtml(link)}</code></span>
          <button type="button" class="btn-secondary" id="copy-latest-invite">复制</button>
        `;
        inviteLatestBox.classList.remove('hidden');
        document.getElementById('copy-latest-invite')?.addEventListener('click', async () => {
          try {
            await navigator.clipboard.writeText(link);
            showToast('邀请链接已复制');
          } catch {
            showToast('请手动复制链接');
          }
        });
      }
      showToast('邀请链接已生成');
      loadInvites();
    } catch (err) {
      showToast(err?.message || '生成邀请码失败');
    } finally {
      inviteCreateBtn.disabled = false;
      inviteCreateBtn.textContent = '生成邀请链接';
    }
  });

  return {
    async load() {
      try {
        const res = await apiFetch('/nian/api/admin/site');
        adminSite = res.site;
        adminDigest = res.digest;
        adminAssets = res.assets || {};
        cacheRuntimeSiteConfig(adminSite);
        applyAdminDataToUI();
      } catch {
        // ignore
      }
      loadInvites();
    },
  };
}

export const AUTHOR_COLORS = [
  { id: 'orange', name: '淡橙', dot: '#edbe9f', text: '#b47047', darkText: '#e6ae89' },
  { id: 'rose', name: '烟粉', dot: '#e8b8be', text: '#b06a74', darkText: '#e3a8b0' },
  { id: 'amber', name: '暖杏', dot: '#e9d09b', text: '#9e7d3b', darkText: '#e1c386' },
  { id: 'olive', name: '苔绿', dot: '#c6d4a8', text: '#6e8149', darkText: '#b5c690' },
  { id: 'sage', name: '青竹', dot: '#a8cebc', text: '#4f846e', darkText: '#96c2ad' },
  { id: 'teal', name: '松石', dot: '#9fc9cd', text: '#4b7e85', darkText: '#8fc0c5' },
  { id: 'blue', name: '天蓝', dot: '#9fc1ed', text: '#547daa', darkText: '#95b9e6' },
  { id: 'indigo', name: '靛蓝', dot: '#aab6dc', text: '#5b6b9b', darkText: '#a5b2db' },
  { id: 'lavender', name: '丁香', dot: '#c7b6de', text: '#7b669b', darkText: '#c0addb' },
  { id: 'plum', name: '藕紫', dot: '#d6b4cc', text: '#946387', darkText: '#cfa8c3' },
  { id: 'terracotta', name: '陶红', dot: '#dfaea2', text: '#a86555', darkText: '#d9a193' },
  { id: 'slate', name: '青灰', dot: '#bfc5cc', text: '#68717c', darkText: '#b0b8c2' },
];

const COLOR_MAP = new Map(AUTHOR_COLORS.map((c) => [c.id, c]));

export function getAuthorColor(id) {
  return COLOR_MAP.get(id) || AUTHOR_COLORS[0];
}

export function applyAuthorAccent(colorId) {
  const c = getAuthorColor(colorId);
  const isDark = document.documentElement.dataset.theme === 'dark';
  document.documentElement.style.setProperty('--accent', isDark ? c.darkText : c.text);
  document.documentElement.style.setProperty('--accent-soft', c.dot);
}

export function pickFirstAvailableColor(takenIds = new Set(), preferred = 'blue') {
  if (preferred && COLOR_MAP.has(preferred) && !takenIds.has(preferred)) {
    return preferred;
  }
  const found = AUTHOR_COLORS.find((c) => !takenIds.has(c.id));
  return found ? found.id : '';
}

/**
 * Renders the 2-row x 6-column restrained dot color picker:
 * - Only the selected color displays its short Chinese name label.
 * - Unselected colors show only the circular dot.
 * - Taken colors are disabled with a subtle dimmed & diagonal-slash visual cue.
 */
export function renderColorPicker(containerEl, { selected = '', takenIds = new Set(), onChange } = {}) {
  if (!containerEl) return;

  containerEl.innerHTML = AUTHOR_COLORS.map((c) => {
    const isTaken = takenIds.has(c.id);
    const isSelected = !isTaken && selected === c.id;
    const classes = ['color-dot-item'];
    if (isSelected) classes.push('is-selected');
    if (isTaken) classes.push('is-taken');

    const title = isTaken ? `${c.name}（已被其他作者使用）` : c.name;

    return `
      <button
        type="button"
        class="${classes.join(' ')}"
        data-color-id="${c.id}"
        role="radio"
        aria-checked="${isSelected ? 'true' : 'false'}"
        aria-disabled="${isTaken ? 'true' : 'false'}"
        aria-label="${title}"
        title="${title}"
        ${isTaken ? 'disabled' : ''}
        style="--swatch-dot: ${c.dot}; --swatch-text: ${c.text}; --swatch-text-dark: ${c.darkText};"
      >
        <span class="color-dot-circle" aria-hidden="true"></span>
        <span class="color-dot-name">${isSelected ? c.name : ''}</span>
      </button>
    `;
  }).join('');

  for (const btn of containerEl.querySelectorAll('.color-dot-item:not(:disabled)')) {
    btn.addEventListener('click', () => {
      const nextId = btn.dataset.colorId;
      if (!nextId || takenIds.has(nextId)) return;
      renderColorPicker(containerEl, { selected: nextId, takenIds, onChange });
      if (typeof onChange === 'function') {
        onChange(nextId);
      }
    });
  }
}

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
const VALID_IDS = new Set(AUTHOR_COLORS.map((c) => c.id));

export function isValidAuthorColor(value) {
  return typeof value === 'string' && VALID_IDS.has(value);
}

export function normalizeAuthorColor(value, fallback = 'orange') {
  return isValidAuthorColor(value) ? value : fallback;
}

export function getAuthorColor(value) {
  return COLOR_MAP.get(value) || AUTHOR_COLORS[0];
}

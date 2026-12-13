/**
 * 36-emoji minimalist paper-and-ink SVG preset catalog (6×6 grid).
 * Original artwork licensed under MIT for 「念」.
 * Supports two rendering styles:
 *   - 'ink-wash' (水墨淡彩): warm paper wash fills + restrained terracotta/slate accents
 *   - 'ink-line' (纸墨细线): pure fine-line ink strokes with minimal accent blush
 *
 * Every user selects up to 9 emojis (3×3) for their writing toolbar;
 * reading views render all 36 emojis (plus any admin-uploaded custom images).
 */

export const DEFAULT_NINE_EMOJI_IDS = [
  'hug',
  'kiss',
  'pleading',
  'sob',
  'sigh',
  'shy',
  'heart',
  'broken-heart',
  'grin',
];

export const EMOJI_PRESET_CATALOG = [
  // Row 1: 暖与喜 (6)
  { id: 'hug', group: '暖与喜', label: '拥抱', emoji: '🤗', aliases: ['🫂'] },
  { id: 'smile', group: '暖与喜', label: '微笑', emoji: '🙂', aliases: [] },
  { id: 'grin', group: '暖与喜', label: '憨笑', emoji: '😄', aliases: ['😁'] },
  { id: 'giggle', group: '暖与喜', label: '偷笑', emoji: '🤭', aliases: ['🫢'] },
  { id: 'kiss', group: '暖与喜', label: '亲亲', emoji: '😚', aliases: ['😘'] },
  { id: 'heart', group: '暖与喜', label: '爱心', emoji: '❤️', aliases: ['❤'] },

  // Row 2: 哀与倦 (6)
  { id: 'sigh', group: '哀与倦', label: '叹气', emoji: '😔', aliases: ['😮‍💨'] },
  { id: 'shy', group: '哀与倦', label: '委屈', emoji: '🥹', aliases: [] },
  { id: 'pleading', group: '哀与倦', label: '可怜', emoji: '🥺', aliases: [] },
  { id: 'sob', group: '哀与倦', label: '大哭', emoji: '😭', aliases: [] },
  { id: 'broken-heart', group: '哀与倦', label: '心碎', emoji: '💔', aliases: [] },
  { id: 'sleepy', group: '哀与倦', label: '犯困', emoji: '😪', aliases: ['😴'] },

  // Row 3: 思与悟 (6)
  { id: 'think', group: '思与悟', label: '思考', emoji: '🤔', aliases: [] },
  { id: 'idea', group: '思与悟', label: '灵光', emoji: '💡', aliases: [] },
  { id: 'surprised', group: '思与悟', label: '惊讶', emoji: '😮', aliases: ['😲'] },
  { id: 'confused', group: '思与悟', label: '困惑', emoji: '😕', aliases: ['🫤'] },
  { id: 'blank', group: '思与悟', label: '发呆', emoji: '😶', aliases: ['😐'] },
  { id: 'sparkle', group: '思与悟', label: '星火', emoji: '✨', aliases: [] },

  // Row 4: 嗔与趣 (6)
  { id: 'sweat', group: '嗔与趣', label: '汗颜', emoji: '😅', aliases: [] },
  { id: 'facepalm', group: '嗔与趣', label: '捂脸', emoji: '🤦', aliases: ['🙈'] },
  { id: 'meh', group: '嗔与趣', label: '撇嘴', emoji: '😒', aliases: [] },
  { id: 'angry', group: '嗔与趣', label: '生气', emoji: '😠', aliases: ['😤'] },
  { id: 'shush', group: '嗔与趣', label: '嘘', emoji: '🤫', aliases: [] },
  { id: 'thumbs-up', group: '嗔与趣', label: '点赞', emoji: '👍', aliases: [] },

  // Row 5: 致意与情绪 (6)
  { id: 'pray', group: '致意', label: '合十', emoji: '🙏', aliases: [] },
  { id: 'cheer', group: '致意', label: '加油', emoji: '💪', aliases: [] },
  { id: 'star-eyes', group: '致意', label: '惊喜', emoji: '🤩', aliases: [] },
  { id: 'blush', group: '致意', label: '害羞', emoji: '😊', aliases: ['☺️'] },
  { id: 'tear', group: '致意', label: '落泪', emoji: '😢', aliases: ['🥲'] },
  { id: 'wave', group: '致意', label: '再见', emoji: '👋', aliases: [] },

  // Row 6: 纸墨与生活 (6)
  { id: 'tea', group: '生活', label: '热茶', emoji: '☕', aliases: ['🍵'] },
  { id: 'book', group: '生活', label: '书页', emoji: '📖', aliases: ['📚'] },
  { id: 'moon', group: '生活', label: '晚安', emoji: '🌙', aliases: ['🌛'] },
  { id: 'sunflower', group: '生活', label: '向日葵', emoji: '🌻', aliases: ['🌼'] },
  { id: 'rain', group: '生活', label: '微雨', emoji: '🌧️', aliases: ['🌧'] },
  { id: 'leaf', group: '生活', label: '落叶', emoji: '🍂', aliases: ['🍃'] },
];

export const EMOJI_PRESET_MAP = new Map(EMOJI_PRESET_CATALOG.map((item) => [item.id, item]));

export function getPresetSvgInner(id, style = 'ink-wash') {
  const wash = style !== 'ink-line';
  const sw = wash ? '1.65' : '1.55';
  const fFace = wash ? 'var(--emoji-wash-face, rgba(226, 212, 190, 0.5))' : 'none';
  const fWarm = wash ? 'var(--emoji-wash-warm, rgba(212, 168, 92, 0.28))' : 'none';
  const fBlush = 'var(--emoji-wash-blush, rgba(198, 114, 78, 0.28))';
  const fHeart = wash
    ? 'var(--emoji-wash-heart, rgba(196, 98, 76, 0.24))'
    : 'var(--emoji-wash-blush, rgba(198, 114, 78, 0.14))';
  const fTear = 'var(--emoji-wash-tear, rgba(110, 148, 178, 0.32))';
  const sTear = 'var(--emoji-tear-stroke, #5f87a8)';
  const sHeart = 'var(--emoji-heart-stroke, #b95843)';
  const sAccent = 'var(--accent, #b86c43)';
  const fPaper = 'var(--paper-bg, #faf9f5)';
  const face = `<circle cx="16" cy="16" r="11" fill="${fFace}" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" />`;

  switch (id) {
    case 'hug':
      return `
        <path d="M13.8 6.4 C13.8 5.2 15.3 4.7 16 5.7 C16.7 4.7 18.2 5.2 18.2 6.4 C18.2 7.9 16 9.3 16 9.3 C16 9.3 13.8 7.9 13.8 6.4 Z" fill="${fHeart}" stroke="${sHeart}" stroke-width="1.2" stroke-linejoin="round" />
        <circle cx="12.2" cy="13.2" r="4.0" fill="${fFace}" stroke="currentColor" stroke-width="${sw}" />
        <circle cx="19.6" cy="14.1" r="3.8" fill="${fPaper}" stroke="currentColor" stroke-width="${sw}" />
        <circle cx="19.6" cy="14.1" r="3.8" fill="${fFace}" opacity="0.65" />
        <path d="M11.6 13.4 C12.1 14.0 13.0 14.0 13.4 13.4" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" />
        <path d="M18.3 14.2 C18.8 14.8 19.7 14.8 20.2 14.2" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" />
        <circle cx="10.6" cy="14.6" r="1.15" fill="${fBlush}" />
        <circle cx="21.1" cy="15.4" r="1.15" fill="${fBlush}" />
        <path d="M6.4 26.8 C6.6 21.0 9.0 18.4 13.2 18.4 C15.2 18.4 16.5 19.1 17.4 20.2" fill="${fFace}" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" />
        <path d="M25.6 26.8 C25.4 21.4 23.0 19.0 19.2 19.0 C17.6 19.0 16.4 19.6 15.6 20.6" fill="${fWarm}" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" />
        <path d="M10.2 22.8 C13.2 24.4 18.2 24.3 21.4 22.2" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" />
      `;
    case 'smile':
      return `
        ${face}
        <ellipse cx="10.2" cy="17.8" rx="2.0" ry="1.1" fill="${fBlush}" />
        <ellipse cx="21.8" cy="17.8" rx="2.0" ry="1.1" fill="${fBlush}" />
        <circle cx="12.2" cy="14.2" r="1.35" fill="currentColor" />
        <circle cx="19.8" cy="14.2" r="1.35" fill="currentColor" />
        <path d="M12.2 18.8 C13.8 20.8 18.2 20.8 19.8 18.8" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" />
      `;
    case 'grin':
      return `
        ${face}
        <ellipse cx="9.8" cy="17.2" rx="2.1" ry="1.2" fill="${fBlush}" />
        <ellipse cx="22.2" cy="17.2" rx="2.1" ry="1.2" fill="${fBlush}" />
        <path d="M9.9 13.8 C10.8 12.1 12.8 12.1 13.7 13.8" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" />
        <path d="M18.3 13.8 C19.2 12.1 21.2 12.1 22.1 13.8" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" />
        <path d="M10.8 17.2 L21.2 17.2 C20.8 21.4 18.8 22.8 16 22.8 C13.2 22.8 11.2 21.4 10.8 17.2 Z" fill="${wash ? fBlush : 'none'}" stroke="currentColor" stroke-width="${sw}" stroke-linejoin="round" />
      `;
    case 'giggle':
      return `
        ${face}
        <ellipse cx="9.8" cy="16.8" rx="2.0" ry="1.15" fill="${fBlush}" />
        <ellipse cx="22.2" cy="16.8" rx="2.0" ry="1.15" fill="${fBlush}" />
        <path d="M10.2 13.6 C11.0 12.2 12.8 12.2 13.6 13.6" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" />
        <path d="M18.4 13.6 C19.2 12.2 21.0 12.2 21.8 13.6" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" />
        <path d="M12.0 21.6 C12.4 18.8 14.4 18.0 16.0 18.4 C17.6 18.0 19.6 18.8 20.0 21.6 C19.4 24.4 17.8 25.6 16.0 25.6 C14.2 25.6 12.6 24.4 12.0 21.6 Z" fill="${fPaper}" stroke="currentColor" stroke-width="1.45" stroke-linejoin="round" />
      `;
    case 'kiss':
      return `
        ${face}
        <ellipse cx="9.8" cy="17.4" rx="2.1" ry="1.2" fill="${fBlush}" />
        <ellipse cx="20.2" cy="17.4" rx="2.1" ry="1.2" fill="${fBlush}" />
        <path d="M9.8 14.1 C10.6 12.8 12.4 12.8 13.2 14.1" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" />
        <path d="M17.4 14.1 C18.2 12.8 20.0 12.8 20.8 14.1" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" />
        <path d="M14.4 17.6 C16.0 17.5 16.5 18.7 15.2 19.3 C16.6 19.8 16.1 21.1 14.4 21.0" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" />
        <path d="M24.0 17.4 C24.0 16.2 25.6 15.8 26.3 16.9 C27.0 15.8 28.6 16.2 28.6 17.4 C28.6 19.0 26.3 20.4 26.3 20.4 C26.3 20.4 24.0 19.0 24.0 17.4 Z" fill="${fHeart}" stroke="${sHeart}" stroke-width="1.2" stroke-linejoin="round" />
      `;
    case 'heart':
      return `
        <path d="M16 25.4 C16 25.4 6.2 19.4 6.2 12.5 C6.2 8.9 9.0 6.6 12.0 6.6 C14.0 6.6 15.3 7.7 16 9.1 C16.7 7.7 18.0 6.6 20.0 6.6 C23.0 6.6 25.8 8.9 25.8 12.5 C25.8 19.4 16 25.4 16 25.4 Z" fill="${fHeart}" stroke="${sHeart}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" />
        <path d="M10.2 11.4 C10.4 9.9 11.6 9.2 12.7 9.4" stroke="${sHeart}" stroke-width="1.2" stroke-linecap="round" opacity="0.6" />
      `;
    case 'sigh':
      return `
        ${face}
        <path d="M9.6 14.8 C10.6 16.0 12.6 16.0 13.6 14.8" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" />
        <path d="M18.4 14.8 C19.4 16.0 21.4 16.0 22.4 14.8" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" />
        <path d="M13.6 20.6 C14.9 19.9 17.1 19.9 18.4 20.6" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" />
        <path d="M20.8 21.4 C22.5 21.2 23.4 22.2 24.8 21.8 C26.0 21.4 26.8 20.5 26.2 19.6" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" opacity="0.6" />
      `;
    case 'shy':
      return `
        ${face}
        <ellipse cx="9.6" cy="18.3" rx="2.1" ry="1.15" fill="${fBlush}" />
        <ellipse cx="22.4" cy="18.3" rx="2.1" ry="1.15" fill="${fBlush}" />
        <path d="M9.6 11.8 C10.8 11.2 11.8 10.8 12.8 10.4" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" />
        <path d="M22.4 11.8 C21.2 11.2 20.2 10.8 19.2 10.4" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" />
        <circle cx="12.0" cy="15.3" r="1.95" fill="currentColor" />
        <circle cx="20.0" cy="15.3" r="1.95" fill="currentColor" />
        <circle cx="11.4" cy="14.6" r="0.7" fill="${fPaper}" />
        <circle cx="19.4" cy="14.6" r="0.7" fill="${fPaper}" />
        <path d="M10.2 17.3 C11.2 18.1 12.8 18.1 13.7 17.3" stroke="${sTear}" stroke-width="1.3" stroke-linecap="round" />
        <path d="M18.3 17.3 C19.2 18.1 20.8 18.1 21.8 17.3" stroke="${sTear}" stroke-width="1.3" stroke-linecap="round" />
        <path d="M13.6 20.4 C14.9 21.6 17.1 21.6 18.4 20.4" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" />
      `;
    case 'pleading':
      return `
        ${face}
        <path d="M9.6 11.4 C10.8 10.7 12.0 10.3 13.0 9.9" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" />
        <path d="M22.4 11.4 C21.2 10.7 20.0 10.3 19.0 9.9" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" />
        <circle cx="12.0" cy="15.3" r="2.25" fill="currentColor" />
        <circle cx="20.0" cy="15.3" r="2.25" fill="currentColor" />
        <circle cx="11.2" cy="14.4" r="0.85" fill="${fPaper}" />
        <circle cx="19.2" cy="14.4" r="0.85" fill="${fPaper}" />
        <path d="M13.6 21.2 C14.8 19.9 17.2 19.9 18.4 21.2" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" />
      `;
    case 'sob':
      return `
        ${face}
        <path d="M10.4 16.0 L10.4 25.0" stroke="${fTear}" stroke-width="3.6" stroke-linecap="round" />
        <path d="M21.6 16.0 L21.6 25.0" stroke="${fTear}" stroke-width="3.6" stroke-linecap="round" />
        <path d="M10.4 16.4 L10.4 24.4" stroke="${sTear}" stroke-width="1.1" stroke-linecap="round" opacity="0.7" />
        <path d="M21.6 16.4 L21.6 24.4" stroke="${sTear}" stroke-width="1.1" stroke-linecap="round" opacity="0.7" />
        <path d="M9.2 13.8 L13.4 14.5" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" />
        <path d="M22.8 13.8 L18.6 14.5" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" />
        <ellipse cx="16" cy="20.6" rx="2.4" ry="2.8" fill="${wash ? fBlush : 'none'}" stroke="currentColor" stroke-width="${sw}" />
      `;
    case 'broken-heart':
      return `
        <path d="M14.7 25.0 C12.4 23.3 6.0 18.5 6.0 12.5 C6.0 9.0 8.6 6.8 11.6 6.8 C13.5 6.8 14.8 7.8 15.4 9.2 L13.8 13.4 L16.2 16.4 L14.1 20.4 L14.7 25.0 Z" fill="${wash ? fHeart : 'none'}" stroke="${sHeart}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
        <path d="M17.3 25.0 C19.6 23.3 26.0 18.5 26.0 12.5 C26.0 9.0 23.4 6.8 20.4 6.8 C18.5 6.8 17.3 7.8 16.7 9.2 L15.4 13.0 L17.9 16.2 L15.9 20.2 L17.3 25.0 Z" fill="${fFace}" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.75" />
      `;
    case 'sleepy':
      return `
        ${face}
        <path d="M9.8 15.2 C10.8 16.2 12.6 16.2 13.6 15.2" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" />
        <path d="M18.4 15.2 C19.4 16.2 21.2 16.2 22.2 15.2" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" />
        <circle cx="16" cy="20.6" r="1.5" fill="none" stroke="currentColor" stroke-width="1.45" />
        <path d="M22.2 6.8 L26.0 6.8 L22.2 10.6 L26.0 10.6" stroke="${sAccent}" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round" />
        <path d="M25.4 12.2 L27.8 12.2 L25.4 14.6 L27.8 14.6" stroke="${sAccent}" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round" opacity="0.75" />
      `;
    case 'think':
      return `
        <circle cx="16" cy="15.4" r="10.4" fill="${fFace}" stroke="currentColor" stroke-width="${sw}" />
        <path d="M10.2 11.8 C11.4 11.4 12.6 11.6 13.5 12.2" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" />
        <path d="M18.4 12.6 C19.5 11.7 20.8 11.5 22.0 11.9" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" />
        <circle cx="12.2" cy="14.6" r="1.25" fill="currentColor" />
        <circle cx="20.0" cy="14.6" r="1.25" fill="currentColor" />
        <path d="M14.2 19.2 C15.8 18.8 17.4 19.0 18.8 19.7" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" />
        <path d="M12.2 26.8 L14.4 22.2 C14.8 21.4 15.8 21.5 16.0 22.3 L16.2 24.0 L18.6 23.2 C19.5 22.9 20.1 23.8 19.4 24.6 L16.6 27.2" fill="${fPaper}" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" />
      `;
    case 'idea':
      return `
        <path d="M16 6.8 C11.8 6.8 9.0 9.8 9.0 13.6 C9.0 16.2 10.6 18.0 11.8 19.8 C12.3 20.6 12.5 21.4 12.6 22.2 L19.4 22.2 C19.5 21.4 19.7 20.6 20.2 19.8 C21.4 18.0 23.0 16.2 23.0 13.6 C23.0 9.8 20.2 6.8 16 6.8 Z" fill="${fWarm}" stroke="currentColor" stroke-width="${sw}" stroke-linejoin="round" />
        <path d="M13.4 25.0 L18.6 25.0 M14.4 27.4 L17.6 27.4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
        <path d="M16 12.2 L16 16.6 M13.8 14.4 L18.2 14.4" stroke="${sAccent}" stroke-width="1.35" stroke-linecap="round" />
        <path d="M16 3.2 L16 4.6 M7.4 7.0 L8.5 8.1 M24.6 7.0 L23.5 8.1 M5.2 13.6 L6.6 13.6 M25.4 13.6 L26.8 13.6" stroke="${sAccent}" stroke-width="1.3" stroke-linecap="round" opacity="0.85" />
      `;
    case 'surprised':
      return `
        ${face}
        <circle cx="12.0" cy="13.6" r="1.4" fill="currentColor" />
        <circle cx="20.0" cy="13.6" r="1.4" fill="currentColor" />
        <ellipse cx="16" cy="20.2" rx="2.4" ry="3.0" fill="${wash ? fBlush : 'none'}" stroke="currentColor" stroke-width="${sw}" />
      `;
    case 'confused':
      return `
        ${face}
        <circle cx="12.0" cy="14.2" r="1.35" fill="currentColor" />
        <circle cx="20.0" cy="14.2" r="1.35" fill="currentColor" />
        <path d="M11.6 20.8 C13.8 19.0 18.2 19.2 20.4 20.4" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" />
        <path d="M10.0 11.2 L13.4 10.8" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" />
      `;
    case 'blank':
      return `
        ${face}
        <circle cx="12.0" cy="15.0" r="1.35" fill="currentColor" />
        <circle cx="20.0" cy="15.0" r="1.35" fill="currentColor" />
        <line x1="12.8" y1="20.4" x2="19.2" y2="20.4" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" />
      `;
    case 'sparkle':
      return `
        <path d="M16.4 5.4 C17.1 11.4 19.6 13.9 25.6 14.6 C19.6 15.3 17.1 17.8 16.4 23.8 C15.7 17.8 13.2 15.3 7.2 14.6 C13.2 13.9 15.7 11.4 16.4 5.4 Z" fill="${fWarm}" stroke="${sAccent}" stroke-width="${sw}" stroke-linejoin="round" />
        <path d="M9.6 20.4 C9.9 22.8 10.8 23.7 13.2 24.0 C10.8 24.3 9.9 25.2 9.6 27.6 C9.3 25.2 8.4 24.3 6.0 24.0 C8.4 23.7 9.3 22.8 9.6 20.4 Z" fill="${fHeart}" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round" />
      `;
    case 'sweat':
      return `
        ${face}
        <path d="M10.0 13.8 C10.8 12.4 12.6 12.4 13.4 13.8" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" />
        <path d="M18.6 13.8 C19.4 12.4 21.2 12.4 22.0 13.8" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" />
        <path d="M11.6 18.6 C13.4 21.2 18.6 21.2 20.4 18.6" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" />
        <path d="M24.2 6.8 C24.2 6.8 26.8 10.0 26.8 11.6 C26.8 13.0 25.6 14.0 24.2 14.0 C22.8 14.0 21.6 13.0 21.6 11.6 C21.6 10.0 24.2 6.8 24.2 6.8 Z" fill="${fTear}" stroke="${sTear}" stroke-width="1.25" stroke-linejoin="round" />
      `;
    case 'facepalm':
      return `
        ${face}
        <circle cx="11.4" cy="14.4" r="1.2" fill="currentColor" />
        <path d="M12.4 20.6 C13.6 20.0 15.2 20.0 16.2 20.4" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" />
        <path d="M17.2 25.6 C15.8 23.6 15.8 18.6 17.4 14.2 L19.4 11.0 C19.9 10.2 21.0 10.6 20.8 11.5 L20.0 14.8 L22.0 11.6 C22.6 10.8 23.6 11.4 23.2 12.3 L21.8 16.0 L23.6 13.8 C24.3 13.0 25.2 13.8 24.6 14.8 L22.6 20.4 C21.8 23.0 20.0 24.8 17.2 25.6 Z" fill="${fPaper}" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" />
      `;
    case 'meh':
      return `
        ${face}
        <path d="M9.8 13.8 L13.8 13.8 M18.2 13.8 L22.2 13.8" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
        <circle cx="12.8" cy="15.0" r="1.15" fill="currentColor" />
        <circle cx="21.2" cy="15.0" r="1.15" fill="currentColor" />
        <path d="M12.8 20.6 C14.6 19.6 17.6 19.6 19.6 21.0" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" />
      `;
    case 'angry':
      return `
        ${face}
        <path d="M9.4 11.4 L13.8 13.4 M22.6 11.4 L18.2 13.4" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" />
        <circle cx="12.0" cy="15.2" r="1.35" fill="currentColor" />
        <circle cx="20.0" cy="15.2" r="1.35" fill="currentColor" />
        <path d="M12.4 21.4 C14.0 19.6 18.0 19.6 19.6 21.4" stroke="${sHeart}" stroke-width="${sw}" stroke-linecap="round" />
      `;
    case 'shush':
      return `
        ${face}
        <circle cx="12.0" cy="13.8" r="1.3" fill="currentColor" />
        <circle cx="20.0" cy="13.8" r="1.3" fill="currentColor" />
        <path d="M14.4 26.8 L14.4 18.2 C14.4 17.2 15.2 16.6 16.0 16.6 C16.8 16.6 17.6 17.2 17.6 18.2 L17.6 26.8 Z" fill="${fPaper}" stroke="currentColor" stroke-width="1.45" stroke-linejoin="round" />
        <path d="M12.6 20.6 L14.2 20.6 M17.8 20.6 L19.4 20.6" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
      `;
    case 'thumbs-up':
      return `
        <path d="M7.2 15.0 L11.4 15.0 L11.4 24.6 L7.2 24.6 Z" fill="${fWarm}" stroke="currentColor" stroke-width="${sw}" stroke-linejoin="round" />
        <path d="M11.4 15.6 L14.8 8.6 C15.4 7.4 17.2 7.6 17.4 9.0 L17.0 13.4 L22.8 13.4 C24.4 13.4 25.4 14.6 25.0 16.2 L23.6 22.4 C23.2 23.8 22.0 24.6 20.4 24.6 L11.4 24.6" fill="${fFace}" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" />
      `;
    case 'pray':
      return `
        <path d="M15.4 7.4 C14.6 7.4 13.7 8.4 13.0 10.8 L9.6 21.8 L15.4 23.6 Z" fill="${fFace}" stroke="currentColor" stroke-width="${sw}" stroke-linejoin="round" />
        <path d="M16.6 7.4 C17.4 7.4 18.3 8.4 19.0 10.8 L22.4 21.8 L16.6 23.6 Z" fill="${fFace}" stroke="currentColor" stroke-width="${sw}" stroke-linejoin="round" />
        <path d="M8.8 25.4 L14.4 23.4 M23.2 25.4 L17.6 23.4" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" />
        <path d="M16 3.6 L16 5.2 M11.4 4.8 L12.3 6.1 M20.6 4.8 L19.7 6.1" stroke="${sAccent}" stroke-width="1.3" stroke-linecap="round" opacity="0.85" />
      `;
    case 'cheer':
      return `
        <path d="M8.4 23.4 C7.0 21.2 7.2 16.2 10.4 12.2 L12.4 9.4 C13.2 8.4 14.8 8.8 15.0 10.0 L15.0 12.0 L12.6 15.4 C15.2 14.4 18.8 14.8 21.6 16.6 C24.0 18.2 24.8 21.4 23.4 23.6 C21.8 25.6 17.6 26.2 13.0 25.6 C10.6 25.3 9.2 24.6 8.4 23.4 Z" fill="${fWarm}" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" />
        <path d="M15.0 18.4 C17.0 17.8 19.2 18.4 20.4 19.8" stroke="${sAccent}" stroke-width="1.3" stroke-linecap="round" />
      `;
    case 'star-eyes':
      return `
        ${face}
        <path d="M11.6 11.4 L12.3 13.2 L14.2 13.4 L12.7 14.6 L13.1 16.4 L11.6 15.4 L10.1 16.4 L10.5 14.6 L9.0 13.4 L10.9 13.2 Z" fill="${fWarm}" stroke="${sAccent}" stroke-width="1.1" stroke-linejoin="round" />
        <path d="M20.4 11.4 L21.1 13.2 L23.0 13.4 L21.5 14.6 L21.9 16.4 L20.4 15.4 L18.9 16.4 L19.3 14.6 L17.8 13.4 L19.7 13.2 Z" fill="${fWarm}" stroke="${sAccent}" stroke-width="1.1" stroke-linejoin="round" />
        <path d="M12.0 19.2 C13.6 21.8 18.4 21.8 20.0 19.2" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" />
      `;
    case 'blush':
      return `
        ${face}
        <ellipse cx="9.6" cy="17.8" rx="2.4" ry="1.35" fill="${fBlush}" />
        <ellipse cx="22.4" cy="17.8" rx="2.4" ry="1.35" fill="${fBlush}" />
        <path d="M9.8 14.4 C10.7 13.0 12.5 13.0 13.4 14.4" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" />
        <path d="M18.6 14.4 C19.5 13.0 21.3 13.0 22.2 14.4" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" />
        <path d="M12.8 18.8 C14.2 20.4 17.8 20.4 19.2 18.8" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" />
      `;
    case 'tear':
      return `
        ${face}
        <circle cx="12.0" cy="14.4" r="1.35" fill="currentColor" />
        <circle cx="20.0" cy="14.4" r="1.35" fill="currentColor" />
        <path d="M12.8 20.6 C14.4 19.4 17.6 19.4 19.2 20.6" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" />
        <path d="M21.4 17.2 C21.4 17.2 23.4 19.8 23.4 21.0 C23.4 22.1 22.5 22.9 21.4 22.9 C20.3 22.9 19.4 22.1 19.4 21.0 C19.4 19.8 21.4 17.2 21.4 17.2 Z" fill="${fTear}" stroke="${sTear}" stroke-width="1.2" stroke-linejoin="round" />
      `;
    case 'wave':
      return `
        <path d="M11.6 24.4 C9.6 22.4 9.0 19.2 9.4 15.8 L10.2 10.6 C10.4 9.6 11.8 9.6 11.9 10.8 L12.0 14.8 L13.4 8.6 C13.7 7.6 15.1 7.8 15.0 9.0 L14.6 14.6 L16.6 8.8 C17.0 7.8 18.4 8.2 18.1 9.4 L17.2 15.2 L19.6 11.0 C20.2 10.0 21.4 10.8 20.8 11.8 L19.0 17.6 L21.4 16.2 C22.4 15.6 23.2 16.8 22.2 17.8 L18.4 23.2 C16.8 25.4 13.6 26.2 11.6 24.4 Z" fill="${fFace}" stroke="currentColor" stroke-width="1.45" stroke-linejoin="round" />
        <path d="M6.8 12.0 C6.2 10.4 6.6 8.8 7.8 7.6 M23.4 9.6 C24.6 10.8 25.0 12.4 24.6 14.0" stroke="${sAccent}" stroke-width="1.25" stroke-linecap="round" opacity="0.8" />
      `;
    case 'tea':
      return `
        <path d="M7.5 14.5 L21.5 14.5 L20.4 21.6 C20.0 24.2 17.8 25.6 14.5 25.6 C11.2 25.6 9.0 24.2 8.6 21.6 Z" fill="${fFace}" stroke="currentColor" stroke-width="${sw}" stroke-linejoin="round" />
        <path d="M21.4 16.2 L23.6 16.2 C25.2 16.2 26.0 17.2 25.8 18.8 C25.6 20.2 24.4 21.2 22.6 21.2 L20.7 21.2" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" />
        <path d="M6.4 26.2 L22.8 26.2" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" opacity="0.7" />
        <path d="M11.6 11.6 C11.0 9.8 12.6 8.8 12.0 6.8 M16.2 11.4 C15.6 9.4 17.4 8.4 16.6 6.2" stroke="${sAccent}" stroke-width="1.3" stroke-linecap="round" opacity="0.8" />
      `;
    case 'book':
      return `
        <path d="M6.4 9.6 C9.6 8.6 13.4 9.0 16.0 11.2 C18.6 9.0 22.4 8.6 25.6 9.6 L25.6 23.4 C22.4 22.4 18.6 22.8 16.0 25.0 C13.4 22.8 9.6 22.4 6.4 23.4 Z" fill="${fFace}" stroke="currentColor" stroke-width="${sw}" stroke-linejoin="round" />
        <line x1="16" y1="11.2" x2="16" y2="25.0" stroke="currentColor" stroke-width="1.35" />
        <path d="M9.2 13.6 L13.4 14.0 M9.2 17.0 L13.4 17.4 M18.6 14.0 L22.8 13.6 M18.6 17.4 L22.8 17.0" stroke="${sAccent}" stroke-width="1.15" stroke-linecap="round" opacity="0.75" />
      `;
    case 'moon':
      return `
        <path d="M22.2 19.6 A9.2 9.2 0 1 1 13.4 7.0 A7.8 7.8 0 0 0 22.2 19.6 Z" fill="${fWarm}" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" />
        <path d="M22.8 7.8 L23.4 9.5 L25.1 10.1 L23.4 10.7 L22.8 12.4 L22.2 10.7 L20.5 10.1 L22.2 9.5 Z" fill="${sAccent}" />
        <circle cx="24.8" cy="15.2" r="0.9" fill="${sAccent}" opacity="0.75" />
      `;
    case 'sunflower':
      return `
        <g stroke="${sAccent}" stroke-width="1.25" fill="${fWarm}" stroke-linejoin="round">
          <ellipse cx="16" cy="7.4" rx="2.0" ry="3.7" />
          <ellipse cx="16" cy="24.6" rx="2.0" ry="3.7" />
          <ellipse cx="7.4" cy="16" rx="3.7" ry="2.0" />
          <ellipse cx="24.6" cy="16" rx="3.7" ry="2.0" />
          <ellipse cx="10.0" cy="10.0" rx="1.9" ry="3.5" transform="rotate(-45 10 10)" />
          <ellipse cx="22.0" cy="22.0" rx="1.9" ry="3.5" transform="rotate(-45 22 22)" />
          <ellipse cx="22.0" cy="10.0" rx="1.9" ry="3.5" transform="rotate(45 22 10)" />
          <ellipse cx="10.0" cy="22.0" rx="1.9" ry="3.5" transform="rotate(45 10 22)" />
        </g>
        <circle cx="16" cy="16" r="5.0" fill="${wash ? fBlush : fPaper}" stroke="currentColor" stroke-width="${sw}" />
        <circle cx="14.6" cy="14.9" r="0.7" fill="currentColor" opacity="0.75" />
        <circle cx="17.4" cy="15.2" r="0.7" fill="currentColor" opacity="0.75" />
        <circle cx="16.0" cy="17.3" r="0.7" fill="currentColor" opacity="0.75" />
      `;
    case 'rain':
      return `
        <path d="M9.8 18.2 C7.4 18.2 5.8 16.6 5.8 14.4 C5.8 12.4 7.2 10.8 9.2 10.6 C10.0 8.0 12.4 6.4 15.2 6.4 C18.4 6.4 20.8 8.4 21.4 11.2 C23.6 11.4 25.4 13.0 25.4 15.0 C25.4 16.8 23.8 18.2 21.8 18.2 Z" fill="${fFace}" stroke="currentColor" stroke-width="${sw}" stroke-linejoin="round" />
        <path d="M11.2 21.2 L10.0 25.4 M16.0 21.2 L14.8 25.4 M20.8 21.2 L19.6 25.4" stroke="${sTear}" stroke-width="1.5" stroke-linecap="round" />
      `;
    case 'leaf':
      return `
        <path d="M24.6 7.4 C17.2 7.4 10.4 11.0 8.2 18.2 C7.4 20.8 8.4 23.0 10.4 24.0 C12.4 25.0 15.2 24.4 17.8 22.8 C22.8 19.6 25.0 13.8 24.6 7.4 Z" fill="${fWarm}" stroke="currentColor" stroke-width="${sw}" stroke-linejoin="round" />
        <path d="M7.0 25.6 C11.4 20.6 16.8 15.2 22.8 9.8" stroke="${sAccent}" stroke-width="1.4" stroke-linecap="round" />
        <path d="M13.6 18.4 L17.6 18.6 M16.4 15.4 L16.2 11.8" stroke="${sAccent}" stroke-width="1.2" stroke-linecap="round" opacity="0.8" />
      `;
    default:
      return `${face}`;
  }
}

function escapeSvgAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function renderPresetEmojiSvg(id, style = 'ink-wash', { className = 'inline-emoji inline-emoji--svg', title = '' } = {}) {
  const inner = getPresetSvgInner(id, style);
  const titleAttr = title ? ` title="${escapeSvgAttr(title)}"` : '';
  return `<svg class="${escapeSvgAttr(className)}" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" role="img"${titleAttr} aria-label="${escapeSvgAttr(title || id)}">${inner}</svg>`;
}

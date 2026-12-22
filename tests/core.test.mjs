import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_NINE_EMOJI_IDS,
  EMOJI_PRESET_CATALOG,
  renderPresetEmojiSvg,
} from '../assets/garden/emoji-catalog.js';
import {
  computeInlineMarkdownToggle,
  findEnclosingMarkdownSpans,
  normalizeNoteContent,
  parseNoteBlocks,
  renderInlineMarkdown,
  renderNoteMarkdown,
} from '../assets/garden/markdown.js';
import { renderNoteMarkdownServer } from '../functions/_lib/ssr-render.js';
import { toFirstLineSnippet, toPreviewSnippet } from '../functions/_lib/queries.js';
import { stripMarkdownToPlain } from '../functions/_lib/share-meta.js';
import {
  formatSiteTemplate,
  getSiteDescription,
  getSiteName,
  normalizeEmojiSlots,
  normalizeSiteConfig,
} from '../functions/_lib/site-config.js';
import { pickFirstAvailableColor } from '../assets/garden/colors.js';
import {
  encodeBytesToBase64,
  sanitizeSvgText,
  validateAndPrepareAsset,
  verifyAssetMagicBytes,
} from '../functions/_lib/site-assets.js';
import { sanitizeAdminSiteSettingsPatch } from '../functions/_lib/site-settings.js';
import { getAuthExtensionCapabilities } from '../functions/_lib/extensions/auth-hooks.js';
import exampleConfig from '../site.config.example.js';
import personalConfig from '../site.config.js';

test('36-emoji paper-ink catalog has exactly 36 unique presets and valid SVGs', () => {
  assert.equal(EMOJI_PRESET_CATALOG.length, 36);
  const ids = new Set(EMOJI_PRESET_CATALOG.map((e) => e.id));
  assert.equal(ids.size, 36);
  assert.equal(DEFAULT_NINE_EMOJI_IDS.length, 9);
  for (const preset of EMOJI_PRESET_CATALOG) {
    const wash = renderPresetEmojiSvg(preset.id, 'ink-wash');
    const line = renderPresetEmojiSvg(preset.id, 'ink-line');
    assert.match(wash, /^<svg\b[\s\S]*<\/svg>$/);
    assert.match(line, /^<svg\b[\s\S]*<\/svg>$/);
  }
});

test('markdown normalization & strict inline rendering rules', () => {
  assert.equal(normalizeNoteContent('  第一段\n\n\n  第二段  \r\n第三段 '), '第一段\n\n第二段\n\n第三段');
  const html = renderNoteMarkdown('**粗体** *斜体* ***粗斜体*** `**不解析**`');
  assert.match(html, /<strong>粗体<\/strong>/);
  assert.match(html, /<em>斜体<\/em>/);
  assert.match(html, /<strong><em>粗斜体<\/em><\/strong>/);
  assert.match(html, /<span class="inline-quote">\*\*不解析\*\*<\/span>/);
  assert.doesNotMatch(renderInlineMarkdown('<script>alert(1)</script>'), /<script>/);
});

test('markdown headings render as bold-only paragraphs across all levels without extra decoration', () => {
  const sample = [
    '# 一级标题',
    '## 二级标题 ##',
    '### *斜体*与`引文`',
    '###### 六级标题',
    '####### 七个井号不是标题',
    '#无空格不是标题',
  ].join('\n\n');

  const html = renderNoteMarkdown(sample);
  assert.equal(
    html,
    '<p><strong>一级标题</strong></p>' +
      '<p><strong>二级标题</strong></p>' +
      '<p><strong><em>斜体</em>与<span class="inline-quote">引文</span></strong></p>' +
      '<p><strong>六级标题</strong></p>' +
      '<p>####### 七个井号不是标题</p>' +
      '<p>#无空格不是标题</p>'
  );
  assert.doesNotMatch(html, /<h[1-6]\b/i);
  assert.equal(renderNoteMarkdownServer(sample), html);
});

test('markdown supports `-` unordered lists only and ignores `1.` ordered lists', () => {
  const sample = [
    '前言',
    '- **苹果**',
    '- *香蕉*与`橘子`',
    '1. 有序第一条',
    '2. 有序第二条',
    '* 不是列表而是纯文本',
    '+ 也不是列表',
    '-无空格不是列表',
    '-- 双短横不是列表',
  ].join('\n\n');

  const html = renderNoteMarkdown(sample);
  assert.equal(
    html,
    '<p>前言</p>' +
      '<ul class="md-list"><li><strong>苹果</strong></li><li><em>香蕉</em>与<span class="inline-quote">橘子</span></li></ul>' +
      '<p>1. 有序第一条</p>' +
      '<p>2. 有序第二条</p>' +
      '<p>* 不是列表而是纯文本</p>' +
      '<p>+ 也不是列表</p>' +
      '<p>-无空格不是列表</p>' +
      '<p>-- 双短横不是列表</p>'
  );
  assert.doesNotMatch(html, /<ol\b/i);
  assert.equal(renderNoteMarkdownServer(sample), html);
});

test('markdown pipe tables render cleanly with alignment, inline syntax, escaping, and SSR parity', () => {
  const tableMd = [
    '| 项目 | 状态 | 备注 |',
    '| :--- | :---: | ---: |',
    '| **标题** | 完成 | `a | b` |',
    '| 列表 | *进行中* | x \\| y |',
  ].join('\n\n');

  const html = renderNoteMarkdown(tableMd);
  assert.equal(
    html,
    '<div class="md-table-wrap"><table class="md-table">' +
      '<thead><tr><th style="text-align:left">项目</th><th style="text-align:center">状态</th><th style="text-align:right">备注</th></tr></thead>' +
      '<tbody>' +
      '<tr><td style="text-align:left"><strong>标题</strong></td><td style="text-align:center">完成</td><td style="text-align:right"><span class="inline-quote">a | b</span></td></tr>' +
      '<tr><td style="text-align:left">列表</td><td style="text-align:center"><em>进行中</em></td><td style="text-align:right">x | y</td></tr>' +
      '</tbody></table></div>'
  );
  assert.equal(renderNoteMarkdownServer(tableMd), html);

  // Outer-pipeless GFM table and body row padding/truncation
  const compact = 'A | B | C\n--- | --- | ---\n1 | 2\n3 | 4 | 5 | extra';
  const compactHtml = renderNoteMarkdown(compact);
  assert.equal(
    compactHtml,
    '<div class="md-table-wrap"><table class="md-table">' +
      '<thead><tr><th>A</th><th>B</th><th>C</th></tr></thead>' +
      '<tbody><tr><td>1</td><td>2</td><td></td></tr><tr><td>3</td><td>4</td><td>5</td></tr></tbody>' +
      '</table></div>'
  );
  assert.equal(renderNoteMarkdownServer(compact), compactHtml);

  // Mismatched column count or invalid delimiter stays plain paragraphs
  const invalid = '| A | B |\n| --- |\n| 1 | 2 |';
  assert.doesNotMatch(renderNoteMarkdown(invalid), /<table\b/);

  // XSS inside heading, list, and table is safely escaped
  const xss = '# <img onerror=1>\n\n- <script>x</script>\n\n| <b>h</b> | v |\n| --- | --- |\n| <svg/onload=1> | ok |';
  const xssHtml = renderNoteMarkdown(xss);
  assert.doesNotMatch(xssHtml, /<(script|img|svg|b)\b/i);
  assert.equal(renderNoteMarkdownServer(xss), xssHtml);

  // Mixed blocks preserve line indices for paragraph editing and strip cleanly for snippets
  const mixed = '# 今日复盘\n\n- 第一项\n\n- 第二项\n\n| 列1 | 列2 |\n\n| --- | --- |\n\n| 值1 | 值2 |\n\n收尾';
  const blocks = parseNoteBlocks(mixed);
  assert.deepEqual(
    blocks.map((b) => [b.type, b.startIndex, b.endIndex]),
    [
      ['heading', 0, 0],
      ['list', 1, 2],
      ['table', 3, 5],
      ['paragraph', 6, 6],
    ]
  );
  assert.equal(toFirstLineSnippet(mixed), '今日复盘');
  assert.equal(toPreviewSnippet(mixed, 80), '今日复盘 第一项 第二项 列1 列2 值1 值2 收尾');
  assert.equal(stripMarkdownToPlain(mixed), '今日复盘 第一项 第二项 列1 列2 值1 值2 收尾');
});

test('inline markdown toggle defaults to whole-line styling on collapsed caret and supports markers mode', () => {
  const applyOp = (text, kind, start, end = start, opts = {}) => {
    const op = computeInlineMarkdownToggle(text, kind, start, end, opts);
    if (!op) return null;
    return {
      text: text.slice(0, op.replaceStart) + op.replacement + text.slice(op.replaceEnd),
      start: op.nextStart,
      end: op.nextEnd,
    };
  };

  // Default ('line') mode: collapsed caret at end of line wraps whole line and keeps caret at line end
  const r1 = applyOp('第一行\n今天天气真好\n第三行', 'bold', 10);
  assert.equal(r1.text, '第一行\n**今天天气真好**\n第三行');
  assert.equal(r1.start, 14);
  assert.equal(r1.end, 14);

  // Active button detection at end of whole-line bold span
  const activeEnd = findEnclosingMarkdownSpans(r1.text, r1.start, r1.end, { includeWholeLine: true });
  assert.ok(activeEnd.bold);
  assert.equal(activeEnd.italic, null);
  const activeMarkersMode = findEnclosingMarkdownSpans(r1.text, r1.start, r1.end, { includeWholeLine: false });
  assert.equal(activeMarkersMode.bold, null);

  // Pressing italic at end of whole-line bold upgrades to ***...***, then bold removes bold -> *...*
  const r2 = applyOp(r1.text, 'italic', r1.start);
  assert.equal(r2.text, '第一行\n***今天天气真好***\n第三行');
  assert.equal(r2.start, 16);
  const r3 = applyOp(r2.text, 'bold', r2.start);
  assert.equal(r3.text, '第一行\n*今天天气真好*\n第三行');
  assert.equal(r3.start, 12);
  const r4 = applyOp(r3.text, 'italic', r3.start);
  assert.equal(r4.text, '第一行\n今天天气真好\n第三行');
  assert.equal(r4.start, 10);

  // Whole-line quote toggle and nested backtick sanitization
  const q1 = applyOp('今天`引文`真好', 'quote', 8);
  assert.equal(q1.text, '`今天引文真好`');
  const q2 = applyOp(q1.text, 'quote', q1.start);
  assert.equal(q2.text, '今天引文真好');

  // Whole-line bold preserves inline quote and strips conflicting inner star markers
  const bQuote = applyOp('今天`引文`真好', 'bold', 8);
  assert.equal(bQuote.text, '**今天`引文`真好**');
  const bNested = applyOp('这是**重点**词', 'bold', 9);
  assert.equal(bNested.text, '**这是重点词**');

  // Caret inside existing partial span toggles only that span
  const partial = applyOp('这是**重点**词', 'bold', 5);
  assert.equal(partial.text, '这是重点词');
  assert.equal(partial.start, 3);

  // Blank / whitespace-only line is a clean no-op in whole-line mode (no bare **** inserted)
  assert.equal(applyOp('', 'bold', 0), null);
  assert.equal(applyOp('第一行\n   \n第三行', 'italic', 5), null);
  assert.equal(applyOp('第一行\n\n第三行', 'quote', 4), null);

  // Selected text styles only the selection in both modes
  const sel = applyOp('今天天气真好', 'bold', 2, 4, { emptySelectionMode: 'line' });
  assert.equal(sel.text, '今天**天气**真好');
  assert.equal(sel.start, 4);
  assert.equal(sel.end, 6);

  // 'markers' mode restores inserting empty markers at caret
  const m1 = applyOp('今天天气真好', 'bold', 6, 6, { emptySelectionMode: 'markers' });
  assert.equal(m1.text, '今天天气真好****');
  assert.equal(m1.start, 8);
  const m2 = applyOp('', 'quote', 0, 0, { emptySelectionMode: 'markers' });
  assert.equal(m2.text, '``');
  assert.equal(m2.start, 1);
});

test('site-config normalization works for both active site config and generic example config', () => {
  const normActive = normalizeSiteConfig(personalConfig);
  const normExample = normalizeSiteConfig(exampleConfig);
  const normLanding = normalizeSiteConfig({ routing: { rootMode: 'landing' } });

  assert.ok(['landing', 'nian'].includes(normActive.routing.rootMode));
  assert.equal(normActive.auth.maxUsers, 12);
  assert.equal(normActive.auth.allowColorReuse, false);
  assert.equal(normActive.privacy.siteVisibility, 'public_plaza');
  assert.equal(normLanding.routing.rootMode, 'landing');

  assert.equal(normExample.routing.rootMode, 'nian');
  assert.equal(normExample.site.origin, '');
  assert.equal(normExample.features.emojiStyle, 'ink-wash');
  assert.equal(normExample.auth.registrationMode, 'closed');

  const largeSite = normalizeSiteConfig({ auth: { maxUsers: 24 } });
  assert.equal(largeSite.auth.maxUsers, 24);
  assert.equal(largeSite.auth.allowColorReuse, true);

  assert.equal(
    formatSiteTemplate('「{siteName}」验证码：{code}', { siteName: '拾光', code: '654321' }),
    '「拾光」验证码：654321'
  );
  assert.deepEqual(normalizeEmojiSlots(['tea', 'moon', 'tea', 'invalid']), ['tea', 'moon']);
});

test('site-assets validates magic bytes and strips XSS from SVG uploads', async () => {
  const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
  const jpgBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
  const gifBytes = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00]);
  const webpBytes = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]);

  assert.equal(verifyAssetMagicBytes(pngBytes, 'image/png'), true);
  assert.equal(verifyAssetMagicBytes(jpgBytes, 'image/jpeg'), true);
  assert.equal(verifyAssetMagicBytes(gifBytes, 'image/gif'), true);
  assert.equal(verifyAssetMagicBytes(webpBytes, 'image/webp'), true);
  // Spoofed MIME should fail
  assert.equal(verifyAssetMagicBytes(jpgBytes, 'image/png'), false);

  const dirtySvg =
    '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>evil()</script><a href="javascript:alert(2)"><circle cx="10" cy="10" r="5" onclick="hack()"/></a></svg>';
  const cleanSvg = sanitizeSvgText(dirtySvg);
  assert.doesNotMatch(cleanSvg, /<script/i);
  assert.doesNotMatch(cleanSvg, /onload=/i);
  assert.doesNotMatch(cleanSvg, /onclick=/i);
  assert.doesNotMatch(cleanSvg, /javascript:/i);
  assert.match(cleanSvg, /<circle\b/);

  const prepared = await validateAndPrepareAsset({
    key: 'emoji:tea',
    mimeType: 'image/svg+xml',
    dataBase64: encodeBytesToBase64(new TextEncoder().encode(dirtySvg)),
  });
  assert.equal(prepared.error, undefined);
  assert.equal(prepared.key, 'emoji:tea');
  assert.ok(prepared.sha256.length === 64);

  const badKey = await validateAndPrepareAsset({
    key: 'arbitrary-key',
    mimeType: 'image/png',
    dataBase64: encodeBytesToBase64(pngBytes),
  });
  assert.ok(badKey.error);
});

test('admin site settings sanitizer & auth hooks defaults', () => {
  const patch = sanitizeAdminSiteSettingsPatch({
    site: { name: '  拾光  ', logo: { mode: 'image', invertInDark: true } },
    privacy: { siteVisibility: 'private_site', defaultTagPublic: false },
    auth: { registrationMode: 'invite', maxUsers: 20 },
    guestBanner: { enabled: false, href: 'javascript:alert(1)' },
  });
  assert.equal(patch.site.name, '拾光');
  assert.equal(patch.privacy.siteVisibility, 'private_site');
  assert.equal(patch.privacy.defaultTagPublic, false);
  assert.equal(patch.auth.maxUsers, 20);
  assert.equal(patch.auth.allowColorReuse, true);
  assert.equal(patch.guestBanner.href, undefined);

  const caps = getAuthExtensionCapabilities({});
  assert.deepEqual(caps, { sms: false, wechatQr: false });
});

test('security hardening: SVG bypass resistance, protocol-relative URL rejection & D1 override precedence', () => {
  // Slash-delimited event handlers, nested <script>, <animate>, entity-encoded javascript:
  const trickySvg =
    '<svg/onload="alert(1)"><scr<script></script>ipt>evil()</scr<script></script>ipt><animate attributeName="href" values="javascript:alert(2)"/><a href="&#x6a;avascript:alert(3)"><circle cx="8" cy="8" r="4"/></a></svg>';
  const cleaned = sanitizeSvgText(trickySvg);
  assert.doesNotMatch(cleaned, /onload/i);
  assert.doesNotMatch(cleaned, /<script/i);
  assert.doesNotMatch(cleaned, /<animate/i);
  assert.doesNotMatch(cleaned, /&#x6a;/i);
  assert.match(cleaned, /<circle\b/);

  // Protocol-relative URLs (//evil.com) must be rejected in both sanitizer and normalizer
  const patch = sanitizeAdminSiteSettingsPatch({
    guestBanner: { href: '//evil.com/phish' },
    footer: { homeLinkUrl: '//evil.com/phish' },
    timezone: { offsetMinutes: 0, iana: 'UTC', label: 'UTC+0' },
  });
  assert.equal(patch.guestBanner, undefined);
  assert.equal(patch.footer, undefined);
  assert.equal(patch.timezone.offsetMinutes, 0);

  const normalizedUnsafe = normalizeSiteConfig({
    guestBanner: { href: '//evil.com' },
    footer: { homeLinkUrl: 'javascript:alert(1)' },
  });
  assert.equal(normalizedUnsafe.guestBanner.href, '/nian/write/?new=1');
  assert.equal(normalizedUnsafe.footer.homeLinkUrl, '/');

  // Runtime liveCfg overrides must take precedence over env defaults when passed explicitly
  const liveCfg = normalizeSiteConfig({ site: { name: '后台定制名', description: '后台定制简介' } });
  assert.equal(getSiteName({ SITE_NAME: '环境变量名' }, liveCfg), '后台定制名');
  assert.equal(getSiteDescription({ SITE_DESCRIPTION: '环境变量简介' }, liveCfg), '后台定制简介');

  // pickFirstAvailableColor works with Set of taken colors
  assert.equal(pickFirstAvailableColor(new Set(['blue', 'orange'])), 'rose');
});

test('reserved system slugs are excluded from tag normalization', async () => {
  const { normalizeTags } = await import('../functions/_lib/db.js');
  assert.deepEqual(normalizeTags(['write', 'dates', 'authors', 'stars', 'bookmarks', 'api', '随记']), ['随记']);
  assert.deepEqual(normalizeTags(['WRITE', 'Assets', 'feed.xml', '读书笔记']), ['读书笔记']);
});

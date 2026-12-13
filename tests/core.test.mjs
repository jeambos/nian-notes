import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_NINE_EMOJI_IDS,
  EMOJI_PRESET_CATALOG,
  renderPresetEmojiSvg,
} from '../assets/garden/emoji-catalog.js';
import {
  normalizeNoteContent,
  renderInlineMarkdown,
  renderNoteMarkdown,
} from '../assets/garden/markdown.js';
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

import { stripMarkdownToPlain, truncateCaption } from './_lib/share-meta.js';
import { getSiteDescription, getSiteName, getSiteOrigin } from './_lib/site-config.js';
import { getRuntimeSiteSettings } from './_lib/site-settings.js';
import { PUBLIC_NOTE_PREDICATE } from './_lib/queries.js';

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toRfc822(ms) {
  const d = new Date(Number(ms || Date.now()));
  return Number.isNaN(d.getTime()) ? new Date().toUTCString() : d.toUTCString();
}

export async function renderRssFeed(request, env, { tag = '' } = {}) {
  const siteSnap = await getRuntimeSiteSettings(env);
  const liveCfg = siteSnap.config;
  if (liveCfg.privacy.siteVisibility === 'private_site') {
    return new Response('Feed disabled in private site mode', {
      status: 403,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }

  const origin = getSiteOrigin(env, request, liveCfg) || new URL(request.url).origin;
  const siteName = getSiteName(env, liveCfg);
  const siteDesc = getSiteDescription(env, liveCfg);
  const cleanTag = String(tag || '').trim();

  let rows = [];
  if (env?.DB) {
    try {
      if (cleanTag) {
        const { results } = await env.DB.prepare(
          `SELECT n.id, n.content, n.created_at, u.display_name AS author_name, t.name AS tag_name
           FROM notes n
           JOIN note_tags nt ON nt.note_id = n.id
           JOIN tags t ON t.id = nt.tag_id
           LEFT JOIN users u ON u.id = n.author_id
           WHERE LOWER(t.name) = LOWER(?1) AND t.is_public = 1
             AND ${PUBLIC_NOTE_PREDICATE}
           ORDER BY n.created_at DESC, n.id DESC
           LIMIT 50`
        )
          .bind(cleanTag)
          .all();
        rows = results || [];
      } else {
        const { results } = await env.DB.prepare(
          `SELECT n.id, n.content, n.created_at, u.display_name AS author_name,
                  (SELECT t.name FROM note_tags nt JOIN tags t ON t.id = nt.tag_id WHERE nt.note_id = n.id ORDER BY t.id ASC LIMIT 1) AS tag_name
           FROM notes n
           LEFT JOIN users u ON u.id = n.author_id
           WHERE ${PUBLIC_NOTE_PREDICATE}
           ORDER BY n.created_at DESC, n.id DESC
           LIMIT 50`
        ).all();
        rows = results || [];
      }
    } catch {
      rows = [];
    }
  }

  const feedTitle = cleanTag ? `${cleanTag} · ${siteName}` : siteName;
  const feedLink = cleanTag
    ? `${origin}/nian/${encodeURIComponent(cleanTag)}`
    : `${origin}/nian`;
  const selfLink = cleanTag
    ? `${origin}/nian/${encodeURIComponent(cleanTag)}/feed.xml`
    : `${origin}/nian/feed.xml`;

  const itemsXml = rows
    .map((r) => {
      const tagName = r.tag_name || cleanTag || siteName;
      const plain = stripMarkdownToPlain(r.content);
      const itemTitle = `${tagName} · ${truncateCaption(plain, 32) || '随记'}`;
      const itemUrl = `${origin}/nian/${encodeURIComponent(tagName)}#note-${r.id}`;
      const author = r.author_name ? ` — ${r.author_name}` : '';
      return `    <item>
      <title>${escapeXml(itemTitle)}</title>
      <link>${escapeXml(itemUrl)}</link>
      <guid isPermaLink="true">${escapeXml(itemUrl)}</guid>
      <pubDate>${escapeXml(toRfc822(r.created_at))}</pubDate>
      <category>${escapeXml(tagName)}</category>
      <description>${escapeXml(`${plain}${author}`)}</description>
    </item>`;
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(feedTitle)}</title>
    <link>${escapeXml(feedLink)}</link>
    <description>${escapeXml(siteDesc)}</description>
    <language>${escapeXml(liveCfg.site.lang || 'zh-CN')}</language>
    <atom:link href="${escapeXml(selfLink)}" rel="self" type="application/rss+xml" />
    <lastBuildDate>${escapeXml(toRfc822(rows[0]?.created_at || Date.now()))}</lastBuildDate>
${itemsXml}
  </channel>
</rss>
`;

  return new Response(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/rss+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    },
  });
}

export async function renderRobotsTxt(request, env) {
  const siteSnap = await getRuntimeSiteSettings(env);
  const liveCfg = siteSnap.config;

  if (liveCfg.privacy.siteVisibility === 'private_site') {
    return new Response('User-agent: *\nDisallow: /\n', {
      status: 200,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'public, max-age=300',
      },
    });
  }

  const body = [
    'User-agent: Google-Extended',
    'Allow: /',
    'Disallow: /nian/write/',
    'Disallow: /nian/bookmarks',
    'Disallow: /nian/api/',
    'Disallow: /write/',
    'Disallow: /bookmarks',
    'Disallow: /api/',
    '',
    'User-agent: *',
    'Allow: /',
    'Disallow: /nian/write/',
    'Disallow: /nian/bookmarks',
    'Disallow: /nian/api/',
    'Disallow: /write/',
    'Disallow: /bookmarks',
    'Disallow: /api/',
    '',
  ].join('\n');

  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    },
  });
}

export async function renderSitemapXml() {
  return new Response('Not Found', {
    status: 404,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    },
  });
}

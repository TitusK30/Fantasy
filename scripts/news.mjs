/** ESPN's public NFL headlines feed. Its terms allow showing what the feed holds, unchanged, with credit and a link. */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const FEED = 'https://www.espn.com/espn/rss/nfl/news';
const ENTITY = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const plain = (s) => s.replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1').replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (all, k) => (k[0] === '#' ? String.fromCodePoint(k[1].toLowerCase() === 'x' ? parseInt(k.slice(2), 16) : Number(k.slice(1))) : ENTITY[k.toLowerCase()] ?? all)).trim();
export function parseFeed(xml) {
  return [...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/g)].map(([, item]) => {
    const tag = (t) => plain(new RegExp(`<${t}\\b[^>]*>([\\s\\S]*?)</${t}>`).exec(item)?.[1] ?? '');
    // The feed writes "EST" all year in Eastern time; Date.parse reads it as UTC-5.
    const at = Date.parse(tag('pubDate'));
    return { t: tag('title'), d: tag('description'), u: tag('link'), at: Number.isFinite(at) ? at : 0 };
  }).filter((x) => x.t && /^https:\/\/([a-z0-9-]+\.)*espn\.com\//.test(x.u));
}
export async function buildNews(out, get) {
  const r = await get(FEED, 2); const body = await r.text(); const items = parseFeed(body);
  // Says what came back, because the feed can answer a build server differently from a browser.
  if (!items.length) throw new Error(`no headlines in the feed (status ${r.status}, ${r.headers.get('content-type') ?? 'no type'}, ${body.length} characters, ${r.headers.get('x-amzn-waf-action') ?? 'no challenge'})`);
  writeFileSync(join(out, 'news.json'), JSON.stringify({ items }));
  console.log(`news.json  ${items.length} headlines`);
}

import { fetchText } from '../http.js';
import type { NewsItem } from '../types.js';
import { parseRss, stripHtml, toIsoDate } from './rss.js';

async function rssSource(
  url: string,
  source: string,
  sourceName: string,
  limit = 30,
): Promise<NewsItem[]> {
  const xml = await fetchText(url);
  return parseRss(xml)
    .slice(0, limit)
    .filter((it) => it.link)
    .map((it) => ({
      title: it.title,
      url: it.link,
      source,
      sourceName,
      summary: it.description ? it.description.slice(0, 300) : undefined,
      publishedAt: toIsoDate(it.pubDate),
      author: it.author || undefined,
    }));
}

export function gcoresNews(): Promise<NewsItem[]> {
  return rssSource('https://www.gcores.com/rss', 'gcores', '机核');
}

export function ithomeNews(): Promise<NewsItem[]> {
  return rssSource('https://www.ithome.com/rss/', 'ithome', 'IT之家');
}

function parseHtmlLinks(html: string, pattern: RegExp, base: string): Array<{ url: string; title: string }> {
  const seen = new Set<string>();
  const out: Array<{ url: string; title: string }> = [];
  let m: RegExpExecArray | null;
  while ((m = pattern.exec(html))) {
    const url = m[1].startsWith('http') ? m[1] : new URL(m[1], base).toString();
    const title = stripHtml(m[2]);
    if (title.length < 6 || seen.has(url)) continue;
    seen.add(url);
    out.push({ url, title });
  }
  return out;
}

export async function gamerskyNews(): Promise<NewsItem[]> {
  const html = await fetchText('https://www.gamersky.com/news/');
  const links = parseHtmlLinks(
    html,
    /<a[^>]+href=["'](https?:\/\/www\.gamersky\.com\/[\w]+\/\d{6}\/\d+\.shtml)["'][^>]*>([^<]{6,100})<\/a>/gi,
    'https://www.gamersky.com',
  );
  return links.slice(0, 30).map((l) => ({
    title: l.title,
    url: l.url,
    source: 'gamersky',
    sourceName: '游民星空',
  }));
}

export async function games3dmNews(): Promise<NewsItem[]> {
  const html = await fetchText('https://www.3dmgame.com/news/');
  const links = parseHtmlLinks(
    html,
    /<a[^>]+href=["'](https?:\/\/www\.3dmgame\.com\/news\/\d{6}\/\d+\.html)["'][^>]*>([^<]{6,100})<\/a>/gi,
    'https://www.3dmgame.com',
  );
  return links.slice(0, 30).map((l) => ({
    title: l.title,
    url: l.url,
    source: '3dm',
    sourceName: '3DM游戏网',
  }));
}

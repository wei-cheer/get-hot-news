import { fetchText } from '../http.js';
import type { NewsItem } from '../types.js';
import { parseRss, toIsoDate } from './rss.js';

function stripSourceSuffix(title: string, source: string): string {
  if (!source) return title;
  const suffix = ` - ${source}`;
  return title.endsWith(suffix) ? title.slice(0, -suffix.length).trim() : title;
}

export async function searchNewsGoogle(query: string, limit = 20): Promise<NewsItem[]> {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=zh-CN&gl=CN&ceid=CN:zh-Hans`;
  const xml = await fetchText(url, { timeoutMs: 20000 });
  return parseRss(xml)
    .slice(0, limit)
    .filter((it) => it.link)
    .map((it) => ({
      title: stripSourceSuffix(it.title, it.source),
      url: it.link,
      source: 'google_news',
      sourceName: it.source || 'Google 新闻',
      summary: it.description ? it.description.slice(0, 300) : undefined,
      publishedAt: toIsoDate(it.pubDate),
      author: it.source || undefined,
    }));
}

export async function searchNewsBing(query: string, limit = 20): Promise<NewsItem[]> {
  const url = `https://www.bing.com/news/search?q=${encodeURIComponent(query)}&format=rss`;
  const xml = await fetchText(url, { timeoutMs: 20000 });
  return parseRss(xml)
    .slice(0, limit)
    .filter((it) => it.link)
    .map((it) => ({
      title: it.title,
      url: it.link,
      source: 'bing_news',
      sourceName: it.source || 'Bing 新闻',
      summary: it.description ? it.description.slice(0, 300) : undefined,
      publishedAt: toIsoDate(it.pubDate),
    }));
}

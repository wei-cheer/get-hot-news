import { fetchText } from '../http.js';
import { stripHtml } from './rss.js';

export interface PageContent {
  url: string;
  title: string;
  text: string;
  truncated: boolean;
}

export async function fetchPage(url: string, maxLength = 4000): Promise<PageContent> {
  const raw = await fetchText(url, { timeoutMs: 20000 });
  const titleMatch = raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? stripHtml(titleMatch[1]) : '';
  const body = raw
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ');
  const text = stripHtml(body);
  const truncated = text.length > maxLength;
  return { url, title, text: truncated ? text.slice(0, maxLength) : text, truncated };
}

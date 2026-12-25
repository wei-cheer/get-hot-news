import { createHash } from 'node:crypto';

const TRACKING_PARAMS = /^(utm_.*|spm|from|source|fbclid|gclid|share_token|ref|ivk_sa|sa|ved)$/i;

export function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .replace(/[\s\u3000]+/g, '')
    .replace(/[，。！？、；：""''《》【】\[\]（）(){}<>|/\\~`!@#$%^&*+=:;"'.,?_-]/g, '');
}

export function canonicalUrl(raw: string): string {
  if (!raw) return '';
  try {
    const url = new URL(raw);
    const keep: string[] = [];
    for (const [key, value] of url.searchParams.entries()) {
      if (!TRACKING_PARAMS.test(key)) keep.push(`${key}=${value}`);
    }
    const query = keep.length ? `?${keep.sort().join('&')}` : '';
    const pathname = url.pathname.replace(/\/+$/, '') || '/';
    return `${url.protocol}//${url.hostname.toLowerCase()}${pathname}${query}`;
  } catch {
    return raw.trim();
  }
}

export function sha1(input: string): string {
  return createHash('sha1').update(input).digest('hex');
}

export function itemHash(title: string, url: string): string {
  const canonical = canonicalUrl(url);
  const base = canonical && canonical.length > 12 ? canonical : normalizeText(title);
  return sha1(base);
}

function bigrams(text: string): Set<string> {
  const normalized = normalizeText(text);
  const set = new Set<string>();
  if (normalized.length <= 1) {
    if (normalized) set.add(normalized);
    return set;
  }
  for (let i = 0; i < normalized.length - 1; i++) set.add(normalized.slice(i, i + 2));
  return set;
}

/** 中文标题相似度：字符二元组 Jaccard + 包含度，范围 0~1。 */
export function titleSimilarity(a: string, b: string): number {
  const setA = bigrams(a);
  const setB = bigrams(b);
  if (setA.size === 0 || setB.size === 0) return 0;
  let inter = 0;
  for (const gram of setA) if (setB.has(gram)) inter++;
  const jaccard = inter / (setA.size + setB.size - inter);
  const containment = inter / Math.min(setA.size, setB.size);
  return Math.max(jaccard, containment * 0.85);
}

export function isSimilarTitle(a: string, b: string): boolean {
  return titleSimilarity(a, b) >= 0.55;
}

export function matchKeyword(text: string, keywords: string[]): string | undefined {
  const haystack = normalizeText(text);
  for (const keyword of keywords) {
    const needle = normalizeText(keyword);
    if (needle && haystack.includes(needle)) return keyword;
  }
  return undefined;
}

/** 从模型输出中稳健地提取 JSON 对象。 */
export function extractJson(text: string): Record<string, unknown> | undefined {
  const cleaned = text.replace(/```(?:json)?/gi, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return undefined;
  try {
    return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return undefined;
  }
}

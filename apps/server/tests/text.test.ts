import { describe, expect, it } from 'vitest';
import {
  canonicalUrl,
  extractJson,
  itemHash,
  matchKeyword,
  normalizeText,
  titleSimilarity,
} from '../src/services/text.js';

describe('text utilities', () => {
  it('normalizes text by removing spaces and punctuation', () => {
    expect(normalizeText('《原神》 新版本，来了！')).toBe('原神新版本来了');
  });

  it('strips tracking params from urls', () => {
    expect(canonicalUrl('https://Example.com/a/b/?utm_source=x&id=3&spm=1#frag')).toBe(
      'https://example.com/a/b?id=3',
    );
  });

  it('keeps meaningful query params and trailing slash consistency', () => {
    expect(canonicalUrl('https://example.com/news/1/')).toBe('https://example.com/news/1');
  });

  it('produces stable item hashes for the same canonical url', () => {
    const a = itemHash('标题A', 'https://example.com/x?utm_source=1');
    const b = itemHash('标题B', 'https://example.com/x');
    expect(a).toBe(b);
  });

  it('falls back to title hash when url is empty', () => {
    expect(itemHash('只有标题', '')).toBe(itemHash('只有标题', ''));
    expect(itemHash('只有标题', '')).not.toBe(itemHash('另一个标题', ''));
  });

  it('computes high similarity for near-duplicate headlines', () => {
    const sim = titleSimilarity(
      '米哈游构建《原神》IP生态 未来如何“破圈”？',
      '米哈游构建原神IP生态，未来如何破圈',
    );
    expect(sim).toBeGreaterThan(0.75);
  });

  it('computes low similarity for unrelated headlines', () => {
    const sim = titleSimilarity('原神新版本今日上线', '明天北京大幅降温注意保暖');
    expect(sim).toBeLessThan(0.2);
  });

  it('matches keywords ignoring whitespace and punctuation', () => {
    expect(matchKeyword('《原 神》新角色公布', ['原神'])).toBe('原神');
    expect(matchKeyword('今天天气不错', ['原神'])).toBeUndefined();
  });

  it('extracts json from model output with fences and prose', () => {
    const parsed = extractJson('好的：\n```json\n{"relevant":true,"authenticity":90}\n```');
    expect(parsed).toEqual({ relevant: true, authenticity: 90 });
    expect(extractJson('no json here')).toBeUndefined();
  });
});

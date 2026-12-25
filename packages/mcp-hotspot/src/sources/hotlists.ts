import { fetchJson } from '../http.js';
import type { NewsItem } from '../types.js';

const WEIBO_HEADERS = { Referer: 'https://weibo.com/', Accept: 'application/json, text/plain, */*' };

export async function weiboHot(): Promise<NewsItem[]> {
  const data = await fetchJson<any>('https://weibo.com/ajax/side/hotSearch', { headers: WEIBO_HEADERS });
  const list: any[] = data?.data?.realtime ?? [];
  return list
    .filter((it) => it?.word)
    .map((it, index) => ({
      title: String(it.word),
      url: `https://s.weibo.com/weibo?q=${encodeURIComponent('#' + it.word + '#')}`,
      source: 'weibo',
      sourceName: '微博热搜',
      heat: typeof it.num === 'number' ? it.num : Math.max(1000 - index * 20, 100),
      category: it.label_name || it.category || '热搜',
    }));
}

export async function baiduHot(): Promise<NewsItem[]> {
  const data = await fetchJson<any>('https://top.baidu.com/api/board?platform=wise&tab=realtime', {
    headers: { Referer: 'https://top.baidu.com/' },
  });
  const list: any[] = data?.data?.cards?.[0]?.content?.[0]?.content ?? [];
  return list
    .filter((it) => it?.word)
    .map((it, index) => ({
      title: String(it.word),
      url: String(it.url || `https://www.baidu.com/s?wd=${encodeURIComponent(it.word)}`),
      source: 'baidu',
      sourceName: '百度热搜',
      heat: it.hotScore ? Number(it.hotScore) : Math.max(1000 - index * 20, 100),
      summary: it.desc ? String(it.desc) : undefined,
      category: it.hotTag === '1' ? '新' : it.hotTag === '3' ? '热' : undefined,
    }));
}

export async function bilibiliHot(): Promise<NewsItem[]> {
  const data = await fetchJson<any>('https://api.bilibili.com/x/web-interface/ranking/v2?rid=0&type=all', {
    headers: { Referer: 'https://www.bilibili.com/' },
  });
  const list: any[] = data?.data?.list ?? [];
  return list
    .map((it) => ({
      title: String(it.title ?? ''),
      url: String(it.short_link_v2 || `https://www.bilibili.com/video/${it.bvid}`),
      source: 'bilibili',
      sourceName: 'B站热门',
      summary: it.desc ? String(it.desc) : undefined,
      heat: Number(it?.stat?.view ?? 0),
      publishedAt: it.pubdate ? new Date(Number(it.pubdate) * 1000).toISOString() : undefined,
      category: it.tname || undefined,
      author: it?.owner?.name,
    }))
    .filter((it) => it.title);
}

export async function juejinHot(): Promise<NewsItem[]> {
  const data = await fetchJson<any>(
    'https://api.juejin.cn/content_api/v1/content/article_rank?category_id=1&type=hot',
    { headers: { Referer: 'https://juejin.cn/' } },
  );
  const list: any[] = data?.data ?? [];
  return list
    .map((it) => ({
      title: String(it?.content?.title ?? ''),
      url: `https://juejin.cn/post/${it?.content?.content_id}`,
      source: 'juejin',
      sourceName: '掘金热榜',
      summary: it?.content?.brief_content ? String(it.content.brief_content) : undefined,
      heat: Number(it?.content_counter?.hot_rank ?? it?.content_counter?.view ?? 0),
      author: it?.author?.name,
    }))
    .filter((it) => it.title);
}

export async function toutiaoHot(): Promise<NewsItem[]> {
  const data = await fetchJson<any>('https://www.toutiao.com/hot-event/hot-board/?origin=toutiao_pc', {
    headers: { Referer: 'https://www.toutiao.com/' },
  });
  const list: any[] = data?.data ?? [];
  return list
    .map((it, index) => ({
      title: String(it.Title ?? ''),
      url: String(it.Url || ''),
      source: 'toutiao',
      sourceName: '头条热榜',
      heat: Number(it.HotValue ?? Math.max(1000 - index * 20, 100)),
    }))
    .filter((it) => it.title);
}

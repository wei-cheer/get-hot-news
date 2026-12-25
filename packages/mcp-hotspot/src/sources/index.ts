import type { NewsItem, SourceMeta } from '../types.js';
import { baiduHot, bilibiliHot, juejinHot, toutiaoHot, weiboHot } from './hotlists.js';
import { games3dmNews, gamerskyNews, gcoresNews, ithomeNews } from './news.js';
import { searchNewsBing, searchNewsGoogle } from './search.js';

type Fetcher = () => Promise<NewsItem[]>;

export const SOURCES: Record<string, SourceMeta> = {
  weibo: { id: 'weibo', name: '微博热搜', category: 'hotlist', description: '微博实时热搜榜' },
  baidu: { id: 'baidu', name: '百度热搜', category: 'hotlist', description: '百度实时热搜榜' },
  toutiao: { id: 'toutiao', name: '头条热榜', category: 'hotlist', description: '今日头条热榜' },
  bilibili: { id: 'bilibili', name: 'B站热门', category: 'hotlist', description: 'B站全站热门视频' },
  juejin: { id: 'juejin', name: '掘金热榜', category: 'hotlist', description: '掘金技术热榜' },
  gcores: { id: 'gcores', name: '机核', category: 'news', description: '机核网最新游戏/文化资讯' },
  gamersky: { id: 'gamersky', name: '游民星空', category: 'news', description: '游民星空游戏新闻' },
  '3dm': { id: '3dm', name: '3DM游戏网', category: 'news', description: '3DM 游戏新闻' },
  ithome: { id: 'ithome', name: 'IT之家', category: 'news', description: 'IT之家科技资讯' },
  google_news: { id: 'google_news', name: 'Google 新闻搜索', category: 'search', description: '按关键词全网新闻搜索' },
};

const FETCHERS: Record<string, Fetcher> = {
  weibo: weiboHot,
  baidu: baiduHot,
  toutiao: toutiaoHot,
  bilibili: bilibiliHot,
  juejin: juejinHot,
  gcores: gcoresNews,
  gamersky: gamerskyNews,
  '3dm': games3dmNews,
  ithome: ithomeNews,
};

export function listSources(): SourceMeta[] {
  return Object.values(SOURCES);
}

export async function getHotList(sourceId: string): Promise<NewsItem[]> {
  const fetcher = FETCHERS[sourceId];
  if (!fetcher) throw new Error(`未知热点源: ${sourceId}`);
  return fetcher();
}

export async function searchNews(query: string, limit = 20): Promise<NewsItem[]> {
  try {
    return await searchNewsGoogle(query, limit);
  } catch (err) {
    try {
      return await searchNewsBing(query, limit);
    } catch {
      throw err;
    }
  }
}

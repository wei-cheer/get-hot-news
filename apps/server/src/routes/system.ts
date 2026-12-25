import { Router } from 'express';
import type { AppContext } from '../context.js';
import { itemToApi, runToApi } from '../mappers.js';

const FALLBACK_SOURCES = [
  { id: 'weibo', name: '微博热搜', category: 'hotlist', description: '微博实时热搜榜' },
  { id: 'baidu', name: '百度热搜', category: 'hotlist', description: '百度实时热搜榜' },
  { id: 'toutiao', name: '头条热榜', category: 'hotlist', description: '今日头条热榜' },
  { id: 'bilibili', name: 'B站热门', category: 'hotlist', description: 'B站全站热门视频' },
  { id: 'juejin', name: '掘金热榜', category: 'hotlist', description: '掘金技术热榜' },
  { id: 'gcores', name: '机核', category: 'news', description: '机核网最新游戏/文化资讯' },
  { id: 'gamersky', name: '游民星空', category: 'news', description: '游民星空游戏新闻' },
  { id: '3dm', name: '3DM游戏网', category: 'news', description: '3DM 游戏新闻' },
  { id: 'ithome', name: 'IT之家', category: 'news', description: 'IT之家科技资讯' },
  { id: 'google_news', name: 'Google 新闻搜索', category: 'search', description: '按关键词全网新闻搜索' },
];

const DAY = 24 * 60 * 60 * 1000;

function localDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function localHourKey(date: Date): string {
  return `${localDateKey(date)} ${String(date.getHours()).padStart(2, '0')}`;
}

export function systemRoutes(ctx: AppContext): Router {
  const router = Router();
  const { db, config, ai, mcp } = ctx;
  let sourceCache: { at: number; sources: any[] } | undefined;

  router.get('/health', (_req, res) => {
    res.json({
      ok: true,
      name: 'HotPulse 热点雷达',
      version: '1.0.0',
      time: new Date().toISOString(),
      ai: ai.status(),
      firecrawlAvailable: mcp.isAvailable('firecrawl'),
    });
  });

  router.get('/sources', async (_req, res) => {
    if (sourceCache && Date.now() - sourceCache.at < 5 * 60_000) {
      res.json({ sources: sourceCache.sources, firecrawlAvailable: mcp.isAvailable('firecrawl') });
      return;
    }
    let sources: any[] = FALLBACK_SOURCES;
    try {
      const result = await mcp.call('hotspot', 'list_sources', {});
      if (Array.isArray(result?.sources) && result.sources.length) sources = result.sources;
    } catch {
      // 使用内置兜底列表
    }
    sourceCache = { at: Date.now(), sources };
    res.json({ sources, firecrawlAvailable: mcp.isAvailable('firecrawl') });
  });

  router.get('/stats/overview', (_req, res) => {
    const count = (sql: string, ...params: Array<string | number>) =>
      (db.prepare(sql).get(...params) as { c: number }).c;
    const now = new Date();
    const startOfToday = new Date(now);
    startOfToday.setHours(0, 0, 0, 0);
    const todayIso = startOfToday.toISOString();
    const weekAgo = new Date(now.getTime() - 6 * DAY);
    weekAgo.setHours(0, 0, 0, 0);

    const itemsTotal = count('SELECT COUNT(*) AS c FROM items');
    const itemsToday = count('SELECT COUNT(*) AS c FROM items WHERE collected_at >= ?', todayIso);
    const credibleTotal = count("SELECT COUNT(*) AS c FROM items WHERE verdict = 'real' AND is_rumor = 0");
    const credibleToday = count(
      "SELECT COUNT(*) AS c FROM items WHERE verdict = 'real' AND is_rumor = 0 AND collected_at >= ?",
      todayIso,
    );
    const unread = count('SELECT COUNT(*) AS c FROM notifications WHERE read = 0');
    const monitorsTotal = count('SELECT COUNT(*) AS c FROM monitors');
    const monitorsEnabled = count('SELECT COUNT(*) AS c FROM monitors WHERE enabled = 1');
    const schedulesTotal = count('SELECT COUNT(*) AS c FROM schedules');
    const schedulesEnabled = count('SELECT COUNT(*) AS c FROM schedules WHERE enabled = 1');

    const rows = db
      .prepare('SELECT collected_at, verdict, is_rumor, source_name, keyword FROM items WHERE collected_at >= ?')
      .all(weekAgo.toISOString()) as Array<{
      collected_at: string;
      verdict: string | null;
      is_rumor: number;
      source_name: string;
      keyword: string | null;
    }>;

    const trend7d = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(weekAgo.getTime() + i * DAY);
      return { date: localDateKey(d), items: 0, credible: 0 };
    });
    const trendMap = new Map(trend7d.map((t) => [t.date, t]));
    const hourMap = new Map<string, { hour: string; items: number; credible: number }>();
    for (let i = 23; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 60 * 60 * 1000);
      hourMap.set(localHourKey(d), { hour: `${String(d.getHours()).padStart(2, '0')}:00`, items: 0, credible: 0 });
    }
    const sourceMap = new Map<string, number>();
    const keywordMap = new Map<string, number>();

    for (const row of rows) {
      const date = new Date(row.collected_at);
      const credible = row.verdict === 'real' && !row.is_rumor;
      const bucket = trendMap.get(localDateKey(date));
      if (bucket) {
        bucket.items++;
        if (credible) bucket.credible++;
      }
      const hourBucket = hourMap.get(localHourKey(date));
      if (hourBucket) {
        hourBucket.items++;
        if (credible) hourBucket.credible++;
      }
      sourceMap.set(row.source_name, (sourceMap.get(row.source_name) ?? 0) + 1);
      if (row.keyword) keywordMap.set(row.keyword, (keywordMap.get(row.keyword) ?? 0) + 1);
    }

    const sourceDist = Array.from(sourceMap.entries())
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 8);
    const topKeywords = Array.from(keywordMap.entries())
      .map(([keyword, value]) => ({ keyword, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 8);
    const recentItems = (
      db
        .prepare("SELECT * FROM items WHERE verdict = 'real' AND is_rumor = 0 ORDER BY id DESC LIMIT 6")
        .all() as any[]
    ).map((r) => itemToApi(r));
    const recentRuns = (
      db.prepare('SELECT * FROM runs ORDER BY id DESC LIMIT 6').all() as any[]
    ).map(runToApi);

    res.json({
      counts: {
        monitorsTotal,
        monitorsEnabled,
        schedulesTotal,
        schedulesEnabled,
        itemsTotal,
        itemsToday,
        credibleTotal,
        credibleToday,
        unread,
      },
      trend7d,
      trend24h: Array.from(hourMap.values()),
      sourceDist,
      topKeywords,
      recentItems,
      recentRuns,
      serverTime: now.toISOString(),
      ai: ai.status(),
      firecrawlAvailable: mcp.isAvailable('firecrawl'),
      port: config.port,
    });
  });

  return router;
}

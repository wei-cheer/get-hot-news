import { describe, expect, it, vi } from 'vitest';
import { Collector } from '../src/services/collector.js';
import { EventBus, Notifier } from '../src/services/notifier.js';
import {
  FakeAi,
  FakeMcp,
  credibleVerdict,
  makeItem,
  notCredibleVerdict,
  testConfig,
  testDb,
} from './helpers.js';
import type { FakeMcpData } from './helpers.js';

function setup(options: {
  mcp?: Partial<FakeMcpData>;
  judge?: Parameters<typeof FakeAi>[0];
  configured?: boolean;
  firecrawl?: boolean;
  maxCandidates?: number;
}) {
  const db = testDb();
  const config = testConfig({
    firecrawlApiKey: options.firecrawl ? 'fc-key' : '',
    maxCandidates: options.maxCandidates ?? 24,
    aiConcurrency: 2,
  });
  const bus = new EventBus();
  const fetchMock = vi.fn(async () => new Response('ok', { status: 200 }));
  const notifier = new Notifier(db, bus, config, fetchMock as unknown as typeof fetch);
  const mcp = new FakeMcp({
    hotLists: options.mcp?.hotLists ?? {},
    searchResults: options.mcp?.searchResults ?? {},
    firecrawlResults: options.firecrawl ? options.mcp?.firecrawlResults ?? {} : undefined,
    failSources: options.mcp?.failSources,
  });
  const ai = new FakeAi(options.judge ?? (() => credibleVerdict()), options.configured ?? true);
  const collector = new Collector(db, config, mcp, ai, notifier, bus);
  return { db, config, bus, notifier, mcp, ai, collector, fetchMock };
}

const monitorParams = {
  scope: 'monitor' as const,
  scopeId: 1,
  scopeName: '原神监控',
  keywords: ['原神'],
  sources: ['weibo'],
  useWebSearch: false,
  minAuthenticity: 60,
  notifyChannels: ['inapp' as const],
};

describe('Collector', () => {
  it('prefilters hot-list items by keyword, stores credible hits and notifies', async () => {
    const { collector, db } = setup({
      mcp: {
        hotLists: {
          weibo: [
            makeItem({ title: '原神新版本今日上线', url: 'https://weibo.com/1' }),
            makeItem({ title: '今日天气晴', url: 'https://weibo.com/2' }),
          ],
        },
      },
    });
    const summary = await collector.collect(monitorParams);
    expect(summary.collected).toBe(2);
    expect(summary.candidates).toBe(1);
    expect(summary.judged).toBe(1);
    expect(summary.matched).toBe(1);
    expect(summary.credible).toBe(1);
    expect(summary.notifications).toBe(1);
    expect(summary.items).toHaveLength(1);
    expect(summary.items[0].keyword).toBe('原神');
    expect(summary.items[0].notified).toBe(1);
    const notifications = db.prepare('SELECT * FROM notifications').all() as any[];
    expect(notifications).toHaveLength(1);
    expect(notifications[0].title).toContain('原神');
    expect(notifications[0].read).toBe(0);
    const run = db.prepare('SELECT * FROM runs WHERE id = ?').get(summary.runId) as any;
    expect(run.status).toBe('done');
    expect(run.credible).toBe(1);
  });

  it('stores suspicious items but does not notify', async () => {
    const { collector, db } = setup({
      mcp: { hotLists: { weibo: [makeItem({ title: '原神小道消息曝光', url: 'https://weibo.com/3' })] } },
      judge: () => notCredibleVerdict(),
    });
    const summary = await collector.collect(monitorParams);
    expect(summary.matched).toBe(1);
    expect(summary.credible).toBe(0);
    expect(summary.notifications).toBe(0);
    expect(summary.items[0].verdict).toBe('suspicious');
    expect(summary.items[0].notified).toBe(0);
    const count = (db.prepare('SELECT COUNT(*) AS c FROM notifications').get() as any).c;
    expect(count).toBe(0);
  });

  it('drops irrelevant items completely', async () => {
    const { collector } = setup({
      mcp: { hotLists: { weibo: [makeItem({ title: '原神风特攻队队员去世', url: 'https://weibo.com/4' })] } },
      judge: () => credibleVerdict({ relevant: false, authenticity: 0, verdict: 'irrelevant', summary: '' }),
    });
    const summary = await collector.collect(monitorParams);
    expect(summary.judged).toBe(1);
    expect(summary.matched).toBe(0);
    expect(summary.items).toHaveLength(0);
    expect(summary.notifications).toBe(0);
  });

  it('includes web search results and parses firecrawl results', async () => {
    const { collector, mcp } = setup({
      firecrawl: true,
      mcp: {
        searchResults: {
          原神: [makeItem({ title: '开放世界游戏观察', url: 'https://news.example.com/a', source: 'google_news', sourceName: 'Google 新闻', fromWebSearch: true })],
        },
        firecrawlResults: {
          '原神 最新消息': [
            { title: '原神新版爆料', url: 'https://www.163.com/dy/article/1.html', source: 'news', description: 'desc' } as any,
          ],
        },
      },
    });
    const summary = await collector.collect({ ...monitorParams, useWebSearch: true });
    expect(summary.collected).toBe(2);
    expect(summary.candidates).toBe(2);
    const fc = summary.items.find((it) => it.source === 'firecrawl');
    expect(fc?.source_name).toBe('163.com');
    expect(mcp.calls.some((c) => c.server === 'firecrawl' && c.tool === 'firecrawl_search')).toBe(true);
  });

  it('merges near-duplicate titles and counts cross sources', async () => {
    const { collector } = setup({
      mcp: {
        hotLists: {
          weibo: [
            makeItem({ title: '原神新版本今日上线', url: 'https://weibo.com/10' }),
            makeItem({ title: '原神新版本今日上线！', url: 'https://weibo.com/11' }),
          ],
        },
        searchResults: {
          原神: [
            makeItem({
              title: '原神新版本今日上线了',
              url: 'https://news.example.com/12',
              source: 'google_news',
              sourceName: '新浪网',
              fromWebSearch: true,
            }),
          ],
        },
      },
    });
    const summary = await collector.collect({ ...monitorParams, useWebSearch: true });
    expect(summary.candidates).toBe(1);
    // 两个微博条目属于同一信源，加上新浪网，共 2 个独立信源
    expect(summary.items[0].cross_sources).toBe(2);
  });

  it('dedupes across runs so the same story is not judged or notified twice', async () => {
    const { collector } = setup({
      mcp: { hotLists: { weibo: [makeItem({ title: '原神新版本今日上线', url: 'https://weibo.com/20' })] } },
    });
    const first = await collector.collect(monitorParams);
    expect(first.notifications).toBe(1);
    const second = await collector.collect(monitorParams);
    expect(second.candidates).toBe(1);
    expect(second.judged).toBe(0);
    expect(second.items).toHaveLength(0);
    expect(second.notifications).toBe(0);
  });

  it('continues when one source fails and records the error', async () => {
    const { collector } = setup({
      mcp: {
        failSources: ['weibo'],
        hotLists: { baidu: [makeItem({ title: '原神联动活动公布', url: 'https://baidu.com/1', source: 'baidu', sourceName: '百度热搜' })] },
      },
    });
    const summary = await collector.collect({ ...monitorParams, sources: ['weibo', 'baidu'] });
    expect(summary.errors.some((e) => e.includes('weibo'))).toBe(true);
    expect(summary.items).toHaveLength(1);
  });

  it('fails clearly when AI is not configured', async () => {
    const { collector, db } = setup({
      configured: false,
      mcp: { hotLists: { weibo: [makeItem({ title: '原神新版本今日上线' })] } },
    });
    await expect(collector.collect(monitorParams)).rejects.toThrow('未配置硅基流动 API Key');
    const run = db.prepare('SELECT * FROM runs ORDER BY id DESC LIMIT 1').get() as any;
    expect(run.status).toBe('failed');
  });

  it('respects minAuthenticity for notifications while keeping the item', async () => {
    const { collector } = setup({
      mcp: { hotLists: { weibo: [makeItem({ title: '原神新版本今日上线', url: 'https://weibo.com/30' })] } },
      judge: () => credibleVerdict({ authenticity: 80, verdict: 'real' }),
    });
    const summary = await collector.collect({ ...monitorParams, minAuthenticity: 90 });
    expect(summary.matched).toBe(1);
    expect(summary.credible).toBe(0);
    expect(summary.notifications).toBe(0);
    expect(summary.items).toHaveLength(1);
  });

  it('sends a digest notification for schedules', async () => {
    const { collector } = setup({
      mcp: {
        hotLists: {
          weibo: [
            makeItem({ title: '原神新版本今日上线', url: 'https://weibo.com/40' }),
            makeItem({ title: '原神联动瑞幸咖啡', url: 'https://weibo.com/41' }),
          ],
        },
      },
    });
    const summary = await collector.collect({
      ...monitorParams,
      scope: 'schedule',
      digest: true,
    });
    // 2 条单条通知 + 1 条汇总通知
    expect(summary.notifications).toBe(3);
    expect(summary.items).toHaveLength(2);
  });

  it('manual collect does not notify unless channels are explicitly given', async () => {
    const { collector, db } = setup({
      mcp: { hotLists: { weibo: [makeItem({ title: '原神新版本今日上线', url: 'https://weibo.com/50' })] } },
    });
    const summary = await collector.collect({
      ...monitorParams,
      scope: 'manual',
      scopeId: 0,
      notifyChannels: [],
    });
    expect(summary.notifications).toBe(0);
    const count = (db.prepare('SELECT COUNT(*) AS c FROM notifications').get() as any).c;
    expect(count).toBe(0);
  });
});

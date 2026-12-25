import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import type { AppContext } from '../src/context.js';
import { SiliconFlowFilter } from '../src/services/ai-filter.js';
import { Collector } from '../src/services/collector.js';
import { EventBus, Notifier } from '../src/services/notifier.js';
import { SchedulerService } from '../src/services/scheduler.js';
import { getAppSettings } from '../src/settings.js';
import { FakeMcp, makeItem, testConfig, testDb, type FakeMcpData } from './helpers.js';

function buildApp(mcpData: Partial<FakeMcpData> = {}) {
  const db = testDb();
  const config = testConfig({
    mockAi: true,
    siliconflowApiKey: 'sk-1234567890abcdef',
    firecrawlApiKey: '',
  });
  const bus = new EventBus();
  const mcp = new FakeMcp({
    hotLists: mcpData.hotLists ?? {},
    searchResults: mcpData.searchResults ?? {},
    failSources: mcpData.failSources,
  });
  const ai = new SiliconFlowFilter(db, config);
  const fetchMock = vi.fn(async () => new Response('ok', { status: 200 }));
  const notifier = new Notifier(db, bus, config, fetchMock as unknown as typeof fetch);
  const collector = new Collector(db, config, mcp, ai, notifier, bus);
  const scheduler = new SchedulerService(db, collector, () => {});
  const ctx = { db, config, bus, mcp, ai, notifier, collector, scheduler } as unknown as AppContext;
  const app = createApp(ctx);
  return { app, db, config, mcp, scheduler, fetchMock };
}

describe('HTTP API', () => {
  it('serves health and basic metadata', async () => {
    const { app } = buildApp();
    const health = await request(app).get('/api/health').expect(200);
    expect(health.body.ok).toBe(true);
    expect(health.body.name).toContain('HotPulse');

    const sources = await request(app).get('/api/sources').expect(200);
    expect(sources.body.sources.length).toBeGreaterThanOrEqual(10);
    expect(sources.body.firecrawlAvailable).toBe(false);
  });

  it('creates, lists, updates, checks and deletes monitors', async () => {
    const { app } = buildApp({
      hotLists: {
        weibo: [makeItem({ title: '原神新版本今日上线', url: 'https://weibo.com/1' })],
      },
    });

    const invalid = await request(app).post('/api/monitors').send({ name: 'x', keywords: [] }).expect(400);
    expect(invalid.body.error).toBe('参数校验失败');

    const created = await request(app)
      .post('/api/monitors')
      .send({
        name: '原神监控',
        keywords: ['原神', '原神 '],
        sources: ['weibo'],
        intervalMinutes: 15,
      })
      .expect(201);
    expect(created.body.monitor.id).toBeGreaterThan(0);
    expect(created.body.monitor.keywords).toEqual(['原神']);
    expect(created.body.monitor.enabled).toBe(true);
    expect(created.body.monitor.nextCheckAt).toBeTruthy();
    const id = created.body.monitor.id;

    const list = await request(app).get('/api/monitors').expect(200);
    expect(list.body.monitors).toHaveLength(1);
    expect(list.body.monitors[0].stats).toEqual({ items: 0, credible: 0 });

    const updated = await request(app)
      .put(`/api/monitors/${id}`)
      .send({ name: '原神监控2', intervalMinutes: 60 })
      .expect(200);
    expect(updated.body.monitor.name).toBe('原神监控2');
    expect(updated.body.monitor.intervalMinutes).toBe(60);

    const check = await request(app).post(`/api/monitors/${id}/check`).expect(200);
    expect(check.body.summary.credible).toBe(1);
    expect(check.body.summary.items[0].title).toBe('原神新版本今日上线');

    const after = await request(app).get('/api/monitors').expect(200);
    expect(after.body.monitors[0].stats.items).toBe(1);
    expect(after.body.monitors[0].lastCheckedAt).toBeTruthy();

    await request(app).delete(`/api/monitors/${id}`).expect(200);
    const empty = await request(app).get('/api/monitors').expect(200);
    expect(empty.body.monitors).toHaveLength(0);
  });

  it('returns 404 when checking a missing monitor', async () => {
    const { app } = buildApp();
    const res = await request(app).post('/api/monitors/999/check').expect(409);
    expect(res.body.error).toContain('不存在');
  });

  it('validates cron expressions and manages schedules', async () => {
    const { app } = buildApp({
      hotLists: { weibo: [makeItem({ title: '原神联动活动公布', url: 'https://weibo.com/2' })] },
    });
    const bad = await request(app)
      .post('/api/schedules')
      .send({ name: '早报', keywords: ['原神'], cron: 'not-a-cron' })
      .expect(400);
    expect(bad.body.error).toContain('cron');

    const created = await request(app)
      .post('/api/schedules')
      .send({ name: '每日早报', keywords: ['原神'], cron: '0 9 * * *', sources: ['weibo'] })
      .expect(201);
    expect(created.body.schedule.nextRunAt).toBeTruthy();
    const id = created.body.schedule.id;

    const list = await request(app).get('/api/schedules').expect(200);
    expect(list.body.schedules).toHaveLength(1);

    const updated = await request(app)
      .put(`/api/schedules/${id}`)
      .send({ enabled: false })
      .expect(200);
    expect(updated.body.schedule.enabled).toBe(false);

    const run = await request(app).post(`/api/schedules/${id}/run`).expect(200);
    expect(run.body.summary.credible).toBe(1);
    expect(run.body.summary.notifications).toBe(2); // 单条 + 汇总

    await request(app).delete(`/api/schedules/${id}`).expect(200);
    const empty = await request(app).get('/api/schedules').expect(200);
    expect(empty.body.schedules).toHaveLength(0);
  });

  it('runs manual collect, lists items with filters and returns stats', async () => {
    const { app } = buildApp({
      hotLists: {
        weibo: [
          makeItem({ title: '原神新版本今日上线', url: 'https://weibo.com/10' }),
          makeItem({ title: '原神风特攻队历史回顾', url: 'https://weibo.com/11' }),
        ],
      },
    });
    const res = await request(app)
      .post('/api/collect')
      .send({ keywords: '原神, 崩坏', sources: ['weibo'], useWebSearch: false })
      .expect(200);
    expect(res.body.summary.runId).toBeGreaterThan(0);
    expect(res.body.summary.candidates).toBe(2);

    const items = await request(app).get('/api/items?scope=manual&credible=1').expect(200);
    expect(items.body.total).toBeGreaterThanOrEqual(1);
    expect(items.body.items.every((it: any) => it.verdict === 'real')).toBe(true);

    const search = await request(app).get('/api/items?q=新版本').expect(200);
    expect(search.body.total).toBe(1);
    const missing = await request(app).get('/api/items?q=不存在的关键词xyz').expect(200);
    expect(missing.body.total).toBe(0);

    const bad = await request(app).post('/api/collect').send({ keywords: '   ' }).expect(400);
    expect(bad.body.error).toContain('关键词');

    const stats = await request(app).get('/api/stats/overview').expect(200);
    expect(stats.body.trend7d).toHaveLength(7);
    expect(stats.body.trend24h).toHaveLength(24);
    expect(stats.body.counts.itemsTotal).toBeGreaterThanOrEqual(1);

    const runs = await request(app).get('/api/runs?scope=manual').expect(200);
    expect(runs.body.runs.length).toBeGreaterThanOrEqual(1);
    expect(runs.body.runs[0].type).toBe('manual');
  });

  it('manages notifications lifecycle', async () => {
    const { app, db } = buildApp({
      hotLists: { weibo: [makeItem({ title: '原神新版本今日上线', url: 'https://weibo.com/20' })] },
    });
    await request(app)
      .post('/api/monitors')
      .send({ name: 'm', keywords: ['原神'], sources: ['weibo'], useWebSearch: false })
      .expect(201);
    await request(app).post('/api/monitors/1/check').expect(200);

    const list = await request(app).get('/api/notifications').expect(200);
    expect(list.body.total).toBe(1);
    expect(list.body.unread).toBe(1);
    expect(list.body.notifications[0].channels).toEqual(['inapp', 'webhook', 'email']);

    const unread = await request(app).get('/api/notifications/unread-count').expect(200);
    expect(unread.body.count).toBe(1);

    const id = list.body.notifications[0].id;
    await request(app).post(`/api/notifications/${id}/read`).expect(200);
    expect((await request(app).get('/api/notifications/unread-count')).body.count).toBe(0);

    db.prepare("INSERT INTO notifications (title, body, level, channels, read, created_at) VALUES ('t','b','info','[]',0,?)").run(new Date().toISOString());
    await request(app).post('/api/notifications/read-all').expect(200);
    expect((await request(app).get('/api/notifications/unread-count')).body.count).toBe(0);

    await request(app).delete(`/api/notifications/${id}`).expect(200);
    const after = await request(app).get('/api/notifications').expect(200);
    expect(after.body.total).toBe(1);
  });

  it('masks secrets, keeps them when blank, and updates settings', async () => {
    const { app, db, config } = buildApp();
    const initial = await request(app).get('/api/settings').expect(200);
    expect(initial.body.settings.siliconflowApiKey).toBe('');
    expect(initial.body.settings.siliconflowApiKeySet).toBe(true);
    expect(initial.body.settings.siliconflowApiKeyMask).toBe('sk-1****cdef');
    expect(initial.body.settings.notifyEmailPassSet).toBe(false);

    // 空字符串不覆盖已有密钥
    await request(app)
      .put('/api/settings')
      .send({ siliconflowApiKey: '', siliconflowModel: 'Qwen/Qwen3-8B' })
      .expect(200);
    expect(getAppSettings(db, config).siliconflowApiKey).toBe('sk-1234567890abcdef');
    expect(getAppSettings(db, config).siliconflowModel).toBe('Qwen/Qwen3-8B');

    // 掩码串也不会覆盖
    await request(app).put('/api/settings').send({ siliconflowApiKey: 'sk-1****cdef' }).expect(200);
    expect(getAppSettings(db, config).siliconflowApiKey).toBe('sk-1234567890abcdef');

    const updated = await request(app)
      .put('/api/settings')
      .send({
        siliconflowApiKey: 'sk-newkey-1234567890',
        notifyWebhookUrl: 'https://hooks.example.com/x',
        notifyWebhookType: 'generic',
        notifyEmailEnabled: true,
        notifyEmailProvider: 'qq',
        notifyEmailUser: 'me@qq.com',
        notifyEmailPass: 'secret-pass',
        notifyEmailTo: 'me@qq.com',
      })
      .expect(200);
    expect(updated.body.settings.siliconflowApiKeyMask).toBe('sk-n****7890');
    expect(updated.body.settings.notifyEmailPassSet).toBe(true);
    expect(updated.body.settings.notifyWebhookUrl).toBe('https://hooks.example.com/x');

    const testAi = await request(app).post('/api/settings/test-ai').expect(200);
    expect(testAi.body.ok).toBe(true);
  });
});

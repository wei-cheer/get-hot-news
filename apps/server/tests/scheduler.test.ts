import { describe, expect, it, vi } from 'vitest';
import { Collector } from '../src/services/collector.js';
import { EventBus, Notifier } from '../src/services/notifier.js';
import { SchedulerService, nextCronDate, validateCron } from '../src/services/scheduler.js';
import { FakeAi, FakeMcp, credibleVerdict, makeItem, testConfig, testDb } from './helpers.js';

function setup() {
  const db = testDb();
  const config = testConfig();
  const bus = new EventBus();
  const mcp = new FakeMcp({
    hotLists: { weibo: [makeItem({ title: '原神新版本今日上线', url: 'https://weibo.com/1' })] },
    searchResults: {},
  });
  const ai = new FakeAi(() => credibleVerdict());
  const notifier = new Notifier(db, bus, config, vi.fn() as unknown as typeof fetch);
  const collector = new Collector(db, config, mcp, ai, notifier, bus);
  const scheduler = new SchedulerService(db, collector, () => {});
  return { db, scheduler, listener: mcp };
}

describe('cron helpers', () => {
  it('validates cron expressions', () => {
    expect(validateCron('*/5 * * * *')).toBe(true);
    expect(validateCron('0 9 * * 1-5')).toBe(true);
    expect(validateCron('invalid')).toBe(false);
    expect(validateCron('61 * * * *')).toBe(false);
  });

  it('computes the next run date in the future', () => {
    const from = new Date('2026-12-25T08:00:00');
    const next = nextCronDate('0 9 * * *', from);
    expect(next).toBeTruthy();
    expect(next!.getHours()).toBe(9);
    expect(next!.getTime()).toBeGreaterThan(from.getTime());
    expect(nextCronDate('bad', from)).toBeUndefined();
  });
});

describe('SchedulerService', () => {
  it('runs a monitor, records last/next check times and collects items', async () => {
    const { db, scheduler } = setup();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO monitors (name, keywords, sources, use_web_search, interval_minutes, min_authenticity, notify_channels, enabled, next_check_at, created_at, updated_at)
       VALUES ('原神监控', '["原神"]', '["weibo"]', 0, 30, 60, '["inapp"]', 1, ?, ?, ?)`,
    ).run(now, now, now);

    const before = new Date();
    const summary = await scheduler.runMonitor(1);
    expect(summary.credible).toBe(1);
    const monitor = db.prepare('SELECT * FROM monitors WHERE id = 1').get() as any;
    expect(monitor.last_checked_at).toBeTruthy();
    const nextCheck = new Date(monitor.next_check_at);
    expect(nextCheck.getTime()).toBeGreaterThan(before.getTime() + 25 * 60_000);
    const items = db.prepare("SELECT * FROM items WHERE scope = 'monitor' AND scope_id = 1").all();
    expect(items).toHaveLength(1);
  });

  it('runs a schedule, updates run timestamps and sends digest', async () => {
    const { db, scheduler } = setup();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO schedules (name, keywords, sources, use_web_search, cron, min_authenticity, notify_channels, enabled, created_at, updated_at)
       VALUES ('每日早报', '["原神"]', '["weibo"]', 0, '0 9 * * *', 60, '["inapp"]', 1, ?, ?)`,
    ).run(now, now);

    const summary = await scheduler.runSchedule(1);
    expect(summary.credible).toBe(1);
    expect(summary.notifications).toBe(2);
    const schedule = db.prepare('SELECT * FROM schedules WHERE id = 1').get() as any;
    expect(schedule.last_run_at).toBeTruthy();
    expect(schedule.next_run_at).toBeTruthy();
    expect(new Date(schedule.next_run_at).getHours()).toBe(9);
  });

  it('reloadSchedules registers tasks for enabled schedules and sets next_run_at', () => {
    const { db, scheduler } = setup();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO schedules (name, keywords, sources, use_web_search, cron, min_authenticity, notify_channels, enabled, created_at, updated_at)
       VALUES ('每5分钟', '["原神"]', '["weibo"]', 0, '*/5 * * * *', 60, '["inapp"]', 1, ?, ?)`,
    ).run(now, now);
    db.prepare(
      `INSERT INTO schedules (name, keywords, sources, use_web_search, cron, min_authenticity, notify_channels, enabled, created_at, updated_at)
       VALUES ('已禁用', '["原神"]', '["weibo"]', 0, '*/5 * * * *', 60, '["inapp"]', 0, ?, ?)`,
    ).run(now, now);

    scheduler.reloadSchedules();
    const rows = db.prepare('SELECT id, next_run_at FROM schedules ORDER BY id').all() as any[];
    expect(rows[0].next_run_at).toBeTruthy();
    expect(rows[1].next_run_at).toBeNull();
    scheduler.stop();
  });

  it('throws when triggering a missing monitor or schedule', async () => {
    const { scheduler } = setup();
    await expect(scheduler.runMonitor(42)).rejects.toThrow('不存在');
    await expect(scheduler.runSchedule(42)).rejects.toThrow('不存在');
  });
});

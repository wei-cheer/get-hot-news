import { Router } from 'express';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { monitorToApi, scheduleToApi } from '../mappers.js';
import { nextCronDate, validateCron } from '../services/scheduler.js';
import type { MonitorRecord, ScheduleRecord } from '../types.js';
import { addMinutes, HttpError, nowIso } from '../utils.js';

export const DEFAULT_SOURCES = [
  'weibo',
  'baidu',
  'toutiao',
  'bilibili',
  'juejin',
  'gcores',
  'gamersky',
  '3dm',
  'ithome',
];

const channelsSchema = z.array(z.enum(['inapp', 'webhook', 'email'])).min(1);
const keywordsSchema = z
  .array(z.string().trim().min(1).max(50))
  .min(1)
  .max(10)
  .transform((list) => Array.from(new Set(list)));

const baseFields = {
  name: z.string().trim().min(1).max(60),
  keywords: keywordsSchema,
  sources: z.array(z.string().min(1)).max(20),
  useWebSearch: z.boolean(),
  minAuthenticity: z.number().int().min(0).max(100),
  notifyChannels: channelsSchema,
  enabled: z.boolean(),
};

const monitorCreateSchema = z.object({
  ...baseFields,
  sources: z.array(z.string().min(1)).max(20).default(DEFAULT_SOURCES),
  useWebSearch: z.boolean().default(true),
  intervalMinutes: z.number().int().min(1).max(1440).default(30),
  minAuthenticity: z.number().int().min(0).max(100).default(60),
  notifyChannels: channelsSchema.default(['inapp', 'webhook', 'email']),
  enabled: z.boolean().default(true),
});

const monitorUpdateSchema = z.object({
  ...baseFields,
  intervalMinutes: z.number().int().min(1).max(1440),
}).partial();

export const scheduleCreateSchema = z.object({
  name: z.string().trim().min(1).max(60),
  keywords: keywordsSchema,
  sources: z.array(z.string().min(1)).max(20).default(DEFAULT_SOURCES),
  useWebSearch: z.boolean().default(true),
  cron: z.string().trim().min(1).max(60),
  minAuthenticity: z.number().int().min(0).max(100).default(60),
  notifyChannels: channelsSchema.default(['inapp', 'webhook', 'email']),
  enabled: z.boolean().default(true),
});

const scheduleUpdateSchema = scheduleCreateSchema.partial();

function assertCron(expr: string): void {
  if (!validateCron(expr)) {
    throw new HttpError(400, 'cron 表达式无效，例如 "0 9 * * *" 表示每天 9 点执行');
  }
}

export function monitorRoutes(ctx: AppContext): Router {
  const router = Router();
  const { db, scheduler } = ctx;

  router.get('/monitors', (_req, res) => {
    const rows = db
      .prepare(
        `SELECT m.*,
          (SELECT COUNT(*) FROM items i WHERE i.scope = 'monitor' AND i.scope_id = m.id) AS items_count,
          (SELECT COUNT(*) FROM items i WHERE i.scope = 'monitor' AND i.scope_id = m.id AND i.verdict = 'real' AND i.is_rumor = 0) AS credible_count
         FROM monitors m ORDER BY m.id DESC`,
      )
      .all() as any[];
    res.json({
      monitors: rows.map((r) => monitorToApi(r as MonitorRecord, { items: r.items_count, credible: r.credible_count })),
    });
  });

  router.post('/monitors', (req, res) => {
    const body = monitorCreateSchema.parse(req.body ?? {});
    const now = nowIso();
    const result = db
      .prepare(
        `INSERT INTO monitors (name, keywords, sources, use_web_search, interval_minutes, min_authenticity, notify_channels, enabled, last_checked_at, next_check_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`,
      )
      .run(
        body.name,
        JSON.stringify(body.keywords),
        JSON.stringify(body.sources),
        body.useWebSearch ? 1 : 0,
        body.intervalMinutes,
        body.minAuthenticity,
        JSON.stringify(body.notifyChannels),
        body.enabled ? 1 : 0,
        addMinutes(now, body.intervalMinutes),
        now,
        now,
      );
    const row = db.prepare('SELECT * FROM monitors WHERE id = ?').get(Number(result.lastInsertRowid)) as unknown as MonitorRecord;
    res.status(201).json({ monitor: monitorToApi(row, { items: 0, credible: 0 }) });
  });

  router.put('/monitors/:id', (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM monitors WHERE id = ?').get(id) as unknown as MonitorRecord | undefined;
    if (!existing) {
      res.status(404).json({ error: '关键词监控不存在' });
      return;
    }
    const body = monitorUpdateSchema.parse(req.body ?? {});
    const now = nowIso();
    const merged = {
      name: body.name ?? existing.name,
      keywords: body.keywords ?? JSON.parse(existing.keywords),
      sources: body.sources ?? JSON.parse(existing.sources),
      useWebSearch: body.useWebSearch ?? Boolean(existing.use_web_search),
      intervalMinutes: body.intervalMinutes ?? existing.interval_minutes,
      minAuthenticity: body.minAuthenticity ?? existing.min_authenticity,
      notifyChannels: body.notifyChannels ?? JSON.parse(existing.notify_channels),
      enabled: body.enabled ?? Boolean(existing.enabled),
    };
    const becameEnabled = merged.enabled && !existing.enabled;
    const intervalChanged = merged.intervalMinutes !== existing.interval_minutes;
    const nextCheckAt =
      becameEnabled || intervalChanged || !existing.next_check_at
        ? addMinutes(now, merged.intervalMinutes)
        : existing.next_check_at;
    db.prepare(
      `UPDATE monitors SET name = ?, keywords = ?, sources = ?, use_web_search = ?, interval_minutes = ?,
         min_authenticity = ?, notify_channels = ?, enabled = ?, next_check_at = ?, updated_at = ? WHERE id = ?`,
    ).run(
      merged.name,
      JSON.stringify(merged.keywords),
      JSON.stringify(merged.sources),
      merged.useWebSearch ? 1 : 0,
      merged.intervalMinutes,
      merged.minAuthenticity,
      JSON.stringify(merged.notifyChannels),
      merged.enabled ? 1 : 0,
      nextCheckAt,
      now,
      id,
    );
    const row = db.prepare('SELECT * FROM monitors WHERE id = ?').get(id) as unknown as MonitorRecord;
    res.json({ monitor: monitorToApi(row) });
  });

  router.delete('/monitors/:id', (req, res) => {
    const id = Number(req.params.id);
    db.prepare("DELETE FROM items WHERE scope = 'monitor' AND scope_id = ?").run(id);
    db.prepare('DELETE FROM notifications WHERE monitor_id = ?').run(id);
    const result = db.prepare('DELETE FROM monitors WHERE id = ?').run(id);
    res.json({ ok: Number(result.changes) > 0 });
  });

  router.post('/monitors/:id/check', async (req, res) => {
    const id = Number(req.params.id);
    try {
      const summary = await scheduler.runMonitor(id);
      res.json({ summary });
    } catch (err) {
      res.status(409).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // ---- 定时任务 ----

  router.get('/schedules', (_req, res) => {
    const rows = db
      .prepare(
        `SELECT s.*,
          (SELECT COUNT(*) FROM items i WHERE i.scope = 'schedule' AND i.scope_id = s.id) AS items_count,
          (SELECT COUNT(*) FROM items i WHERE i.scope = 'schedule' AND i.scope_id = s.id AND i.verdict = 'real' AND i.is_rumor = 0) AS credible_count
         FROM schedules s ORDER BY s.id DESC`,
      )
      .all() as any[];
    res.json({
      schedules: rows.map((r) => scheduleToApi(r as ScheduleRecord, { items: r.items_count, credible: r.credible_count })),
    });
  });

  router.post('/schedules', (req, res) => {
    const body = scheduleCreateSchema.parse(req.body ?? {});
    assertCron(body.cron);
    const now = nowIso();
    const next = nextCronDate(body.cron);
    const result = db
      .prepare(
        `INSERT INTO schedules (name, keywords, sources, use_web_search, cron, min_authenticity, notify_channels, enabled, last_run_at, next_run_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`,
      )
      .run(
        body.name,
        JSON.stringify(body.keywords),
        JSON.stringify(body.sources),
        body.useWebSearch ? 1 : 0,
        body.cron,
        body.minAuthenticity,
        JSON.stringify(body.notifyChannels),
        body.enabled ? 1 : 0,
        next ? next.toISOString() : null,
        now,
        now,
      );
    scheduler.reloadSchedules();
    const row = db.prepare('SELECT * FROM schedules WHERE id = ?').get(Number(result.lastInsertRowid)) as unknown as ScheduleRecord;
    res.status(201).json({ schedule: scheduleToApi(row, { items: 0, credible: 0 }) });
  });

  router.put('/schedules/:id', (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM schedules WHERE id = ?').get(id) as unknown as ScheduleRecord | undefined;
    if (!existing) {
      res.status(404).json({ error: '定时任务不存在' });
      return;
    }
    const body = scheduleUpdateSchema.parse(req.body ?? {});
    if (body.cron) assertCron(body.cron);
    const now = nowIso();
    const merged = {
      name: body.name ?? existing.name,
      keywords: body.keywords ?? JSON.parse(existing.keywords),
      sources: body.sources ?? JSON.parse(existing.sources),
      useWebSearch: body.useWebSearch ?? Boolean(existing.use_web_search),
      cron: body.cron ?? existing.cron,
      minAuthenticity: body.minAuthenticity ?? existing.min_authenticity,
      notifyChannels: body.notifyChannels ?? JSON.parse(existing.notify_channels),
      enabled: body.enabled ?? Boolean(existing.enabled),
    };
    const next = nextCronDate(merged.cron);
    db.prepare(
      `UPDATE schedules SET name = ?, keywords = ?, sources = ?, use_web_search = ?, cron = ?, min_authenticity = ?,
         notify_channels = ?, enabled = ?, next_run_at = ?, updated_at = ? WHERE id = ?`,
    ).run(
      merged.name,
      JSON.stringify(merged.keywords),
      JSON.stringify(merged.sources),
      merged.useWebSearch ? 1 : 0,
      merged.cron,
      merged.minAuthenticity,
      JSON.stringify(merged.notifyChannels),
      merged.enabled ? 1 : 0,
      merged.enabled && next ? next.toISOString() : null,
      now,
      id,
    );
    scheduler.reloadSchedules();
    const row = db.prepare('SELECT * FROM schedules WHERE id = ?').get(id) as unknown as ScheduleRecord;
    res.json({ schedule: scheduleToApi(row) });
  });

  router.delete('/schedules/:id', (req, res) => {
    const id = Number(req.params.id);
    db.prepare("DELETE FROM items WHERE scope = 'schedule' AND scope_id = ?").run(id);
    db.prepare('DELETE FROM notifications WHERE schedule_id = ?').run(id);
    const result = db.prepare('DELETE FROM schedules WHERE id = ?').run(id);
    scheduler.reloadSchedules();
    res.json({ ok: Number(result.changes) > 0 });
  });

  router.post('/schedules/:id/run', async (req, res) => {
    const id = Number(req.params.id);
    try {
      const summary = await scheduler.runSchedule(id);
      res.json({ summary });
    } catch (err) {
      res.status(409).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  return router;
}

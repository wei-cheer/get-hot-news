import cron, { type ScheduledTask } from 'node-cron';
import parser from 'cron-parser';
import type { DatabaseSync } from 'node:sqlite';
import type { MonitorRecord, NotifyChannel, ScheduleRecord } from '../types.js';
import { addMinutes, errorMessage, nowIso, safeJson } from '../utils.js';
import type { CollectSummary, Collector } from './collector.js';

export function validateCron(expr: string): boolean {
  return cron.validate(expr);
}

export function nextCronDate(expr: string, from: Date = new Date()): Date | undefined {
  try {
    return parser.parseExpression(expr, { currentDate: from }).next().toDate();
  } catch {
    return undefined;
  }
}

export function monitorToParams(monitor: MonitorRecord) {
  return {
    scope: 'monitor' as const,
    scopeId: monitor.id,
    scopeName: monitor.name,
    keywords: safeJson<string[]>(monitor.keywords, []),
    sources: safeJson<string[]>(monitor.sources, []),
    useWebSearch: Boolean(monitor.use_web_search),
    minAuthenticity: monitor.min_authenticity,
    notifyChannels: safeJson<NotifyChannel[]>(monitor.notify_channels, ['inapp']),
  };
}

export function scheduleToParams(schedule: ScheduleRecord) {
  return {
    scope: 'schedule' as const,
    scopeId: schedule.id,
    scopeName: schedule.name,
    keywords: safeJson<string[]>(schedule.keywords, []),
    sources: safeJson<string[]>(schedule.sources, []),
    useWebSearch: Boolean(schedule.use_web_search),
    minAuthenticity: schedule.min_authenticity,
    notifyChannels: safeJson<NotifyChannel[]>(schedule.notify_channels, ['inapp']),
    digest: true,
  };
}

export class SchedulerService {
  private tasks = new Map<number, ScheduledTask>();
  private ticker?: NodeJS.Timeout;
  private running = new Set<string>();
  private started = false;

  constructor(
    private readonly db: DatabaseSync,
    private readonly collector: Collector,
    private readonly onError: (message: string) => void = (m) => console.error(`[scheduler] ${m}`),
  ) {}

  start(): void {
    if (this.started) return;
    this.started = true;
    this.reconcileMonitors();
    this.reloadSchedules();
    this.ticker = setInterval(() => void this.checkMonitors(), 30_000);
    this.ticker.unref?.();
    void this.checkMonitors();
  }

  stop(): void {
    this.started = false;
    for (const task of this.tasks.values()) task.stop();
    this.tasks.clear();
    if (this.ticker) clearInterval(this.ticker);
    this.ticker = undefined;
  }

  private reconcileMonitors(): void {
    // 未设置下次检查时间的监控按各自间隔延后（过期的会在 tick 中立即补跑）
    const rows = this.db
      .prepare('SELECT id, interval_minutes FROM monitors WHERE enabled = 1 AND next_check_at IS NULL')
      .all() as Array<{ id: number; interval_minutes: number }>;
    for (const row of rows) {
      this.db
        .prepare('UPDATE monitors SET next_check_at = ? WHERE id = ?')
        .run(addMinutes(nowIso(), Math.max(1, row.interval_minutes)), row.id);
    }
  }

  reloadSchedules(): void {
    for (const task of this.tasks.values()) task.stop();
    this.tasks.clear();
    const schedules = this.db.prepare('SELECT * FROM schedules WHERE enabled = 1').all() as unknown as ScheduleRecord[];
    for (const schedule of schedules) {
      if (!validateCron(schedule.cron)) {
        this.onError(`定时任务「${schedule.name}」cron 表达式无效：${schedule.cron}`);
        continue;
      }
      const next = nextCronDate(schedule.cron);
      this.db
        .prepare('UPDATE schedules SET next_run_at = ? WHERE id = ?')
        .run(next ? next.toISOString() : null, schedule.id);
      try {
        const task = cron.schedule(schedule.cron, () => {
          void this.runSchedule(schedule.id).catch((err) => this.onError(`定时任务执行失败：${errorMessage(err)}`));
        });
        this.tasks.set(schedule.id, task);
      } catch (err) {
        this.onError(`注册定时任务失败：${errorMessage(err)}`);
      }
    }
  }

  private async checkMonitors(): Promise<void> {
    const due = this.db
      .prepare('SELECT * FROM monitors WHERE enabled = 1 AND (next_check_at IS NULL OR next_check_at <= ?)')
      .all(nowIso()) as unknown as MonitorRecord[];
    for (const monitor of due) {
      const key = `monitor:${monitor.id}`;
      if (this.running.has(key)) continue;
      // 先推进下次检查时间，避免同一分钟重复触发
      this.db
        .prepare('UPDATE monitors SET next_check_at = ? WHERE id = ?')
        .run(addMinutes(nowIso(), Math.max(1, monitor.interval_minutes)), monitor.id);
      void this.runMonitor(monitor.id).catch((err) => this.onError(`关键词监控执行失败：${errorMessage(err)}`));
    }
  }

  async runMonitor(id: number): Promise<CollectSummary> {
    const monitor = this.db.prepare('SELECT * FROM monitors WHERE id = ?').get(id) as unknown as MonitorRecord | undefined;
    if (!monitor) throw new Error('关键词监控不存在');
    const key = `monitor:${id}`;
    if (this.running.has(key)) throw new Error('该关键词监控正在执行中，请稍候');
    this.running.add(key);
    try {
      const summary = await this.collector.collect(monitorToParams(monitor));
      const now = nowIso();
      this.db
        .prepare('UPDATE monitors SET last_checked_at = ?, next_check_at = ?, updated_at = ? WHERE id = ?')
        .run(now, addMinutes(now, Math.max(1, monitor.interval_minutes)), now, id);
      return summary;
    } finally {
      this.running.delete(key);
    }
  }

  async runSchedule(id: number): Promise<CollectSummary> {
    const schedule = this.db.prepare('SELECT * FROM schedules WHERE id = ?').get(id) as unknown as ScheduleRecord | undefined;
    if (!schedule) throw new Error('定时任务不存在');
    const key = `schedule:${id}`;
    if (this.running.has(key)) throw new Error('该定时任务正在执行中，请稍候');
    this.running.add(key);
    try {
      const summary = await this.collector.collect(scheduleToParams(schedule));
      const now = nowIso();
      const next = nextCronDate(schedule.cron);
      this.db
        .prepare('UPDATE schedules SET last_run_at = ?, next_run_at = ?, updated_at = ? WHERE id = ?')
        .run(now, next ? next.toISOString() : null, now, id);
      return summary;
    } finally {
      this.running.delete(key);
    }
  }

  isRunning(scope: 'monitor' | 'schedule', id: number): boolean {
    return this.running.has(`${scope}:${id}`);
  }
}

import type {
  ItemRecord,
  MonitorRecord,
  NotificationRecord,
  ScheduleRecord,
} from './types.js';
import { safeJson } from './utils.js';

export function itemToApi(row: ItemRecord) {
  return {
    id: row.id,
    scope: row.scope,
    scopeId: row.scope_id,
    title: row.title,
    url: row.url,
    source: row.source,
    sourceName: row.source_name,
    summary: row.summary,
    publishedAt: row.published_at,
    collectedAt: row.collected_at,
    heat: row.heat,
    keyword: row.keyword,
    runId: row.run_id,
    relevant: Boolean(row.relevant),
    authenticity: row.authenticity,
    verdict: row.verdict,
    isRumor: Boolean(row.is_rumor),
    reason: row.reason,
    aiSummary: row.ai_summary,
    category: row.category,
    sentiment: row.sentiment,
    crossSources: row.cross_sources,
    notified: Boolean(row.notified),
  };
}

export function notificationToApi(row: NotificationRecord) {
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    level: row.level,
    channels: safeJson<string[]>(row.channels, []),
    itemId: row.item_id,
    runId: row.run_id,
    monitorId: row.monitor_id,
    scheduleId: row.schedule_id,
    read: Boolean(row.read),
    createdAt: row.created_at,
    meta: safeJson<Record<string, unknown>>(row.meta, {}),
  };
}

export function runToApi(row: any) {
  return {
    id: row.id,
    type: row.type,
    refId: row.ref_id,
    refName: row.ref_name,
    status: row.status,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    collected: row.collected,
    candidates: row.candidates,
    judged: row.judged,
    matched: row.matched,
    credible: row.credible,
    notifications: row.notifications,
    error: row.error,
    detail: safeJson<Record<string, unknown>>(row.detail, {}),
  };
}

export function monitorToApi(row: MonitorRecord, stats?: { items?: number; credible?: number }) {
  return {
    id: row.id,
    name: row.name,
    keywords: safeJson<string[]>(row.keywords, []),
    sources: safeJson<string[]>(row.sources, []),
    useWebSearch: Boolean(row.use_web_search),
    intervalMinutes: row.interval_minutes,
    minAuthenticity: row.min_authenticity,
    notifyChannels: safeJson<string[]>(row.notify_channels, ['inapp']),
    enabled: Boolean(row.enabled),
    lastCheckedAt: row.last_checked_at,
    nextCheckAt: row.next_check_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    stats: stats ?? undefined,
  };
}

export function scheduleToApi(row: ScheduleRecord, stats?: { items?: number; credible?: number }) {
  return {
    id: row.id,
    name: row.name,
    keywords: safeJson<string[]>(row.keywords, []),
    sources: safeJson<string[]>(row.sources, []),
    useWebSearch: Boolean(row.use_web_search),
    cron: row.cron,
    minAuthenticity: row.min_authenticity,
    notifyChannels: safeJson<string[]>(row.notify_channels, ['inapp']),
    enabled: Boolean(row.enabled),
    lastRunAt: row.last_run_at,
    nextRunAt: row.next_run_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    stats: stats ?? undefined,
  };
}

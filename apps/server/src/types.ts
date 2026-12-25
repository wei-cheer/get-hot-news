export interface RawItem {
  title: string;
  url: string;
  source: string;
  sourceName: string;
  summary?: string;
  publishedAt?: string;
  heat?: number;
  category?: string;
  author?: string;
  matchedKeyword?: string;
  fromWebSearch?: boolean;
}

export interface FilterVerdict {
  relevant: boolean;
  authenticity: number;
  verdict: 'real' | 'suspicious' | 'fake' | 'irrelevant';
  isRumor: boolean;
  reason: string;
  summary: string;
  category: string;
  sentiment: 'positive' | 'neutral' | 'negative';
}

export interface JudgeContext {
  keywords: string[];
  item: RawItem;
  crossSources: number;
  relatedTitles: string[];
}

export interface AiFilter {
  judge(ctx: JudgeContext): Promise<FilterVerdict>;
}

export interface ItemRecord {
  id: number;
  scope: 'monitor' | 'schedule' | 'manual';
  scope_id: number;
  title: string;
  url: string;
  source: string;
  source_name: string;
  summary: string | null;
  published_at: string | null;
  collected_at: string;
  heat: number | null;
  keyword: string | null;
  run_id: number | null;
  relevant: number;
  authenticity: number;
  verdict: string;
  is_rumor: number;
  reason: string | null;
  ai_summary: string | null;
  category: string | null;
  sentiment: string | null;
  cross_sources: number;
  dedupe_hash: string;
  notified: number;
}

export interface NotificationRecord {
  id: number;
  title: string;
  body: string;
  level: 'info' | 'success' | 'warning' | 'danger';
  channels: string;
  item_id: number | null;
  run_id: number | null;
  monitor_id: number | null;
  schedule_id: number | null;
  read: number;
  created_at: string;
  meta: string | null;
}

export interface MonitorRecord {
  id: number;
  name: string;
  keywords: string;
  sources: string;
  use_web_search: number;
  interval_minutes: number;
  min_authenticity: number;
  notify_channels: string;
  enabled: number;
  last_checked_at: string | null;
  next_check_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ScheduleRecord {
  id: number;
  name: string;
  keywords: string;
  sources: string;
  use_web_search: number;
  cron: string;
  min_authenticity: number;
  notify_channels: string;
  enabled: number;
  last_run_at: string | null;
  next_run_at: string | null;
  created_at: string;
  updated_at: string;
}

export type NotifyChannel = 'inapp' | 'webhook' | 'email';

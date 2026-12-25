export type Verdict = 'real' | 'suspicious' | 'fake' | 'irrelevant';
export type NotifyChannel = 'inapp' | 'webhook' | 'email';

export interface HotItem {
  id: number;
  scope: 'monitor' | 'schedule' | 'manual';
  scopeId: number;
  title: string;
  url: string;
  source: string;
  sourceName: string;
  summary: string | null;
  publishedAt: string | null;
  collectedAt: string;
  heat: number | null;
  keyword: string | null;
  runId: number | null;
  relevant: boolean;
  authenticity: number;
  verdict: Verdict;
  isRumor: boolean;
  reason: string | null;
  aiSummary: string | null;
  category: string | null;
  sentiment: string | null;
  crossSources: number;
  notified: boolean;
}

export interface NotificationItem {
  id: number;
  title: string;
  body: string;
  level: 'info' | 'success' | 'warning' | 'danger';
  channels: string[];
  itemId: number | null;
  runId: number | null;
  monitorId: number | null;
  scheduleId: number | null;
  read: boolean;
  createdAt: string;
  meta: Record<string, any>;
}

export interface Monitor {
  id: number;
  name: string;
  keywords: string[];
  sources: string[];
  useWebSearch: boolean;
  intervalMinutes: number;
  minAuthenticity: number;
  notifyChannels: NotifyChannel[];
  enabled: boolean;
  lastCheckedAt: string | null;
  nextCheckAt: string | null;
  createdAt: string;
  updatedAt: string;
  stats?: { items?: number; credible?: number };
}

export interface Schedule {
  id: number;
  name: string;
  keywords: string[];
  sources: string[];
  useWebSearch: boolean;
  cron: string;
  minAuthenticity: number;
  notifyChannels: NotifyChannel[];
  enabled: boolean;
  lastRunAt: string | null;
  nextRunAt: string | null;
  createdAt: string;
  updatedAt: string;
  stats?: { items?: number; credible?: number };
}

export interface RunItem {
  id: number;
  type: 'monitor' | 'schedule' | 'manual';
  refId: number | null;
  refName: string | null;
  status: 'running' | 'done' | 'failed';
  startedAt: string;
  finishedAt: string | null;
  collected: number;
  candidates: number;
  judged: number;
  matched: number;
  credible: number;
  notifications: number;
  error: string | null;
  detail: Record<string, any>;
}

export interface SourceMeta {
  id: string;
  name: string;
  category: 'hotlist' | 'news' | 'search';
  description: string;
}

export interface CollectSummary {
  runId: number;
  status: 'done' | 'failed';
  collected: number;
  candidates: number;
  judged: number;
  matched: number;
  credible: number;
  notifications: number;
  errors: string[];
  items: HotItem[];
  startedAt: string;
  finishedAt: string;
}

export interface Overview {
  counts: {
    monitorsTotal: number;
    monitorsEnabled: number;
    schedulesTotal: number;
    schedulesEnabled: number;
    itemsTotal: number;
    itemsToday: number;
    credibleTotal: number;
    credibleToday: number;
    unread: number;
  };
  trend7d: Array<{ date: string; items: number; credible: number }>;
  trend24h: Array<{ hour: string; items: number; credible: number }>;
  sourceDist: Array<{ name: string; value: number }>;
  topKeywords: Array<{ keyword: string; value: number }>;
  recentItems: HotItem[];
  recentRuns: RunItem[];
  serverTime: string;
  ai: { configured: boolean; model: string; mock: boolean };
  firecrawlAvailable: boolean;
  port: number;
}

export interface PublicSettings {
  siliconflowApiKey: string;
  siliconflowApiKeySet: boolean;
  siliconflowApiKeyMask: string;
  siliconflowModel: string;
  siliconflowBaseUrl: string;
  firecrawlApiKey: string;
  firecrawlApiKeySet: boolean;
  firecrawlApiKeyMask: string;
  notifyWebhookUrl: string;
  notifyWebhookType: 'auto' | 'dingtalk' | 'feishu' | 'wecom' | 'serverchan' | 'generic';
  notifyEmailEnabled: boolean;
  notifyEmailProvider: 'qq' | '163' | 'gmail' | 'custom';
  notifyEmailUser: string;
  notifyEmailPass: string;
  notifyEmailPassSet: boolean;
  notifyEmailTo: string;
  notifyEmailHost: string;
  notifyEmailPort: number;
}

export interface LiveHotSource {
  source: string;
  items: Array<{ title: string; url: string; source: string; sourceName: string; heat: number }>;
}

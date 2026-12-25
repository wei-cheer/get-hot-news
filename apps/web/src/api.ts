import type {
  CollectSummary,
  HotItem,
  LiveHotSource,
  Monitor,
  NotificationItem,
  Overview,
  PublicSettings,
  RunItem,
  Schedule,
  SourceMeta,
} from './types';

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = { ...(options.headers as Record<string, string>) };
  if (options.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
  let res: Response;
  try {
    res = await fetch(`/api${path}`, { ...options, headers });
  } catch {
    throw new Error('无法连接后端服务，请确认服务已启动');
  }
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const message = data?.error || `请求失败（${res.status}）`;
    throw new Error(message);
  }
  return data as T;
}

const json = (body: unknown): RequestInit => ({ body: JSON.stringify(body) });

function qs(params: Record<string, string | number | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
  }
  const str = search.toString();
  return str ? `?${str}` : '';
}

export interface MonitorInput {
  name: string;
  keywords: string[];
  sources: string[];
  useWebSearch: boolean;
  intervalMinutes: number;
  minAuthenticity: number;
  notifyChannels: string[];
  enabled: boolean;
}

export interface ScheduleInput {
  name: string;
  keywords: string[];
  sources: string[];
  useWebSearch: boolean;
  cron: string;
  minAuthenticity: number;
  notifyChannels: string[];
  enabled: boolean;
}

export const api = {
  health: () => request<{ ok: boolean; ai: { configured: boolean; model: string; mock: boolean }; firecrawlAvailable: boolean }>('/health'),
  sources: () => request<{ sources: SourceMeta[]; firecrawlAvailable: boolean }>('/sources'),
  overview: () => request<Overview>('/stats/overview'),
  liveHot: () => request<{ sources: LiveHotSource[] }>('/live-hot'),

  monitors: () => request<{ monitors: Monitor[] }>('/monitors'),
  createMonitor: (input: MonitorInput) => request<{ monitor: Monitor }>('/monitors', { method: 'POST', ...json(input) }),
  updateMonitor: (id: number, input: Partial<MonitorInput>) =>
    request<{ monitor: Monitor }>(`/monitors/${id}`, { method: 'PUT', ...json(input) }),
  deleteMonitor: (id: number) => request<{ ok: boolean }>(`/monitors/${id}`, { method: 'DELETE' }),
  checkMonitor: (id: number) => request<{ summary: CollectSummary }>(`/monitors/${id}/check`, { method: 'POST' }),

  schedules: () => request<{ schedules: Schedule[] }>('/schedules'),
  createSchedule: (input: ScheduleInput) => request<{ schedule: Schedule }>('/schedules', { method: 'POST', ...json(input) }),
  updateSchedule: (id: number, input: Partial<ScheduleInput>) =>
    request<{ schedule: Schedule }>(`/schedules/${id}`, { method: 'PUT', ...json(input) }),
  deleteSchedule: (id: number) => request<{ ok: boolean }>(`/schedules/${id}`, { method: 'DELETE' }),
  runSchedule: (id: number) => request<{ summary: CollectSummary }>(`/schedules/${id}/run`, { method: 'POST' }),

  collect: (input: {
    keywords: string[] | string;
    sources?: string[];
    useWebSearch?: boolean;
    minAuthenticity?: number;
    notify?: boolean;
    maxCandidates?: number;
  }) => request<{ summary: CollectSummary }>('/collect', { method: 'POST', ...json(input) }),

  items: (params: Record<string, string | number | undefined>) =>
    request<{ items: HotItem[]; total: number; page: number; pageSize: number }>(`/items${qs(params)}`),
  item: (id: number) => request<{ item: HotItem }>(`/items/${id}`),

  runs: (params: Record<string, string | number | undefined> = {}) =>
    request<{ runs: RunItem[] }>(`/runs${qs(params)}`),

  notifications: (params: Record<string, string | number | undefined> = {}) =>
    request<{ notifications: NotificationItem[]; total: number; unread: number }>(`/notifications${qs(params)}`),
  unreadCount: () => request<{ count: number }>('/notifications/unread-count'),
  readNotification: (id: number) => request<{ ok: boolean }>(`/notifications/${id}/read`, { method: 'POST' }),
  readAllNotifications: () => request<{ ok: boolean }>('/notifications/read-all', { method: 'POST' }),
  deleteNotification: (id: number) => request<{ ok: boolean }>(`/notifications/${id}`, { method: 'DELETE' }),

  settings: () => request<{ settings: PublicSettings; ai: { configured: boolean; model: string; mock: boolean }; firecrawlAvailable: boolean }>('/settings'),
  updateSettings: (patch: Record<string, unknown>) =>
    request<{ settings: PublicSettings; ai: { configured: boolean; model: string; mock: boolean }; firecrawlAvailable: boolean }>('/settings', {
      method: 'PUT',
      ...json(patch),
    }),
  testAi: () => request<{ ok: boolean; model: string; reply?: string; error?: string }>('/settings/test-ai', { method: 'POST' }),
  testWebhook: (body: { url?: string; type?: string }) =>
    request<{ channel: string; ok: boolean; error?: string }>('/settings/test-webhook', { method: 'POST', ...json(body) }),
  testEmail: (body: Record<string, unknown>) =>
    request<{ channel: string; ok: boolean; error?: string }>('/settings/test-email', { method: 'POST', ...json(body) }),
};

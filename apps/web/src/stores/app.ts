import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { ElNotification } from 'element-plus';
import { api } from '../api';
import type { NotificationItem, Overview, SourceMeta } from '../types';

export const useAppStore = defineStore('app', () => {
  const unread = ref(0);
  const notifications = ref<NotificationItem[]>([]);
  const drawerOpen = ref(false);
  const sseConnected = ref(false);
  const overview = ref<Overview | null>(null);
  const sources = ref<SourceMeta[]>([]);
  const firecrawlAvailable = ref(false);
  const desktopNotify = ref(localStorage.getItem('hotpulse.desktopNotify') === '1');
  let eventSource: EventSource | null = null;
  let lastRunEventAt = 0;

  const desktopSupported = computed(() => typeof window !== 'undefined' && 'Notification' in window);

  async function refreshUnread(): Promise<void> {
    try {
      unread.value = (await api.unreadCount()).count;
    } catch {
      // 后端未就绪时忽略
    }
  }

  async function loadNotifications(params: Record<string, string | number | undefined> = {}) {
    const res = await api.notifications({ pageSize: 30, ...params });
    notifications.value = res.notifications;
    unread.value = res.unread;
    return res;
  }

  async function markRead(id: number): Promise<void> {
    const target = notifications.value.find((n) => n.id === id);
    if (target && !target.read) {
      target.read = true;
      unread.value = Math.max(0, unread.value - 1);
      await api.readNotification(id).catch(() => undefined);
    }
  }

  async function markAllRead(): Promise<void> {
    notifications.value.forEach((n) => (n.read = true));
    unread.value = 0;
    await api.readAllNotifications().catch(() => undefined);
  }

  async function removeNotification(id: number): Promise<void> {
    const target = notifications.value.find((n) => n.id === id);
    if (target && !target.read) unread.value = Math.max(0, unread.value - 1);
    notifications.value = notifications.value.filter((n) => n.id !== id);
    await api.deleteNotification(id).catch(() => undefined);
  }

  async function loadOverview(): Promise<Overview | null> {
    try {
      overview.value = await api.overview();
      unread.value = overview.value.counts.unread;
    } catch {
      // ignore
    }
    return overview.value;
  }

  async function loadSources(): Promise<void> {
    try {
      const res = await api.sources();
      sources.value = res.sources;
      firecrawlAvailable.value = res.firecrawlAvailable;
    } catch {
      // ignore
    }
  }

  function handleNotification(n: NotificationItem): void {
    const exists = notifications.value.some((item) => item.id === n.id);
    if (!exists) notifications.value = [n, ...notifications.value].slice(0, 100);
    if (!n.read) unread.value += 1;
    ElNotification({
      title: n.title,
      message: n.body.length > 120 ? `${n.body.slice(0, 120)}…` : n.body,
      type: n.level === 'danger' ? 'error' : n.level === 'warning' ? 'warning' : n.level === 'success' ? 'success' : 'info',
      duration: 8000,
      position: 'bottom-right',
      onClick: () => {
        drawerOpen.value = true;
      },
    });
    if (desktopNotify.value && desktopSupported.value && Notification.permission === 'granted') {
      try {
        new Notification(n.title, { body: n.body.slice(0, 180), icon: '/favicon.ico', tag: `hotpulse-${n.id}` });
      } catch {
        // 桌面通知失败不影响站内通知
      }
    }
  }

  function connectSSE(): void {
    if (eventSource) return;
    eventSource = new EventSource('/api/events');
    eventSource.onopen = () => {
      sseConnected.value = true;
    };
    eventSource.onerror = () => {
      sseConnected.value = false;
    };
    eventSource.addEventListener('notification', (event) => {
      try {
        handleNotification(JSON.parse((event as MessageEvent).data));
      } catch {
        // ignore malformed payload
      }
    });
    eventSource.addEventListener('run', (event) => {
      lastRunEventAt = Date.now();
      try {
        window.dispatchEvent(new CustomEvent('hotpulse:run', { detail: JSON.parse((event as MessageEvent).data) }));
      } catch {
        // ignore
      }
    });
  }

  function disconnectSSE(): void {
    eventSource?.close();
    eventSource = null;
    sseConnected.value = false;
  }

  async function setDesktopNotify(enabled: boolean): Promise<boolean> {
    if (!enabled) {
      desktopNotify.value = false;
      localStorage.setItem('hotpulse.desktopNotify', '0');
      return false;
    }
    if (!desktopSupported.value) throw new Error('当前浏览器不支持桌面通知');
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') throw new Error('未获得浏览器通知权限');
    desktopNotify.value = true;
    localStorage.setItem('hotpulse.desktopNotify', '1');
    return true;
  }

  return {
    unread,
    notifications,
    drawerOpen,
    sseConnected,
    overview,
    sources,
    firecrawlAvailable,
    desktopNotify,
    desktopSupported,
    lastRunEventAt: computed(() => lastRunEventAt),
    refreshUnread,
    loadNotifications,
    markRead,
    markAllRead,
    removeNotification,
    loadOverview,
    loadSources,
    connectSSE,
    disconnectSSE,
    setDesktopNotify,
  };
});

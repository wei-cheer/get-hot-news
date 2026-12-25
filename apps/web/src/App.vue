<script setup lang="ts">
import { computed, onMounted, onUnmounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  Aim,
  Bell,
  Check,
  Compass,
  Delete,
  Odometer,
  Search,
  Setting,
  Timer,
} from '@element-plus/icons-vue';
import { useAppStore } from './stores/app';
import type { NotificationItem } from './types';
import { timeAgo, truncate } from './utils';

const route = useRoute();
const router = useRouter();
const store = useAppStore();

const navs = [
  { to: '/', label: '雷达总览', icon: Odometer, mobile: true },
  { to: '/monitors', label: '关键词监控', icon: Aim, mobile: true },
  { to: '/schedules', label: '定时任务', icon: Timer, mobile: true },
  { to: '/discover', label: '热点发现', icon: Compass, mobile: true },
  { to: '/notifications', label: '通知中心', icon: Bell, mobile: false, badge: true },
  { to: '/settings', label: '系统设置', icon: Setting, mobile: true },
];
const mobileNavs = navs.filter((n) => n.mobile);

const pageTitle = computed(() => (route.meta.title as string) || 'HotPulse');
const aiStatus = computed(() => store.overview?.ai ?? null);

function openNotification(n: NotificationItem) {
  store.markRead(n.id);
  const url = n.meta?.url;
  if (typeof url === 'string' && url) window.open(url, '_blank', 'noopener');
}

function goAllNotifications() {
  store.drawerOpen = false;
  router.push('/notifications');
}

onMounted(() => {
  store.connectSSE();
  void store.refreshUnread();
  void store.loadSources();
  void store.loadOverview();
});
onUnmounted(() => store.disconnectSSE());
</script>

<template>
  <div class="app-shell">
    <aside class="sidebar">
      <router-link to="/" class="brand" aria-label="HotPulse 首页">
        <span class="brand-mark">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle cx="12" cy="12" r="8.5" stroke="#22c55e" stroke-width="1.6" opacity="0.85" />
            <circle cx="12" cy="12" r="4.2" stroke="#22c55e" stroke-width="1.4" opacity="0.6" />
            <circle cx="12" cy="12" r="1.5" fill="#22c55e" />
            <path d="M12 12 L18 6.5" stroke="#22c55e" stroke-width="1.8" stroke-linecap="round" />
          </svg>
        </span>
        <span>
          <span class="brand-name">HotPulse</span>
          <span class="brand-sub">热点雷达</span>
        </span>
      </router-link>

      <nav class="nav-list" aria-label="主导航">
        <router-link v-for="item in navs" :key="item.to" :to="item.to" class="nav-item">
          <span class="nav-icon"><el-icon :size="19"><component :is="item.icon" /></el-icon></span>
          <span>{{ item.label }}</span>
          <el-badge v-if="item.badge && store.unread" :value="store.unread" :max="99" class="nav-badge" />
        </router-link>
      </nav>

      <div class="sidebar-footer">
        <div class="sidebar-status">
          <span class="glow-dot" :class="aiStatus && !aiStatus.configured ? 'is-amber' : ''"></span>
          <span>AI 鉴别：{{ aiStatus ? (aiStatus.mock ? '模拟模式' : aiStatus.configured ? aiStatus.model : '未配置') : '—' }}</span>
        </div>
        <div class="sidebar-status">
          <span class="glow-dot" :class="store.sseConnected ? '' : 'is-red'"></span>
          <span>{{ store.sseConnected ? '实时通道已连接' : '实时通道未连接' }}</span>
        </div>
        <div class="text-mute mono" style="font-size: 11px">MCP 采集 · v1.0.0</div>
      </div>
    </aside>

    <div class="app-main">
      <header class="topbar">
        <span class="topbar-title">{{ pageTitle }}</span>
        <span class="topbar-crumb">/ HOTPULSE</span>
        <span class="topbar-spacer"></span>
        <span class="live-pill" :class="{ 'is-live': store.sseConnected }" :title="store.sseConnected ? 'SSE 实时通道已连接' : 'SSE 实时通道未连接'">
          <span class="glow-dot" :class="store.sseConnected ? '' : 'is-off'"></span>
          <span class="live-text">{{ store.sseConnected ? '实时监听中' : '连接中断' }}</span>
        </span>
        <el-button class="topbar-search" type="primary" round @click="router.push('/discover')">
          <el-icon><Search /></el-icon>
          <span class="search-label">立即搜索</span>
        </el-button>
        <el-badge :value="store.unread" :hidden="!store.unread" :max="99">
          <button class="icon-btn" type="button" aria-label="打开通知中心" @click="store.drawerOpen = true">
            <el-icon :size="18"><Bell /></el-icon>
          </button>
        </el-badge>
      </header>

      <main class="app-content">
        <router-view />
      </main>
    </div>

    <nav class="bottom-nav" aria-label="移动端导航">
      <router-link v-for="item in mobileNavs" :key="item.to" :to="item.to">
        <span class="nav-icon"><el-icon :size="20"><component :is="item.icon" /></el-icon></span>
        <span>{{ item.label.replace('关键词', '') }}</span>
      </router-link>
    </nav>

    <el-drawer v-model="store.drawerOpen" title="通知中心" size="min(430px, 94vw)" append-to-body>
      <div class="drawer-tools">
        <el-button size="small" :disabled="!store.unread" @click="store.markAllRead()">
          <el-icon><Check /></el-icon> 全部已读
        </el-button>
        <el-button size="small" text @click="goAllNotifications">查看全部</el-button>
      </div>
      <div v-if="!store.notifications.length" class="empty-state" style="padding: 28px 0">
        <div class="empty-icon"><el-icon><Bell /></el-icon></div>
        <h4>暂无通知</h4>
        <p>当关键词命中可信热点时，会在这里第一时间提醒你。</p>
      </div>
      <div v-else class="drawer-list">
        <article
          v-for="n in store.notifications"
          :key="n.id"
          class="drawer-item"
          :class="{ unread: !n.read }"
          @click="openNotification(n)"
        >
          <div class="drawer-item-top">
            <span class="glow-dot" :class="n.level === 'success' ? '' : n.level === 'warning' || n.level === 'danger' ? 'is-amber' : 'is-off'"></span>
            <strong>{{ n.title }}</strong>
            <span class="text-mute mono drawer-time">{{ timeAgo(n.createdAt) }}</span>
          </div>
          <p class="drawer-body">{{ truncate(n.body.replace(/\n/g, ' · '), 130) }}</p>
          <div class="drawer-actions" @click.stop>
            <el-button v-if="!n.read" size="small" text @click="store.markRead(n.id)">标为已读</el-button>
            <el-button size="small" text type="danger" @click="store.removeNotification(n.id)">
              <el-icon><Delete /></el-icon>
            </el-button>
          </div>
        </article>
      </div>
    </el-drawer>
  </div>
</template>

<style scoped>
.search-label {
  margin-left: 6px;
}
.drawer-tools {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
}
.drawer-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.drawer-item {
  padding: 12px 14px;
  border-radius: 12px;
  border: 1px solid var(--border);
  background: rgba(17, 26, 44, 0.72);
  transition: border-color 180ms ease, background 180ms ease;
  cursor: pointer;
}
.drawer-item:hover {
  border-color: var(--border-strong);
  background: var(--bg-elevated);
}
.drawer-item.unread {
  border-color: rgba(34, 197, 94, 0.36);
  background: linear-gradient(160deg, rgba(34, 197, 94, 0.1), rgba(17, 26, 44, 0.72));
}
.drawer-item-top {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13.5px;
}
.drawer-item-top strong {
  flex: 1;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.drawer-time {
  font-size: 11px;
  flex: none;
}
.drawer-body {
  margin: 6px 0 4px 16px;
  font-size: 12.5px;
  color: var(--text-dim);
  line-height: 1.5;
  word-break: break-word;
}
.drawer-actions {
  display: flex;
  justify-content: flex-end;
  gap: 4px;
}
@media (max-width: 560px) {
  .topbar-search .search-label {
    display: none;
  }
  .topbar-search {
    padding: 8px 10px;
  }
  .topbar-crumb {
    display: none;
  }
  .live-pill {
    padding: 0 9px;
  }
  .live-pill .live-text {
    display: none;
  }
}
</style>

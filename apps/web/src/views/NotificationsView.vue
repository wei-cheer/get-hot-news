<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue';
import { Bell, Check, Delete, Link, Refresh } from '@element-plus/icons-vue';
import { ElMessage } from 'element-plus';
import { api } from '../api';
import EmptyState from '../components/EmptyState.vue';
import { useAppStore } from '../stores/app';
import type { NotificationItem } from '../types';
import { channelLabel, formatDateTime, timeAgo } from '../utils';

const store = useAppStore();
const items = ref<NotificationItem[]>([]);
const total = ref(0);
const unread = ref(0);
const page = ref(1);
const pageSize = 15;
const filter = ref<'all' | 'unread'>('all');
const loading = ref(false);
const desktopBusy = ref(false);

async function load() {
  loading.value = true;
  try {
    const res = await api.notifications({
      page: page.value,
      pageSize,
      unread: filter.value === 'unread' ? 1 : undefined,
    });
    items.value = res.notifications;
    total.value = res.total;
    unread.value = res.unread;
    store.unread = res.unread;
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : '加载通知失败');
  } finally {
    loading.value = false;
  }
}

function changeFilter(value: string | number | boolean | undefined) {
  filter.value = value === 'unread' ? 'unread' : 'all';
  page.value = 1;
  void load();
}

async function markRead(item: NotificationItem) {
  if (item.read) return;
  item.read = true;
  unread.value = Math.max(0, unread.value - 1);
  store.unread = unread.value;
  await api.readNotification(item.id).catch(() => undefined);
}

function openItem(item: NotificationItem) {
  void markRead(item);
  const url = item.meta?.url;
  if (typeof url === 'string' && url) window.open(url, '_blank', 'noopener');
}

async function markAll() {
  try {
    await api.readAllNotifications();
    ElMessage.success('已全部标为已读');
    await load();
    await store.refreshUnread();
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : '操作失败');
  }
}

async function remove(item: NotificationItem) {
  try {
    await api.deleteNotification(item.id);
    await load();
    await store.refreshUnread();
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : '删除失败');
  }
}

async function toggleDesktop(value: string | number | boolean) {
  desktopBusy.value = true;
  try {
    await store.setDesktopNotify(Boolean(value));
    ElMessage.success(value ? '已开启浏览器桌面通知' : '已关闭浏览器桌面通知');
  } catch (err) {
    ElMessage.warning(err instanceof Error ? err.message : '无法开启桌面通知');
  } finally {
    desktopBusy.value = false;
  }
}

let latestSeenId = 0;
function onRunEvent() {
  if (page.value === 1) void load();
}

watch(
  () => store.notifications[0]?.id,
  (id) => {
    if (id && id !== latestSeenId) {
      latestSeenId = id;
      if (page.value === 1) void load();
    }
  },
);

onMounted(() => {
  void load();
  window.addEventListener('hotpulse:run', onRunEvent);
});
onUnmounted(() => window.removeEventListener('hotpulse:run', onRunEvent));
</script>

<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h1 class="page-title">通知中心</h1>
        <p class="page-sub">关键词命中可信热点时，站内、Webhook 与邮件会同时触达；这里是所有提醒的存档。</p>
      </div>
      <div class="page-actions">
        <div class="desktop-toggle">
          <span class="text-dim" style="font-size: 12.5px">浏览器桌面通知</span>
          <el-switch
            :model-value="store.desktopNotify"
            :loading="desktopBusy"
            :disabled="!store.desktopSupported"
            @change="toggleDesktop"
          />
        </div>
        <el-button :icon="Refresh" :loading="loading" @click="load">刷新</el-button>
        <el-button type="primary" :icon="Check" :disabled="!unread" @click="markAll">全部已读</el-button>
      </div>
    </div>

    <section class="panel">
      <div class="notify-toolbar">
        <el-radio-group :model-value="filter" @change="changeFilter">
          <el-radio-button value="all">全部</el-radio-button>
          <el-radio-button value="unread">未读{{ unread ? `（${unread}）` : '' }}</el-radio-button>
        </el-radio-group>
        <span class="text-dim" style="font-size: 12.5px; margin-left: auto">共 {{ total }} 条提醒</span>
      </div>

      <div v-if="loading && !items.length" class="notify-list">
        <el-skeleton v-for="i in 4" :key="i" :rows="2" animated style="padding: 14px; border: 1px solid var(--border); border-radius: 12px" />
      </div>

      <EmptyState
        v-else-if="!items.length"
        :title="filter === 'unread' ? '没有未读通知' : '还没有收到通知'"
        desc="当监控或定时任务发现可信热点时，会自动在这里生成提醒；也可以在系统设置中测试 Webhook 与邮件通道。"
        :icon="Bell"
      />

      <div v-else class="notify-list">
        <article
          v-for="n in items"
          :key="n.id"
          class="notify-card"
          :class="[n.level, { unread: !n.read }]"
        >
          <div class="notify-main" @click="openItem(n)">
            <div class="notify-head">
              <span class="glow-dot" :class="n.level === 'success' ? '' : n.level === 'warning' || n.level === 'danger' ? 'is-amber' : 'is-off'"></span>
              <h3>{{ n.title }}</h3>
              <span v-if="!n.read" class="chip chip-accent">未读</span>
              <span class="notify-time mono" :title="formatDateTime(n.createdAt)">{{ timeAgo(n.createdAt) }}</span>
            </div>
            <p class="notify-body">{{ n.body }}</p>
            <div class="notify-meta">
              <span v-for="c in n.channels" :key="c" class="chip">{{ channelLabel(c) }}</span>
              <template v-if="Array.isArray(n.meta?.delivery)">
                <span
                  v-for="(d, i) in n.meta.delivery"
                  :key="i"
                  class="chip"
                  :class="d.ok ? 'chip-accent' : 'chip-red'"
                  :title="d.error || ''"
                >
                  {{ d.ok ? `${d.channel} 已送达` : `${d.channel} 失败` }}
                </span>
              </template>
              <span v-if="n.meta?.keyword" class="chip chip-cyan">{{ n.meta.keyword }}</span>
            </div>
          </div>
          <div class="notify-actions">
            <el-button v-if="n.meta?.url" size="small" text @click="openItem(n)">
              <el-icon><Link /></el-icon> 原文
            </el-button>
            <el-button v-if="!n.read" size="small" text @click="markRead(n)">标为已读</el-button>
            <el-button size="small" text type="danger" aria-label="删除通知" @click="remove(n)">
              <el-icon><Delete /></el-icon>
            </el-button>
          </div>
        </article>
      </div>

      <div v-if="total > pageSize" class="pager">
        <el-pagination
          :current-page="page"
          :page-size="pageSize"
          :total="total"
          layout="prev, pager, next"
          background
          @current-change="(p: number) => { page = p; load(); }"
        />
      </div>
    </section>
  </div>
</template>

<style scoped>
.desktop-toggle {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 6px;
}
.notify-toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}
.notify-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.notify-card {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 14px 16px;
  border-radius: 12px;
  border: 1px solid var(--border);
  background: rgba(11, 18, 32, 0.7);
  position: relative;
  overflow: hidden;
  transition: border-color 180ms ease, background 180ms ease;
}
.notify-card::before {
  content: '';
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 3px;
  background: var(--cyan);
  opacity: 0.65;
}
.notify-card.success::before {
  background: var(--accent);
}
.notify-card.warning::before,
.notify-card.danger::before {
  background: var(--amber);
}
.notify-card.unread {
  border-color: rgba(34, 197, 94, 0.32);
  background: linear-gradient(160deg, rgba(34, 197, 94, 0.08), rgba(11, 18, 32, 0.72));
}
.notify-card:hover {
  border-color: var(--border-strong);
}
.notify-main {
  flex: 1;
  min-width: 0;
  cursor: pointer;
}
.notify-head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.notify-head h3 {
  margin: 0;
  font-size: 14.5px;
  font-weight: 600;
  line-height: 1.45;
  word-break: break-word;
}
.notify-time {
  margin-left: auto;
  font-size: 11.5px;
  color: var(--text-mute);
  white-space: nowrap;
}
.notify-body {
  margin: 6px 0 8px 16px;
  font-size: 13px;
  line-height: 1.65;
  color: var(--text-dim);
  white-space: pre-line;
  word-break: break-word;
}
.notify-meta {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  margin-left: 16px;
}
.notify-actions {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
  flex: none;
}
.pager {
  display: flex;
  justify-content: center;
  margin-top: 18px;
}
@media (max-width: 640px) {
  .notify-card {
    flex-direction: column;
  }
  .notify-actions {
    flex-direction: row;
    align-items: center;
    margin-left: 16px;
  }
  .notify-time {
    margin-left: 0;
  }
}
</style>

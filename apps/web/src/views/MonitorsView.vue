<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { Aim, CirclePlus, Delete, Edit, Refresh, Timer } from '@element-plus/icons-vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { api } from '../api';
import CollectResultDialog from '../components/CollectResultDialog.vue';
import EmptyState from '../components/EmptyState.vue';
import MonitorFormDialog from '../components/MonitorFormDialog.vue';
import { useAppStore } from '../stores/app';
import type { CollectSummary, Monitor } from '../types';
import { channelLabel, timeAgo } from '../utils';

const store = useAppStore();
const monitors = ref<Monitor[]>([]);
const loading = ref(true);
const formOpen = ref(false);
const editing = ref<Monitor | null>(null);
const checkingId = ref<number | null>(null);
const resultOpen = ref(false);
const lastSummary = ref<CollectSummary | null>(null);
const resultTitle = ref('检测结果');

const sourceNameMap = computed(() => {
  const map: Record<string, string> = {};
  for (const s of store.sources) map[s.id] = s.name;
  return map;
});

const totals = computed(() => ({
  total: monitors.value.length,
  enabled: monitors.value.filter((m) => m.enabled).length,
  items: monitors.value.reduce((sum, m) => sum + (m.stats?.items ?? 0), 0),
  credible: monitors.value.reduce((sum, m) => sum + (m.stats?.credible ?? 0), 0),
}));

async function load() {
  try {
    const res = await api.monitors();
    monitors.value = res.monitors;
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : '加载监控失败');
  } finally {
    loading.value = false;
  }
}

function openCreate() {
  editing.value = null;
  formOpen.value = true;
}

function openEdit(monitor: Monitor) {
  editing.value = monitor;
  formOpen.value = true;
}

async function toggleEnabled(monitor: Monitor, value: boolean) {
  try {
    await api.updateMonitor(monitor.id, { enabled: value });
    monitor.enabled = value;
    ElMessage.success(value ? '监控已启用' : '监控已暂停');
    await load();
  } catch (err) {
    monitor.enabled = !value;
    ElMessage.error(err instanceof Error ? err.message : '操作失败');
  }
}

async function checkNow(monitor: Monitor) {
  checkingId.value = monitor.id;
  try {
    const res = await api.checkMonitor(monitor.id);
    lastSummary.value = res.summary;
    resultTitle.value = `「${monitor.name}」检测结果`;
    resultOpen.value = true;
    await load();
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : '检测失败');
  } finally {
    checkingId.value = null;
  }
}

async function removeMonitor(monitor: Monitor) {
  try {
    await ElMessageBox.confirm(
      `删除后，该监控的历史热点与通知也会一并移除，且无法恢复。`,
      `删除监控「${monitor.name}」？`,
      { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消', confirmButtonClass: 'el-button--danger' },
    );
  } catch {
    return;
  }
  try {
    await api.deleteMonitor(monitor.id);
    ElMessage.success('已删除');
    await load();
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : '删除失败');
  }
}

function sourceLabel(id: string): string {
  return sourceNameMap.value[id] || id;
}

watch(
  () => formOpen.value,
  (open) => {
    if (!open) editing.value = null;
  },
);

onMounted(() => {
  void load();
  void store.loadSources();
});
</script>

<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h1 class="page-title">关键词监控</h1>
        <p class="page-sub">输入你关心的关键词，监控会按间隔自动采集全网动态，只有通过大模型真伪鉴别的内容才会通知你。</p>
      </div>
      <div class="page-actions">
        <el-button :icon="Refresh" @click="load">刷新</el-button>
        <el-button type="primary" :icon="CirclePlus" @click="openCreate">新建监控</el-button>
      </div>
    </div>

    <div class="summary-strip panel no-pad">
      <div class="summary-cell">
        <span class="summary-label">监控总数</span>
        <span class="summary-value mono">{{ totals.total }}</span>
      </div>
      <div class="summary-cell">
        <span class="summary-label">运行中</span>
        <span class="summary-value mono text-accent">{{ totals.enabled }}</span>
      </div>
      <div class="summary-cell">
        <span class="summary-label">累计命中</span>
        <span class="summary-value mono">{{ totals.items }}</span>
      </div>
      <div class="summary-cell">
        <span class="summary-label">可信热点</span>
        <span class="summary-value mono text-accent">{{ totals.credible }}</span>
      </div>
      <div class="summary-hint">
        <el-icon><Timer /></el-icon>
        监控到期后由调度器自动执行；也可以随时点击「立即检测」手动触发一次。
      </div>
    </div>

    <div v-if="loading" class="grid-auto">
      <el-skeleton v-for="i in 3" :key="i" :rows="4" animated style="padding: 18px; border: 1px solid var(--border); border-radius: var(--radius)" />
    </div>

    <section v-else-if="!monitors.length" class="panel">
      <EmptyState
        title="还没有关键词监控"
        desc="例如：「原神」「黑神话悟空」「某发布会」，创建后系统会持续盯紧热搜、游戏资讯与全网新闻。"
        :icon="Aim"
      >
        <el-button type="primary" :icon="CirclePlus" @click="openCreate">创建第一个监控</el-button>
      </EmptyState>
    </section>

    <div v-else class="grid-auto">
      <article v-for="m in monitors" :key="m.id" class="monitor-card" :class="{ paused: !m.enabled }">
        <header class="card-head">
          <div class="card-title">
            <span class="glow-dot" :class="m.enabled ? '' : 'is-off'"></span>
            <h3>{{ m.name }}</h3>
          </div>
          <el-switch :model-value="m.enabled" @change="(val: string | number | boolean) => toggleEnabled(m, Boolean(val))" aria-label="启用或暂停监控" />
        </header>

        <div class="keyword-row">
          <span v-for="k in m.keywords" :key="k" class="chip chip-accent">{{ k }}</span>
        </div>

        <div class="meta-grid">
          <div class="meta-cell">
            <span class="meta-label">检测间隔</span>
            <span class="meta-value mono">{{ m.intervalMinutes >= 60 ? `${m.intervalMinutes / 60} 小时` : `${m.intervalMinutes} 分钟` }}</span>
          </div>
          <div class="meta-cell">
            <span class="meta-label">可信度阈值</span>
            <span class="meta-value mono">{{ m.minAuthenticity }}</span>
          </div>
          <div class="meta-cell">
            <span class="meta-label">上次检测</span>
            <span class="meta-value">{{ timeAgo(m.lastCheckedAt) }}</span>
          </div>
          <div class="meta-cell">
            <span class="meta-label">下次检测</span>
            <span class="meta-value">{{ m.enabled ? timeAgo(m.nextCheckAt) : '已暂停' }}</span>
          </div>
        </div>

        <div class="source-row">
          <span class="meta-label">采集来源</span>
          <div class="chips">
            <span v-if="m.useWebSearch" class="chip chip-cyan">全网搜索</span>
            <span v-for="s in m.sources.slice(0, 4)" :key="s" class="chip">{{ sourceLabel(s) }}</span>
            <span v-if="m.sources.length > 4" class="chip">+{{ m.sources.length - 4 }}</span>
            <span v-if="!m.useWebSearch && !m.sources.length" class="text-mute">未配置</span>
          </div>
        </div>

        <div class="source-row">
          <span class="meta-label">通知渠道</span>
          <div class="chips">
            <span v-for="c in m.notifyChannels" :key="c" class="chip">{{ channelLabel(c) }}</span>
          </div>
        </div>

        <footer class="card-foot">
          <div class="card-stats">
            <span class="mono">命中 {{ m.stats?.items ?? 0 }}</span>
            <span class="mono text-accent">可信 {{ m.stats?.credible ?? 0 }}</span>
          </div>
          <div class="card-actions">
            <el-button
              size="small"
              type="primary"
              plain
              :loading="checkingId === m.id"
              @click="checkNow(m)"
            >
              立即检测
            </el-button>
            <el-button size="small" :icon="Edit" circle aria-label="编辑监控" @click="openEdit(m)" />
            <el-button size="small" :icon="Delete" circle type="danger" plain aria-label="删除监控" @click="removeMonitor(m)" />
          </div>
        </footer>
      </article>
    </div>

    <MonitorFormDialog v-model="formOpen" :monitor="editing" :sources="store.sources" @saved="load" />
    <CollectResultDialog v-model="resultOpen" :summary="lastSummary" :title="resultTitle" />
  </div>
</template>

<style scoped>
.summary-strip {
  display: flex;
  align-items: center;
  gap: 0;
  flex-wrap: wrap;
  padding: 0;
}
.summary-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 14px 22px;
  border-right: 1px solid var(--border);
  min-width: 120px;
}
.summary-label {
  font-size: 12px;
  color: var(--text-mute);
}
.summary-value {
  font-size: 22px;
  font-weight: 700;
  line-height: 1.1;
}
.summary-hint {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 12px 20px;
  margin-left: auto;
  font-size: 12.5px;
  color: var(--text-dim);
}
.monitor-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 18px;
  border-radius: var(--radius);
  border: 1px solid var(--border);
  background: linear-gradient(160deg, rgba(24, 36, 62, 0.86), rgba(13, 20, 36, 0.92));
  box-shadow: var(--shadow-card);
  transition: border-color 200ms ease, transform 200ms ease;
}
.monitor-card:hover {
  border-color: var(--border-strong);
  transform: translateY(-2px);
}
.monitor-card.paused {
  opacity: 0.78;
}
.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.card-title {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}
.card-title h3 {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.keyword-row {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.meta-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.meta-cell {
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 8px 10px;
  border-radius: 9px;
  border: 1px solid var(--border);
  background: rgba(9, 15, 28, 0.5);
}
.meta-label {
  font-size: 11px;
  color: var(--text-mute);
  white-space: nowrap;
}
.meta-value {
  font-size: 13px;
  color: var(--text);
}
.source-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-size: 12px;
}
.source-row .meta-label {
  padding-top: 4px;
  flex: none;
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
.card-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: auto;
  padding-top: 10px;
  border-top: 1px solid rgba(36, 50, 77, 0.8);
  flex-wrap: wrap;
}
.card-stats {
  display: flex;
  gap: 12px;
  font-size: 12px;
  color: var(--text-dim);
}
.card-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}
@media (max-width: 640px) {
  .summary-cell {
    flex: 1;
    min-width: 44%;
    border-bottom: 1px solid var(--border);
  }
  .summary-hint {
    margin-left: 0;
    padding: 10px 14px;
  }
}
</style>

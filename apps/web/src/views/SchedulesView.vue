<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { CirclePlus, Delete, Edit, Refresh, Timer } from '@element-plus/icons-vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { api } from '../api';
import CollectResultDialog from '../components/CollectResultDialog.vue';
import EmptyState from '../components/EmptyState.vue';
import ScheduleFormDialog from '../components/ScheduleFormDialog.vue';
import { useAppStore } from '../stores/app';
import type { CollectSummary, Schedule } from '../types';
import { channelLabel, describeCron, formatDateTime, timeAgo } from '../utils';

const store = useAppStore();
const schedules = ref<Schedule[]>([]);
const loading = ref(true);
const formOpen = ref(false);
const editing = ref<Schedule | null>(null);
const runningId = ref<number | null>(null);
const resultOpen = ref(false);
const lastSummary = ref<CollectSummary | null>(null);
const resultTitle = ref('任务结果');

const sourceNameMap = computed(() => {
  const map: Record<string, string> = {};
  for (const s of store.sources) map[s.id] = s.name;
  return map;
});

const totals = computed(() => ({
  total: schedules.value.length,
  enabled: schedules.value.filter((s) => s.enabled).length,
  items: schedules.value.reduce((sum, s) => sum + (s.stats?.items ?? 0), 0),
  credible: schedules.value.reduce((sum, s) => sum + (s.stats?.credible ?? 0), 0),
}));

async function load() {
  try {
    const res = await api.schedules();
    schedules.value = res.schedules;
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : '加载定时任务失败');
  } finally {
    loading.value = false;
  }
}

function openCreate() {
  editing.value = null;
  formOpen.value = true;
}

function openEdit(schedule: Schedule) {
  editing.value = schedule;
  formOpen.value = true;
}

async function toggleEnabled(schedule: Schedule, value: boolean) {
  try {
    await api.updateSchedule(schedule.id, { enabled: value });
    ElMessage.success(value ? '任务已启用' : '任务已停用');
    await load();
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : '操作失败');
    await load();
  }
}

async function runNow(schedule: Schedule) {
  runningId.value = schedule.id;
  try {
    const res = await api.runSchedule(schedule.id);
    lastSummary.value = res.summary;
    resultTitle.value = `定时任务「${schedule.name}」执行结果`;
    resultOpen.value = true;
    await load();
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : '执行失败');
  } finally {
    runningId.value = null;
  }
}

async function removeSchedule(schedule: Schedule) {
  try {
    await ElMessageBox.confirm(
      '删除后，该任务收集的历史热点与通知也会一并移除，且无法恢复。',
      `删除定时任务「${schedule.name}」？`,
      { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消', confirmButtonClass: 'el-button--danger' },
    );
  } catch {
    return;
  }
  try {
    await api.deleteSchedule(schedule.id);
    ElMessage.success('已删除');
    await load();
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : '删除失败');
  }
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
        <h1 class="page-title">定时任务</h1>
        <p class="page-sub">按 cron 计划定时收集关键词相关内容，经大模型鉴别真伪后生成汇总提醒，适合做每日早报或整点巡检。</p>
      </div>
      <div class="page-actions">
        <el-button :icon="Refresh" @click="load">刷新</el-button>
        <el-button type="primary" :icon="CirclePlus" @click="openCreate">新建定时任务</el-button>
      </div>
    </div>

    <div class="summary-strip panel no-pad">
      <div class="summary-cell">
        <span class="summary-label">任务总数</span>
        <span class="summary-value mono">{{ totals.total }}</span>
      </div>
      <div class="summary-cell">
        <span class="summary-label">已启用</span>
        <span class="summary-value mono text-accent">{{ totals.enabled }}</span>
      </div>
      <div class="summary-cell">
        <span class="summary-label">累计收集</span>
        <span class="summary-value mono">{{ totals.items }}</span>
      </div>
      <div class="summary-cell">
        <span class="summary-label">可信热点</span>
        <span class="summary-value mono text-accent">{{ totals.credible }}</span>
      </div>
      <div class="summary-hint">
        <el-icon><Timer /></el-icon>
        任务执行完成后会推送每条可信热点，并额外发送一条汇总提醒。
      </div>
    </div>

    <div v-if="loading" class="grid-auto">
      <el-skeleton v-for="i in 2" :key="i" :rows="4" animated style="padding: 18px; border: 1px solid var(--border); border-radius: var(--radius)" />
    </div>

    <section v-else-if="!schedules.length" class="panel">
      <EmptyState
        title="还没有定时任务"
        desc="例如创建一个每天 09:00 执行的「游戏资讯早报」，定时收集关键词相关内容并鉴别真伪。"
        :icon="Timer"
      >
        <el-button type="primary" :icon="CirclePlus" @click="openCreate">创建定时任务</el-button>
      </EmptyState>
    </section>

    <div v-else class="grid-auto schedule-grid">
      <article v-for="s in schedules" :key="s.id" class="schedule-card" :class="{ paused: !s.enabled }">
        <header class="card-head">
          <div class="card-title">
            <span class="glow-dot" :class="s.enabled ? '' : 'is-off'"></span>
            <h3>{{ s.name }}</h3>
          </div>
          <el-switch :model-value="s.enabled" aria-label="启用或停用任务" @change="(val: string | number | boolean) => toggleEnabled(s, Boolean(val))" />
        </header>

        <div class="cron-block">
          <div class="cron-line">
            <span class="cron-human">{{ describeCron(s.cron) }}</span>
            <span class="chip mono">{{ s.cron }}</span>
          </div>
          <div class="cron-next">
            <span class="meta-label">下次执行</span>
            <span class="meta-value mono">{{ s.enabled ? formatDateTime(s.nextRunAt) : '已停用' }}</span>
            <span v-if="s.enabled && s.nextRunAt" class="text-mute">（{{ timeAgo(s.nextRunAt) }}）</span>
          </div>
          <div class="cron-next">
            <span class="meta-label">上次执行</span>
            <span class="meta-value">{{ timeAgo(s.lastRunAt) }}</span>
          </div>
        </div>

        <div class="keyword-row">
          <span v-for="k in s.keywords" :key="k" class="chip chip-accent">{{ k }}</span>
        </div>

        <div class="meta-grid">
          <div class="meta-cell">
            <span class="meta-label">可信度阈值</span>
            <span class="meta-value mono">{{ s.minAuthenticity }}</span>
          </div>
          <div class="meta-cell">
            <span class="meta-label">通知渠道</span>
            <span class="meta-value">{{ s.notifyChannels.map(channelLabel).join(' / ') }}</span>
          </div>
        </div>

        <div class="source-row">
          <span class="meta-label">采集来源</span>
          <div class="chips">
            <span v-if="s.useWebSearch" class="chip chip-cyan">全网搜索</span>
            <span v-for="src in s.sources.slice(0, 4)" :key="src" class="chip">{{ sourceNameMap[src] || src }}</span>
            <span v-if="s.sources.length > 4" class="chip">+{{ s.sources.length - 4 }}</span>
          </div>
        </div>

        <footer class="card-foot">
          <div class="card-stats">
            <span class="mono">收集 {{ s.stats?.items ?? 0 }}</span>
            <span class="mono text-accent">可信 {{ s.stats?.credible ?? 0 }}</span>
          </div>
          <div class="card-actions">
            <el-button size="small" type="primary" plain :loading="runningId === s.id" @click="runNow(s)">立即执行</el-button>
            <el-button size="small" :icon="Edit" circle aria-label="编辑任务" @click="openEdit(s)" />
            <el-button size="small" :icon="Delete" circle type="danger" plain aria-label="删除任务" @click="removeSchedule(s)" />
          </div>
        </footer>
      </article>
    </div>

    <ScheduleFormDialog v-model="formOpen" :schedule="editing" :sources="store.sources" @saved="load" />
    <CollectResultDialog v-model="resultOpen" :summary="lastSummary" :title="resultTitle" />
  </div>
</template>

<style scoped>
.summary-strip {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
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
.schedule-card {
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
.schedule-card:hover {
  border-color: var(--border-strong);
  transform: translateY(-2px);
}
.schedule-card.paused {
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
.cron-block {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 11px 12px;
  border-radius: 11px;
  border: 1px dashed var(--border-strong);
  background: rgba(9, 15, 28, 0.5);
}
.cron-line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.cron-human {
  font-size: 14.5px;
  font-weight: 600;
  color: #4ade80;
}
.cron-next {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  flex-wrap: wrap;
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

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { Aim, Bell, CircleCheck, DataAnalysis, Refresh, TrendCharts } from '@element-plus/icons-vue';
import { ElMessage } from 'element-plus';
import { api } from '../api';
import ItemCard from '../components/ItemCard.vue';
import ItemDetailDrawer from '../components/ItemDetailDrawer.vue';
import RadarHero from '../components/RadarHero.vue';
import StatCard from '../components/StatCard.vue';
import TrendChart from '../components/TrendChart.vue';
import EmptyState from '../components/EmptyState.vue';
import { useAppStore } from '../stores/app';
import type { HotItem, Monitor, Overview } from '../types';
import { formatDateTime, timeAgo } from '../utils';

const store = useAppStore();
const router = useRouter();
const overview = ref<Overview | null>(null);
const monitors = ref<Monitor[]>([]);
const loading = ref(true);
const refreshing = ref(false);
const selected = ref<HotItem | null>(null);
let timer: number | undefined;

const counts = computed(() => overview.value?.counts);
const heroKeywords = computed(() => {
  const fromMonitors = monitors.value.filter((m) => m.enabled).flatMap((m) => m.keywords);
  if (fromMonitors.length) return Array.from(new Set(fromMonitors));
  return overview.value?.topKeywords.map((k) => k.keyword) ?? [];
});

const trend24h = computed(() =>
  (overview.value?.trend24h ?? []).map((d) => ({ label: d.hour, items: d.items, credible: d.credible })),
);
const trend7d = computed(() =>
  (overview.value?.trend7d ?? []).map((d) => ({ label: d.date.slice(5), items: d.items, credible: d.credible })),
);
const sourceDist = computed(() => {
  const list = overview.value?.sourceDist ?? [];
  const max = Math.max(1, ...list.map((s) => s.value));
  return list.map((s) => ({ ...s, pct: Math.round((s.value / max) * 100) }));
});
const runTypeLabel = (type: string) => (type === 'monitor' ? '关键词监控' : type === 'schedule' ? '定时任务' : '手动搜索');

async function load(showSpinner = false) {
  if (showSpinner) refreshing.value = true;
  try {
    const [ov, ms] = await Promise.all([api.overview(), api.monitors()]);
    overview.value = ov;
    monitors.value = ms.monitors;
    store.overview = ov;
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : '加载失败');
  } finally {
    loading.value = false;
    refreshing.value = false;
  }
}

function onRunEvent() {
  void load();
  void store.refreshUnread();
}

onMounted(() => {
  void load(true);
  void store.loadSources();
  timer = window.setInterval(() => void load(), 60_000);
  window.addEventListener('hotpulse:run', onRunEvent);
});
onUnmounted(() => {
  if (timer) window.clearInterval(timer);
  window.removeEventListener('hotpulse:run', onRunEvent);
});
</script>

<template>
  <div class="page dashboard">
    <RadarHero
      :items-today="counts?.itemsToday ?? 0"
      :credible-today="counts?.credibleToday ?? 0"
      :monitors-enabled="counts?.monitorsEnabled ?? 0"
      :schedules-enabled="counts?.schedulesEnabled ?? 0"
      :unread="store.unread"
      :keywords="heroKeywords"
      :scanning="store.sseConnected"
    />

    <div class="dash-toolbar">
      <span class="text-dim" style="font-size: 13px">
        <span class="glow-dot" style="display: inline-block; margin-right: 6px"></span>
        数据每 60 秒自动刷新，新热点到达时实时推送
      </span>
      <el-button :loading="refreshing" size="small" @click="load(true)">
        <el-icon><Refresh /></el-icon><span style="margin-left: 4px">刷新数据</span>
      </el-button>
    </div>

    <div class="kpi-grid">
      <StatCard label="今日采集" :value="counts?.itemsToday ?? 0" :hint="`累计入库 ${counts?.itemsTotal ?? 0} 条`" tone="cyan" :icon="DataAnalysis" :loading="loading" />
      <StatCard label="今日可信热点" :value="counts?.credibleToday ?? 0" :hint="`累计可信 ${counts?.credibleTotal ?? 0} 条`" tone="accent" :icon="CircleCheck" :loading="loading" />
      <StatCard label="活跃关键词监控" :value="counts?.monitorsEnabled ?? 0" :hint="`共 ${counts?.monitorsTotal ?? 0} 个监控`" tone="violet" :icon="Aim" :loading="loading" />
      <StatCard label="活跃定时任务" :value="counts?.schedulesEnabled ?? 0" :hint="`共 ${counts?.schedulesTotal ?? 0} 个任务`" tone="amber" :icon="TrendCharts" :loading="loading" />
      <StatCard label="未读提醒" :value="store.unread" hint="点击右上角铃铛查看" tone="red" :icon="Bell" :loading="loading" />
    </div>

    <div class="grid-2">
      <section class="panel">
        <div class="panel-head">
          <div class="panel-title"><span class="bar"></span>近 24 小时采集趋势</div>
          <span class="panel-sub mono">HOURLY</span>
        </div>
        <TrendChart :data="trend24h" :height="220" />
      </section>
      <section class="panel">
        <div class="panel-head">
          <div class="panel-title"><span class="bar"></span>近 7 天采集趋势</div>
          <span class="panel-sub mono">DAILY</span>
        </div>
        <TrendChart :data="trend7d" :height="220" />
      </section>
    </div>

    <div class="dash-columns">
      <section class="panel">
        <div class="panel-head">
          <div class="panel-title"><span class="bar"></span>最新可信热点</div>
          <el-button text size="small" @click="router.push('/discover')">进入热点库 →</el-button>
        </div>
        <div v-if="loading" class="skeleton-list">
          <el-skeleton :rows="4" animated />
        </div>
        <EmptyState
          v-else-if="!overview?.recentItems.length"
          title="还没有捕获到可信热点"
          desc="创建一个关键词监控，或前往「热点发现」立即搜索，系统会自动完成采集与真伪鉴别。"
          :icon="Aim"
        >
          <el-button type="primary" @click="router.push('/monitors')">新建关键词监控</el-button>
        </EmptyState>
        <div v-else class="recent-list">
          <ItemCard v-for="item in overview.recentItems" :key="item.id" :item="item" @open="selected = $event" />
        </div>
      </section>

      <div class="dash-side">
        <section class="panel">
          <div class="panel-head">
            <div class="panel-title"><span class="bar"></span>信源分布</div>
            <span class="panel-sub">近 7 天</span>
          </div>
          <div v-if="sourceDist.length" class="dist-list">
            <div v-for="s in sourceDist" :key="s.name" class="dist-row">
              <div class="dist-head">
                <span class="dist-name">{{ s.name }}</span>
                <span class="mono text-dim">{{ s.value }}</span>
              </div>
              <div class="dist-track"><span class="dist-fill" :style="{ width: `${s.pct}%` }"></span></div>
            </div>
          </div>
          <EmptyState v-else title="暂无信源数据" desc="完成一次采集后这里会显示各来源的命中占比。" />
        </section>

        <section class="panel">
          <div class="panel-head">
            <div class="panel-title"><span class="bar"></span>热门关键词</div>
          </div>
          <div v-if="overview?.topKeywords.length" class="keyword-cloud">
            <span v-for="k in overview.topKeywords" :key="k.keyword" class="chip chip-accent">
              {{ k.keyword }} <span class="mono text-mute">· {{ k.value }}</span>
            </span>
          </div>
          <EmptyState v-else title="暂无关键词命中" desc="热点命中后会自动统计关键词热度。" />
        </section>

        <section class="panel">
          <div class="panel-head">
            <div class="panel-title"><span class="bar"></span>最近运行</div>
          </div>
          <div v-if="overview?.recentRuns.length" class="run-list">
            <div v-for="run in overview.recentRuns" :key="run.id" class="run-row">
              <span class="glow-dot" :class="run.status === 'done' ? '' : run.status === 'failed' ? 'is-red' : 'is-amber'"></span>
              <div class="run-main">
                <div class="run-title">
                  <span class="chip chip-cyan">{{ runTypeLabel(run.type) }}</span>
                  <span class="run-name">{{ run.refName || '即时搜索' }}</span>
                </div>
                <div class="run-meta mono">
                  采集 {{ run.collected }} · 鉴别 {{ run.judged }} · 命中 {{ run.matched }} · 可信 {{ run.credible }}
                </div>
              </div>
              <span class="text-mute mono run-time">{{ timeAgo(run.finishedAt || run.startedAt) }}</span>
            </div>
          </div>
          <EmptyState v-else title="暂无运行记录" desc="监控、定时任务或手动搜索执行后会记录在这里。" />
        </section>
      </div>
    </div>

    <ItemDetailDrawer :item="selected" @close="selected = null" />
  </div>
</template>

<style scoped>
.dash-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.kpi-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 14px;
}
.dash-columns {
  display: grid;
  grid-template-columns: minmax(0, 1.55fr) minmax(0, 1fr);
  gap: 18px;
  align-items: start;
}
.dash-side {
  display: flex;
  flex-direction: column;
  gap: 18px;
  min-width: 0;
}
.recent-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.dist-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.dist-head {
  display: flex;
  justify-content: space-between;
  font-size: 12.5px;
  margin-bottom: 5px;
}
.dist-name {
  color: var(--text-dim);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 70%;
}
.dist-track {
  height: 6px;
  border-radius: 4px;
  background: rgba(148, 163, 184, 0.12);
  overflow: hidden;
}
.dist-fill {
  display: block;
  height: 100%;
  border-radius: 4px;
  background: linear-gradient(90deg, rgba(34, 197, 94, 0.5), #22c55e);
  transition: width 500ms ease;
}
.keyword-cloud {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.keyword-cloud .chip {
  height: 28px;
  font-size: 12.5px;
}
.run-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.run-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}
.run-row .glow-dot {
  margin-top: 6px;
}
.run-main {
  flex: 1;
  min-width: 0;
}
.run-title {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.run-name {
  font-size: 13.5px;
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 180px;
}
.run-meta {
  font-size: 11.5px;
  color: var(--text-mute);
  margin-top: 3px;
}
.run-time {
  font-size: 11px;
  flex: none;
  margin-top: 3px;
}
.skeleton-list {
  padding: 6px 0;
}
@media (max-width: 1280px) {
  .kpi-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
@media (max-width: 1100px) {
  .dash-columns {
    grid-template-columns: 1fr;
  }
}
@media (max-width: 640px) {
  .kpi-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>

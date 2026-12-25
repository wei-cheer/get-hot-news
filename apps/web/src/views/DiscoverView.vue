<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { Compass, DataAnalysis, Refresh, Search, Star, TrendCharts } from '@element-plus/icons-vue';
import { ElMessage } from 'element-plus';
import { api } from '../api';
import EmptyState from '../components/EmptyState.vue';
import ItemCard from '../components/ItemCard.vue';
import ItemDetailDrawer from '../components/ItemDetailDrawer.vue';
import { useAppStore } from '../stores/app';
import type { CollectSummary, HotItem, LiveHotSource } from '../types';
import { formatHeat, splitKeywords } from '../utils';

const store = useAppStore();
const activeTab = ref<'search' | 'library' | 'live'>('search');

const keywordInput = ref('');
const selectedSources = ref<string[]>([]);
const useWebSearch = ref(true);
const searching = ref(false);
const summary = ref<CollectSummary | null>(null);
const searchItems = ref<HotItem[]>([]);
const searchError = ref('');
const liveTabLoaded = ref(false);
const libraryLoaded = ref(false);
let sourcesInitialized = false;

const library = ref({ items: [] as HotItem[], total: 0, page: 1, pageSize: 9 });
const libraryQuery = ref('');
const libraryVerdict = ref('');
const librarySort = ref('newest');
const libraryLoading = ref(false);

const liveSources = ref<LiveHotSource[]>([]);
const liveLoading = ref(false);
const selected = ref<HotItem | null>(null);

const collectableSources = computed(() =>
  store.sources.filter((s) => s.category === 'hotlist' || s.category === 'news').map((s) => s.id),
);
const sourceNameMap = computed(() => {
  const map: Record<string, string> = {};
  for (const s of store.sources) map[s.id] = s.name;
  return map;
});

function initSources() {
  if (sourcesInitialized) return;
  sourcesInitialized = true;
  if (!selectedSources.value.length) {
    selectedSources.value = collectableSources.value.length
      ? [...collectableSources.value]
      : ['weibo', 'baidu', 'toutiao', 'bilibili', 'juejin', 'gcores', 'gamersky', '3dm', 'ithome'];
  }
}

async function doSearch() {
  const keywords = splitKeywords(keywordInput.value);
  if (!keywords.length) {
    ElMessage.warning('请输入要搜索的关键词，多个关键词用逗号或换行分隔');
    return;
  }
  if (!selectedSources.value.length && !useWebSearch.value) {
    ElMessage.warning('请至少选择一个采集来源或开启全网搜索');
    return;
  }
  searching.value = true;
  searchError.value = '';
  summary.value = null;
  searchItems.value = [];
  try {
    const res = await api.collect({
      keywords,
      sources: selectedSources.value,
      useWebSearch: useWebSearch.value,
      minAuthenticity: 0,
      maxCandidates: 12,
    });
    summary.value = res.summary;
    searchItems.value = res.summary.items;
    if (res.summary.items.length) {
      ElMessage.success(`搜索完成：命中 ${res.summary.matched} 条相关，其中可信 ${res.summary.credible} 条`);
    } else {
      ElMessage.info('搜索完成，但没有发现新的相关内容');
    }
    void loadLibrary();
    void store.refreshUnread();
  } catch (err) {
    searchError.value = err instanceof Error ? err.message : '搜索失败';
    ElMessage.error(searchError.value);
  } finally {
    searching.value = false;
  }
}

async function loadLibrary() {
  libraryLoading.value = true;
  try {
    const res = await api.items({
      page: library.value.page,
      pageSize: library.value.pageSize,
      verdict: libraryVerdict.value || undefined,
      q: libraryQuery.value.trim() || undefined,
      sort: librarySort.value,
    });
    library.value = { ...library.value, items: res.items, total: res.total };
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : '加载热点库失败');
  } finally {
    libraryLoading.value = false;
    libraryLoaded.value = true;
  }
}

function searchLibrary() {
  library.value.page = 1;
  void loadLibrary();
}

function changeVerdict(value: string | number | boolean | undefined) {
  libraryVerdict.value = String(value ?? '');
  library.value.page = 1;
  void loadLibrary();
}

async function loadLive() {
  liveLoading.value = true;
  try {
    const res = await api.liveHot();
    liveSources.value = res.sources;
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : '加载实时榜单失败');
  } finally {
    liveLoading.value = false;
    liveTabLoaded.value = true;
  }
}

watch(activeTab, (tab) => {
  if (tab === 'live' && !liveTabLoaded.value) void loadLive();
  if (tab === 'library' && !libraryLoaded.value) void loadLibrary();
});

onMounted(async () => {
  if (!store.sources.length) await store.loadSources();
  if (!store.overview) void store.loadOverview();
  initSources();
  void loadLibrary();
});
</script>

<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h1 class="page-title">热点发现</h1>
        <p class="page-sub">即时搜索任意关键词，或浏览已入库的热点库与各平台实时榜单；每条内容都附带 AI 真伪鉴别结果。</p>
      </div>
    </div>

    <el-tabs v-model="activeTab" class="discover-tabs">
      <el-tab-pane name="search">
        <template #label><span class="tab-label"><el-icon><Search /></el-icon>关键词即时搜索</span></template>

        <section class="panel search-panel">
          <div class="search-row">
            <el-input
              v-model="keywordInput"
              size="large"
              clearable
              placeholder="输入关键词，例如：原神、黑神话悟空、发布会（多个用逗号分隔）"
              :disabled="searching"
              @keyup.enter="doSearch"
            >
              <template #prefix><el-icon><Search /></el-icon></template>
            </el-input>
            <el-button type="primary" size="large" :loading="searching" @click="doSearch">
              {{ searching ? '搜索鉴别中…' : '开始搜索' }}
            </el-button>
          </div>

          <div class="search-options">
            <div class="option-line">
              <span class="option-label">采集来源</span>
              <el-select
                v-model="selectedSources"
                multiple
                collapse-tags
                collapse-tags-tooltip
                :max-collapse-tags="3"
                placeholder="选择采集来源"
                style="min-width: 240px; flex: 1"
                :disabled="searching"
              >
                <el-option v-for="s in store.sources.filter((x) => x.category !== 'search')" :key="s.id" :label="s.name" :value="s.id" />
              </el-select>
            </div>
            <div class="option-line">
              <span class="option-label">全网搜索</span>
              <el-switch v-model="useWebSearch" :disabled="searching" />
              <span class="field-hint">
                Google 新闻{{ store.firecrawlAvailable ? ' + Firecrawl 搜索' : '' }}，可发现榜单之外的最新报道
              </span>
            </div>
          </div>
          <div class="field-hint" style="margin-top: 8px">
            说明：搜索会通过 MCP 采集候选内容，再交给硅基流动大模型逐条判断相关性与真伪，通常需要 20-60 秒；每次最多深度鉴别 12 条候选。
          </div>
        </section>

        <section v-if="searching" class="panel scanning-panel">
          <div class="scanning-anim">
            <span class="scan-ring"></span>
            <el-icon :size="26"><DataAnalysis /></el-icon>
          </div>
          <div>
            <strong>正在扫描热点信号…</strong>
            <p class="text-dim" style="margin: 4px 0 0">
              MCP 正在采集各平台内容，硅基流动大模型正在逐条鉴别相关性与可信度，请稍候。
            </p>
          </div>
        </section>

        <section v-else-if="searchError" class="panel">
          <el-alert type="error" :closable="false" show-icon :title="searchError" />
        </section>

        <template v-else-if="summary">
          <section class="panel">
            <div class="result-head">
              <div class="panel-title"><span class="bar"></span>搜索结果</div>
              <div class="result-chips">
                <span class="chip">采集 {{ summary.collected }}</span>
                <span class="chip">候选 {{ summary.candidates }}</span>
                <span class="chip">AI 鉴别 {{ summary.judged }}</span>
                <span class="chip chip-cyan">相关 {{ summary.matched }}</span>
                <span class="chip chip-accent">可信 {{ summary.credible }}</span>
              </div>
            </div>
            <el-alert
              v-if="summary.errors.length"
              type="warning"
              :closable="false"
              show-icon
              :title="`部分来源采集异常（${summary.errors.length} 条提示）`"
              style="margin-bottom: 12px"
            >
              <ul class="err-list">
                <li v-for="(err, i) in summary.errors" :key="i">{{ err }}</li>
              </ul>
            </el-alert>
            <EmptyState
              v-if="!searchItems.length"
              title="没有发现新的相关内容"
              desc="可以尝试更换关键词、增加采集来源或开启全网搜索；已入库过的同一内容不会重复展示。"
              :icon="Compass"
            />
            <div v-else class="item-grid">
              <ItemCard v-for="item in searchItems" :key="item.id" :item="item" @open="selected = $event" />
            </div>
          </section>
        </template>

        <section v-else class="panel">
          <EmptyState
            title="输入关键词，立即扫描全网热点"
            desc="系统会采集微博热搜、百度热搜、头条、B站、游戏媒体与全网新闻，并由大模型逐条鉴别真伪。"
            :icon="Search"
          >
            <div class="quick-keywords">
              <span class="text-mute" style="font-size: 12px">试试热门关键词：</span>
              <button
                v-for="k in (store.overview?.topKeywords ?? []).slice(0, 5)"
                :key="k.keyword"
                type="button"
                class="chip chip-accent quick-chip"
                @click="keywordInput = k.keyword"
              >
                {{ k.keyword }}
              </button>
            </div>
          </EmptyState>
        </section>
      </el-tab-pane>

      <el-tab-pane name="library">
        <template #label><span class="tab-label"><el-icon><Star /></el-icon>热点库</span></template>

        <section class="panel">
          <div class="library-toolbar">
            <el-input
              v-model="libraryQuery"
              placeholder="搜索标题 / 摘要"
              clearable
              style="max-width: 260px"
              @keyup.enter="searchLibrary"
              @clear="searchLibrary"
            >
              <template #prefix><el-icon><Search /></el-icon></template>
            </el-input>
            <el-radio-group :model-value="libraryVerdict" @change="changeVerdict">
              <el-radio-button value="">全部</el-radio-button>
              <el-radio-button value="real">可信</el-radio-button>
              <el-radio-button value="suspicious">存疑</el-radio-button>
              <el-radio-button value="fake">虚假</el-radio-button>
            </el-radio-group>
            <el-select v-model="librarySort" style="width: 132px" @change="searchLibrary">
              <el-option label="最新优先" value="newest" />
              <el-option label="可信度优先" value="authenticity" />
              <el-option label="热度优先" value="heat" />
            </el-select>
            <el-button :icon="Refresh" :loading="libraryLoading" @click="loadLibrary">刷新</el-button>
            <span class="text-dim" style="font-size: 12.5px; margin-left: auto">共 {{ library.total }} 条</span>
          </div>

          <div v-if="libraryLoading" class="item-grid">
            <el-skeleton v-for="i in 4" :key="i" :rows="3" animated style="padding: 16px; border: 1px solid var(--border); border-radius: var(--radius)" />
          </div>
          <EmptyState
            v-else-if="!library.items.length"
            title="热点库还是空的"
            desc="通过关键词监控、定时任务或即时搜索采集到的相关内容都会沉淀在这里。"
            :icon="Star"
          />
          <div v-else class="item-grid">
            <ItemCard v-for="item in library.items" :key="item.id" :item="item" @open="selected = $event" />
          </div>

          <div v-if="library.total > library.pageSize" class="pager">
            <el-pagination
              :current-page="library.page"
              :page-size="library.pageSize"
              :total="library.total"
              layout="prev, pager, next"
              background
              @current-change="(p: number) => { library.page = p; loadLibrary(); }"
            />
          </div>
        </section>
      </el-tab-pane>

      <el-tab-pane name="live">
        <template #label><span class="tab-label"><el-icon><TrendCharts /></el-icon>实时榜单</span></template>

        <section class="panel">
          <div class="panel-head">
            <div class="panel-title"><span class="bar"></span>各平台实时热榜</div>
            <el-button size="small" :icon="Refresh" :loading="liveLoading" @click="loadLive">刷新榜单</el-button>
          </div>
          <div v-if="liveLoading" class="live-grid">
            <el-skeleton v-for="i in 4" :key="i" :rows="8" animated />
          </div>
          <div v-else class="live-grid">
            <div v-for="group in liveSources" :key="group.source" class="live-column">
              <div class="live-col-head">
                <span class="glow-dot"></span>
                <strong>{{ group.items[0]?.sourceName || sourceNameMap[group.source] || group.source }}</strong>
                <span class="text-mute mono">{{ group.items.length }}</span>
              </div>
              <ol v-if="group.items.length" class="live-list">
                <li v-for="(it, index) in group.items" :key="it.url + index">
                  <a :href="it.url" target="_blank" rel="noopener noreferrer" class="live-link">
                    <span class="live-rank mono" :class="{ top: index < 3 }">{{ index + 1 }}</span>
                    <span class="live-title">{{ it.title }}</span>
                    <span v-if="it.heat" class="live-heat mono">{{ formatHeat(it.heat) }}</span>
                  </a>
                </li>
              </ol>
              <EmptyState v-else title="暂无数据" desc="该平台暂时没有返回榜单。" />
            </div>
          </div>
        </section>
      </el-tab-pane>
    </el-tabs>

    <ItemDetailDrawer :item="selected" @close="selected = null" />
  </div>
</template>

<style scoped>
.discover-tabs :deep(.el-tabs__header) {
  margin-bottom: 16px;
}
.discover-tabs :deep(.el-tabs__content) {
  overflow: visible;
}
.tab-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.search-panel {
  margin-bottom: 16px;
}
.search-row {
  display: flex;
  gap: 10px;
}
.search-row .el-input {
  flex: 1;
}
.search-options {
  display: flex;
  align-items: center;
  gap: 18px;
  margin-top: 14px;
  flex-wrap: wrap;
}
.option-line {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: 1;
  min-width: 260px;
}
.option-label {
  font-size: 12.5px;
  color: var(--text-dim);
  white-space: nowrap;
}
.field-hint {
  font-size: 12px;
  color: var(--text-mute);
  line-height: 1.5;
}
.scanning-panel {
  display: flex;
  align-items: center;
  gap: 18px;
  margin-bottom: 16px;
}
.scanning-anim {
  position: relative;
  width: 58px;
  height: 58px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  color: var(--accent);
  border: 1px solid rgba(34, 197, 94, 0.35);
  background: radial-gradient(circle, rgba(34, 197, 94, 0.16), transparent 70%);
  flex: none;
}
.scan-ring {
  position: absolute;
  inset: -1px;
  border-radius: 50%;
  border: 2px solid transparent;
  border-top-color: var(--accent);
  animation: scan-spin 1.4s linear infinite;
}
@keyframes scan-spin {
  to {
    transform: rotate(360deg);
  }
}
.result-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}
.result-chips {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.err-list {
  margin: 4px 0 0;
  padding-left: 16px;
}
.item-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(340px, 1fr));
  gap: 14px;
}
.quick-keywords {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  justify-content: center;
  margin-top: 4px;
}
.quick-chip {
  cursor: pointer;
  transition: background 180ms ease, border-color 180ms ease;
  font-family: var(--font-mono);
}
.quick-chip:hover {
  background: rgba(34, 197, 94, 0.22);
  border-color: rgba(34, 197, 94, 0.5);
}
.library-toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 16px;
}
.pager {
  display: flex;
  justify-content: center;
  margin-top: 18px;
}
.live-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
}
.live-column {
  border: 1px solid var(--border);
  border-radius: 12px;
  background: rgba(9, 15, 28, 0.5);
  padding: 12px;
  min-width: 0;
}
.live-col-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-bottom: 8px;
  border-bottom: 1px solid rgba(36, 50, 77, 0.8);
  font-size: 13.5px;
}
.live-col-head .mono {
  margin-left: auto;
  font-size: 11px;
}
.live-list {
  list-style: none;
  margin: 6px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
}
.live-link {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 7px 4px;
  border-radius: 8px;
  transition: background 180ms ease;
}
.live-link:hover {
  background: rgba(148, 163, 184, 0.08);
}
.live-rank {
  width: 20px;
  flex: none;
  font-size: 12px;
  color: var(--text-mute);
  text-align: center;
  padding-top: 1px;
}
.live-rank.top {
  color: #4ade80;
  font-weight: 700;
}
.live-title {
  flex: 1;
  min-width: 0;
  font-size: 12.8px;
  line-height: 1.5;
  color: var(--text);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  word-break: break-word;
}
.live-heat {
  font-size: 10.5px;
  color: var(--text-mute);
  flex: none;
  padding-top: 2px;
}
@media (max-width: 1200px) {
  .live-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 680px) {
  .search-row {
    flex-direction: column;
  }
  .search-row .el-button {
    width: 100%;
  }
  .item-grid {
    grid-template-columns: 1fr;
  }
  .live-grid {
    grid-template-columns: 1fr;
  }
  .option-line {
    min-width: 100%;
  }
}
</style>

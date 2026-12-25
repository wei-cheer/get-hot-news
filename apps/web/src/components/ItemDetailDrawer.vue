<script setup lang="ts">
import { computed } from 'vue';
import { Link } from '@element-plus/icons-vue';
import CredibilityRing from './CredibilityRing.vue';
import type { HotItem } from '../types';
import { formatDateTime, formatHeat, verdictClass, verdictLabel } from '../utils';

const props = defineProps<{ item: HotItem | null }>();
const emit = defineEmits<{ (e: 'close'): void }>();

const visible = computed({
  get: () => Boolean(props.item),
  set: (value: boolean) => {
    if (!value) emit('close');
  },
});

const scopeLabel = computed(() => {
  if (!props.item) return '';
  if (props.item.scope === 'monitor') return '关键词监控';
  if (props.item.scope === 'schedule') return '定时任务';
  return '手动搜索';
});

function openLink() {
  if (props.item?.url) window.open(props.item.url, '_blank', 'noopener');
}
</script>

<template>
  <el-drawer v-model="visible" title="热点详情" size="min(520px, 94vw)" append-to-body>
    <div v-if="item" class="detail">
      <div class="detail-hero">
        <CredibilityRing :value="item.authenticity" :verdict="item.verdict" :size="72" />
        <div class="detail-hero-text">
          <div class="detail-badges">
            <span class="verdict-badge" :class="verdictClass(item.verdict)">{{ verdictLabel(item.verdict, item.isRumor) }}</span>
            <span v-if="item.isRumor" class="chip chip-amber">疑似标题党 / 谣言</span>
            <span class="chip chip-cyan">{{ scopeLabel }}</span>
          </div>
          <h3>{{ item.title }}</h3>
        </div>
      </div>

      <div class="detail-grid">
        <div class="detail-cell">
          <span class="cell-label">关键词</span>
          <span class="cell-value">{{ item.keyword || '—' }}</span>
        </div>
        <div class="detail-cell">
          <span class="cell-label">来源</span>
          <span class="cell-value">{{ item.sourceName }}</span>
        </div>
        <div class="detail-cell">
          <span class="cell-label">发布时间</span>
          <span class="cell-value mono">{{ formatDateTime(item.publishedAt) }}</span>
        </div>
        <div class="detail-cell">
          <span class="cell-label">采集时间</span>
          <span class="cell-value mono">{{ formatDateTime(item.collectedAt) }}</span>
        </div>
        <div class="detail-cell">
          <span class="cell-label">交叉信源</span>
          <span class="cell-value">{{ item.crossSources }} 个</span>
        </div>
        <div class="detail-cell">
          <span class="cell-label">热度</span>
          <span class="cell-value mono">{{ formatHeat(item.heat) }}</span>
        </div>
        <div class="detail-cell">
          <span class="cell-label">分类</span>
          <span class="cell-value">{{ item.category || '—' }}</span>
        </div>
        <div class="detail-cell">
          <span class="cell-label">情感倾向</span>
          <span class="cell-value">{{ item.sentiment || '—' }}</span>
        </div>
      </div>

      <section class="detail-section">
        <h4>AI 摘要</h4>
        <p>{{ item.aiSummary || item.summary || '无摘要' }}</p>
      </section>

      <section class="detail-section">
        <h4>判断依据</h4>
        <p>{{ item.reason || '—' }}</p>
      </section>

      <section v-if="item.summary && item.summary !== item.aiSummary" class="detail-section">
        <h4>原始摘要</h4>
        <p>{{ item.summary }}</p>
      </section>

      <div class="detail-actions">
        <el-button v-if="item.url" type="primary" @click="openLink">
          <el-icon><Link /></el-icon><span style="margin-left: 6px">打开原文</span>
        </el-button>
        <el-button @click="emit('close')">关闭</el-button>
      </div>
    </div>
  </el-drawer>
</template>

<style scoped>
.detail {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.detail-hero {
  display: flex;
  gap: 16px;
  align-items: flex-start;
}
.detail-hero-text {
  flex: 1;
  min-width: 0;
}
.detail-badges {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  margin-bottom: 8px;
}
.detail-hero-text h3 {
  margin: 0;
  font-size: 17px;
  line-height: 1.45;
  font-weight: 600;
  word-break: break-word;
}
.detail-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.detail-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 9px 12px;
  border-radius: 10px;
  border: 1px solid var(--border);
  background: rgba(9, 15, 28, 0.55);
}
.cell-label {
  font-size: 11px;
  color: var(--text-mute);
}
.cell-value {
  font-size: 13px;
  color: var(--text);
}
.detail-section h4 {
  margin: 0 0 6px;
  font-size: 12px;
  letter-spacing: 0.06em;
  color: var(--text-dim);
  font-weight: 600;
}
.detail-section p {
  margin: 0;
  font-size: 13.5px;
  line-height: 1.7;
  color: var(--text);
  padding: 12px 14px;
  border-radius: 10px;
  border: 1px solid var(--border);
  background: rgba(9, 15, 28, 0.55);
  word-break: break-word;
}
.detail-actions {
  display: flex;
  gap: 10px;
  padding-top: 4px;
}
</style>

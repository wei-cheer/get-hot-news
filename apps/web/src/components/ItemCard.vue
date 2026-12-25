<script setup lang="ts">
import { Link, Position, WarningFilled } from '@element-plus/icons-vue';
import CredibilityRing from './CredibilityRing.vue';
import type { HotItem } from '../types';
import { formatHeat, timeAgo, verdictClass, verdictLabel } from '../utils';

const props = defineProps<{ item: HotItem }>();
const emit = defineEmits<{ (e: 'open', item: HotItem): void }>();
</script>

<template>
  <article class="item-card" :class="verdictClass(item.verdict)" @click="emit('open', item)">
    <div class="item-main">
      <CredibilityRing :value="item.authenticity" :verdict="item.verdict" :size="48" />
      <div class="item-content">
        <div class="item-headline">
          <span class="verdict-badge" :class="verdictClass(item.verdict)">{{ verdictLabel(item.verdict, item.isRumor) }}</span>
          <span v-if="item.isRumor" class="chip chip-amber"><el-icon><WarningFilled /></el-icon>疑似标题党/谣言</span>
          <span v-if="item.keyword" class="chip chip-accent">{{ item.keyword }}</span>
          <span v-if="item.category" class="chip">{{ item.category }}</span>
        </div>
        <h3 class="item-title">{{ item.title }}</h3>
        <p v-if="item.aiSummary || item.summary" class="item-summary">{{ item.aiSummary || item.summary }}</p>
        <p v-if="item.reason" class="item-reason"><span class="reason-label mono">AI 依据</span>{{ item.reason }}</p>
        <div class="item-meta">
          <span class="meta-item">{{ item.sourceName }}</span>
          <span class="meta-item"><el-icon><Position /></el-icon>{{ timeAgo(item.publishedAt || item.collectedAt) }}</span>
          <span v-if="item.crossSources > 1" class="chip chip-cyan">{{ item.crossSources }} 个信源交叉</span>
          <span v-if="item.heat" class="meta-item mono">热度 {{ formatHeat(item.heat) }}</span>
          <a
            v-if="item.url"
            class="meta-link"
            :href="item.url"
            target="_blank"
            rel="noopener noreferrer"
            @click.stop
          >
            <el-icon><Link /></el-icon>查看原文
          </a>
        </div>
      </div>
    </div>
  </article>
</template>

<style scoped>
.item-card {
  position: relative;
  padding: 16px 18px;
  border-radius: var(--radius);
  border: 1px solid var(--border);
  background: linear-gradient(160deg, rgba(24, 36, 62, 0.82), rgba(13, 20, 36, 0.9));
  box-shadow: var(--shadow-card);
  cursor: pointer;
  transition: border-color 200ms ease, transform 200ms ease, background 200ms ease;
  overflow: hidden;
}
.item-card::before {
  content: '';
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 3px;
  background: #64748b;
  opacity: 0.75;
}
.item-card.real::before {
  background: var(--accent);
}
.item-card.suspicious::before {
  background: var(--amber);
}
.item-card.fake::before {
  background: var(--red);
}
.item-card:hover {
  border-color: var(--border-strong);
  transform: translateY(-2px);
  background: linear-gradient(160deg, rgba(28, 42, 72, 0.9), rgba(14, 22, 40, 0.94));
}
.item-main {
  display: flex;
  gap: 14px;
  align-items: flex-start;
}
.item-content {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.item-headline {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.item-title {
  margin: 0;
  font-size: 15.5px;
  font-weight: 600;
  line-height: 1.45;
  color: var(--text);
  word-break: break-word;
}
.item-summary {
  margin: 0;
  font-size: 13px;
  color: var(--text-dim);
  line-height: 1.6;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.item-reason {
  margin: 0;
  font-size: 12.5px;
  color: var(--text-dim);
  display: flex;
  align-items: baseline;
  gap: 8px;
  flex-wrap: wrap;
}
.reason-label {
  font-size: 10.5px;
  letter-spacing: 0.06em;
  color: var(--cyan);
  border: 1px solid rgba(56, 189, 248, 0.3);
  background: var(--cyan-soft);
  padding: 1px 6px;
  border-radius: 5px;
  flex: none;
}
.item-meta {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  font-size: 12px;
  color: var(--text-mute);
  margin-top: 2px;
}
.meta-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.meta-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--cyan);
  margin-left: auto;
  transition: color 180ms ease;
}
.meta-link:hover {
  color: #7dd3fc;
}
@media (max-width: 560px) {
  .item-card {
    padding: 13px 13px;
  }
  .item-main {
    gap: 10px;
  }
  .meta-link {
    margin-left: 0;
  }
}
</style>

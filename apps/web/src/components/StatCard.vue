<script setup lang="ts">
import type { Component } from 'vue';

withDefaults(
  defineProps<{
    label: string;
    value: string | number;
    hint?: string;
    tone?: 'accent' | 'cyan' | 'amber' | 'violet' | 'red';
    icon?: Component;
    loading?: boolean;
  }>(),
  { tone: 'accent', hint: '', icon: undefined, loading: false },
);
</script>

<template>
  <div class="stat-card" :class="`tone-${tone}`">
    <div class="stat-top">
      <span class="stat-label">{{ label }}</span>
      <span v-if="icon" class="stat-icon"><el-icon :size="18"><component :is="icon" /></el-icon></span>
    </div>
    <div class="stat-value mono">
      <el-skeleton v-if="loading" :rows="0" animated style="width: 60px" />
      <template v-else>{{ value }}</template>
    </div>
    <div v-if="hint" class="stat-hint">{{ hint }}</div>
  </div>
</template>

<style scoped>
.stat-card {
  position: relative;
  padding: 16px 18px;
  border-radius: var(--radius);
  border: 1px solid var(--border);
  background: linear-gradient(160deg, rgba(24, 36, 62, 0.86), rgba(13, 20, 36, 0.92));
  box-shadow: var(--shadow-card);
  overflow: hidden;
  transition: border-color 200ms ease, transform 200ms ease;
}
.stat-card::after {
  content: '';
  position: absolute;
  inset: 0 auto 0 0;
  width: 3px;
  background: var(--tone, var(--accent));
  opacity: 0.9;
}
.stat-card:hover {
  border-color: var(--border-strong);
  transform: translateY(-2px);
}
.tone-accent {
  --tone: #22c55e;
}
.tone-cyan {
  --tone: #38bdf8;
}
.tone-amber {
  --tone: #f59e0b;
}
.tone-violet {
  --tone: #a78bfa;
}
.tone-red {
  --tone: #f87171;
}
.stat-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.stat-label {
  font-size: 12.5px;
  color: var(--text-dim);
  letter-spacing: 0.03em;
}
.stat-icon {
  color: var(--tone, var(--accent));
  opacity: 0.85;
}
.stat-value {
  margin-top: 6px;
  font-size: 28px;
  font-weight: 700;
  line-height: 1.15;
  color: var(--text);
}
.stat-hint {
  margin-top: 4px;
  font-size: 12px;
  color: var(--text-mute);
}
</style>

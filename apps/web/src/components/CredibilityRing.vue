<script setup lang="ts">
import { computed } from 'vue';

const props = withDefaults(
  defineProps<{
    value: number;
    verdict?: string;
    size?: number;
  }>(),
  { verdict: 'real', size: 46 },
);

const radius = 16;
const circumference = 2 * Math.PI * radius;
const clamped = computed(() => Math.max(0, Math.min(100, Number(props.value) || 0)));
const dashOffset = computed(() => circumference * (1 - clamped.value / 100));
const color = computed(() => {
  if (props.verdict === 'real') return '#22c55e';
  if (props.verdict === 'suspicious') return '#f59e0b';
  if (props.verdict === 'fake') return '#f87171';
  return '#64748b';
});
</script>

<template>
  <div class="ring" :style="{ width: `${size}px`, height: `${size}px` }" :title="`可信度 ${clamped}`">
    <svg viewBox="0 0 40 40" :width="size" :height="size" aria-hidden="true">
      <circle cx="20" cy="20" :r="radius" fill="none" stroke="rgba(148,163,184,0.18)" stroke-width="3.2" />
      <circle
        cx="20"
        cy="20"
        :r="radius"
        fill="none"
        :stroke="color"
        stroke-width="3.2"
        stroke-linecap="round"
        :stroke-dasharray="circumference"
        :stroke-dashoffset="dashOffset"
        transform="rotate(-90 20 20)"
        :style="{ transition: 'stroke-dashoffset 600ms ease' }"
      />
    </svg>
    <span class="ring-value mono" :style="{ color }">{{ clamped }}</span>
  </div>
</template>

<style scoped>
.ring {
  position: relative;
  display: inline-grid;
  place-items: center;
  flex: none;
}
.ring-value {
  position: absolute;
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
}
</style>

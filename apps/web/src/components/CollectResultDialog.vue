<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import { CircleCheck, DataAnalysis, WarningFilled } from '@element-plus/icons-vue';
import ItemCard from './ItemCard.vue';
import ItemDetailDrawer from './ItemDetailDrawer.vue';
import type { CollectSummary, HotItem } from '../types';

const props = defineProps<{
  modelValue: boolean;
  summary: CollectSummary | null;
  title?: string;
}>();
const emit = defineEmits<{ (e: 'update:modelValue', value: boolean): void }>();

const router = useRouter();
const selected = ref<HotItem | null>(null);

const visible = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value),
});

function goLibrary() {
  visible.value = false;
  router.push('/discover');
}
</script>

<template>
  <el-dialog v-model="visible" :title="title || '执行结果'" width="720px" append-to-body>
    <div v-if="summary" class="result">
      <div class="result-stats">
        <div class="result-stat">
          <el-icon><DataAnalysis /></el-icon>
          <div>
            <span class="mono value">{{ summary.collected }}</span>
            <span class="label">采集条数</span>
          </div>
        </div>
        <div class="result-stat">
          <div>
            <span class="mono value">{{ summary.candidates }}</span>
            <span class="label">候选条数</span>
          </div>
        </div>
        <div class="result-stat">
          <div>
            <span class="mono value">{{ summary.judged }}</span>
            <span class="label">AI 鉴别</span>
          </div>
        </div>
        <div class="result-stat">
          <div>
            <span class="mono value">{{ summary.matched }}</span>
            <span class="label">相关命中</span>
          </div>
        </div>
        <div class="result-stat is-accent">
          <el-icon><CircleCheck /></el-icon>
          <div>
            <span class="mono value">{{ summary.credible }}</span>
            <span class="label">可信热点</span>
          </div>
        </div>
        <div class="result-stat is-amber">
          <div>
            <span class="mono value">{{ summary.notifications }}</span>
            <span class="label">已发通知</span>
          </div>
        </div>
      </div>

      <el-alert
        v-if="summary.errors?.length"
        type="warning"
        :closable="false"
        show-icon
        :title="`执行过程中有 ${summary.errors.length} 个提示`"
        style="margin-bottom: 12px"
      >
        <ul class="err-list">
          <li v-for="(err, i) in summary.errors" :key="i">{{ err }}</li>
        </ul>
      </el-alert>

      <div v-if="!summary.items.length" class="empty-state" style="padding: 22px 0">
        <div class="empty-icon"><el-icon><WarningFilled /></el-icon></div>
        <h4>本次没有命中新的相关内容</h4>
        <p>可能是关键词暂无新动态，或命中内容已被之前记录。可以稍后再试，或调整关键词与采集来源。</p>
      </div>
      <div v-else class="result-items">
        <div class="result-items-head">
          <span class="text-dim">处理结果（仅展示相关命中，共 {{ summary.items.length }} 条）</span>
          <el-button text size="small" @click="goLibrary">前往热点库 →</el-button>
        </div>
        <ItemCard v-for="item in summary.items" :key="item.id" :item="item" @open="selected = $event" />
      </div>
    </div>
    <template #footer>
      <el-button @click="visible = false">关闭</el-button>
    </template>
    <ItemDetailDrawer :item="selected" @close="selected = null" />
  </el-dialog>
</template>

<style scoped>
.result {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.result-stats {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 8px;
}
.result-stat {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 9px 10px;
  border-radius: 10px;
  border: 1px solid var(--border);
  background: rgba(9, 15, 28, 0.55);
}
.result-stat .el-icon {
  color: var(--text-dim);
}
.result-stat.is-accent {
  border-color: rgba(34, 197, 94, 0.35);
}
.result-stat.is-accent .el-icon,
.result-stat.is-accent .value {
  color: #4ade80;
}
.result-stat.is-amber {
  border-color: rgba(245, 158, 11, 0.35);
}
.result-stat.is-amber .value {
  color: #fbbf24;
}
.result-stat .value {
  display: block;
  font-size: 18px;
  font-weight: 700;
  line-height: 1.1;
}
.result-stat .label {
  display: block;
  font-size: 11px;
  color: var(--text-mute);
  white-space: nowrap;
}
.err-list {
  margin: 4px 0 0;
  padding-left: 16px;
}
.result-items {
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-height: 46vh;
  overflow-y: auto;
  padding-right: 4px;
}
.result-items-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 13px;
}
@media (max-width: 720px) {
  .result-stats {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .result-stat {
    padding: 8px;
  }
  .result-stat .value {
    font-size: 16px;
  }
}
</style>

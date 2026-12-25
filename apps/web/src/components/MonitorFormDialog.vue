<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { ElMessage } from 'element-plus';
import { api } from '../api';
import type { Monitor, SourceMeta } from '../types';
import { splitKeywords } from '../utils';

const props = defineProps<{
  modelValue: boolean;
  monitor?: Monitor | null;
  sources: SourceMeta[];
}>();
const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'saved', monitor: Monitor): void;
}>();

const DEFAULT_SOURCES = ['weibo', 'baidu', 'toutiao', 'bilibili', 'juejin', 'gcores', 'gamersky', '3dm', 'ithome'];
const INTERVALS = [
  { label: '每 5 分钟', value: 5 },
  { label: '每 10 分钟', value: 10 },
  { label: '每 15 分钟', value: 15 },
  { label: '每 30 分钟', value: 30 },
  { label: '每 1 小时', value: 60 },
  { label: '每 2 小时', value: 120 },
  { label: '每 6 小时', value: 360 },
  { label: '每 12 小时', value: 720 },
  { label: '每天', value: 1440 },
];

const form = reactive({
  name: '',
  keywordsText: '',
  sources: [...DEFAULT_SOURCES],
  useWebSearch: true,
  intervalMinutes: 30,
  minAuthenticity: 60,
  notifyChannels: ['inapp', 'webhook', 'email'] as string[],
  enabled: true,
});
const saving = ref(false);

const visible = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value),
});
const isEdit = computed(() => Boolean(props.monitor));
const title = computed(() => (isEdit.value ? '编辑关键词监控' : '新建关键词监控'));

const sourceGroups = computed(() => {
  const list = props.sources.length
    ? props.sources
    : DEFAULT_SOURCES.map((id) => ({ id, name: id, category: 'hotlist' as const, description: '' }));
  return {
    hot: list.filter((s) => s.category === 'hotlist' || s.category === 'news'),
    search: list.filter((s) => s.category === 'search'),
  };
});

watch(
  () => props.modelValue,
  (open) => {
    if (!open) return;
    if (props.monitor) {
      form.name = props.monitor.name;
      form.keywordsText = props.monitor.keywords.join('\n');
      form.sources = [...props.monitor.sources];
      form.useWebSearch = props.monitor.useWebSearch;
      form.intervalMinutes = props.monitor.intervalMinutes;
      form.minAuthenticity = props.monitor.minAuthenticity;
      form.notifyChannels = [...props.monitor.notifyChannels];
      form.enabled = props.monitor.enabled;
    } else {
      form.name = '';
      form.keywordsText = '';
      form.sources = [...DEFAULT_SOURCES];
      form.useWebSearch = true;
      form.intervalMinutes = 30;
      form.minAuthenticity = 60;
      form.notifyChannels = ['inapp', 'webhook', 'email'];
      form.enabled = true;
    }
  },
);

async function submit() {
  const keywords = splitKeywords(form.keywordsText);
  if (!form.name.trim()) {
    ElMessage.warning('请填写监控名称');
    return;
  }
  if (!keywords.length) {
    ElMessage.warning('请至少填写一个关键词');
    return;
  }
  if (!form.sources.length && !form.useWebSearch) {
    ElMessage.warning('请至少选择一个采集来源或开启全网搜索');
    return;
  }
  if (!form.notifyChannels.length) {
    ElMessage.warning('请至少选择一个通知渠道');
    return;
  }
  saving.value = true;
  try {
    const payload = {
      name: form.name.trim(),
      keywords,
      sources: form.sources,
      useWebSearch: form.useWebSearch,
      intervalMinutes: form.intervalMinutes,
      minAuthenticity: form.minAuthenticity,
      notifyChannels: form.notifyChannels as Array<'inapp' | 'webhook' | 'email'>,
      enabled: form.enabled,
    };
    const res = props.monitor
      ? await api.updateMonitor(props.monitor.id, payload)
      : await api.createMonitor(payload);
    ElMessage.success(isEdit.value ? '监控已更新' : '监控已创建，将按周期自动检测');
    emit('saved', res.monitor);
    visible.value = false;
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : '保存失败');
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <el-dialog v-model="visible" :title="title" width="640px" append-to-body destroy-on-close>
    <el-form label-position="top" @submit.prevent="submit">
      <div class="form-row">
        <el-form-item label="监控名称" required>
          <el-input v-model="form.name" maxlength="40" placeholder="例如：游戏资讯监控" />
        </el-form-item>
        <el-form-item label="检测间隔">
          <el-select v-model="form.intervalMinutes" style="width: 100%">
            <el-option v-for="item in INTERVALS" :key="item.value" :label="item.label" :value="item.value" />
          </el-select>
        </el-form-item>
      </div>

      <el-form-item label="监控关键词（每行一个，或用逗号分隔；可填写别名/相关词）" required>
        <el-input
          v-model="form.keywordsText"
          type="textarea"
          :rows="3"
          placeholder="例如：&#10;原神&#10;崩坏：星穹铁道"
        />
      </el-form-item>

      <el-form-item label="采集来源">
        <el-checkbox-group v-model="form.sources" class="source-grid">
          <el-checkbox v-for="s in sourceGroups.hot" :key="s.id" :value="s.id" border>{{ s.name }}</el-checkbox>
        </el-checkbox-group>
        <div class="field-hint">未配置 Firecrawl 时仍可通过 Google 新闻搜索获取关键词资讯。</div>
      </el-form-item>

      <div class="form-row">
        <el-form-item label="全网关键词搜索">
          <div class="switch-line">
            <el-switch v-model="form.useWebSearch" />
            <span class="field-hint">通过 Google 新闻 + Firecrawl 搜索最新报道</span>
          </div>
        </el-form-item>
        <el-form-item label="启用监控">
          <div class="switch-line">
            <el-switch v-model="form.enabled" />
            <span class="field-hint">{{ form.enabled ? '按间隔自动执行' : '暂不自动执行' }}</span>
          </div>
        </el-form-item>
      </div>

      <el-form-item :label="`最低可信度阈值：${form.minAuthenticity}`">
        <el-slider v-model="form.minAuthenticity" :min="0" :max="100" :step="5" show-stops />
        <div class="field-hint">只有可信度达到阈值且判定为「可信」的内容才会触发通知；低于阈值的内容仍会入库供查阅。</div>
      </el-form-item>

      <el-form-item label="通知渠道">
        <el-checkbox-group v-model="form.notifyChannels">
          <el-checkbox value="inapp" border>站内通知</el-checkbox>
          <el-checkbox value="webhook" border>Webhook</el-checkbox>
          <el-checkbox value="email" border>邮件</el-checkbox>
        </el-checkbox-group>
        <div class="field-hint">Webhook 与邮件需先在「系统设置」中完成配置并测试通过。</div>
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="visible = false">取消</el-button>
      <el-button type="primary" :loading="saving" @click="submit">
        {{ isEdit ? '保存修改' : '创建监控' }}
      </el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.form-row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}
.source-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(124px, 1fr));
  gap: 8px;
  width: 100%;
}
.source-grid :deep(.el-checkbox) {
  margin-right: 0;
  width: 100%;
  border-radius: 9px;
  height: 34px;
}
.field-hint {
  font-size: 12px;
  color: var(--text-mute);
  line-height: 1.5;
  margin-top: 6px;
}
.switch-line {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 32px;
}
.switch-line .field-hint {
  margin-top: 0;
}
@media (max-width: 560px) {
  .form-row {
    grid-template-columns: 1fr;
    gap: 0;
  }
}
</style>

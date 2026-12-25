<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { ElMessage } from 'element-plus';
import { api } from '../api';
import type { Schedule, SourceMeta } from '../types';
import {
  CRON_PRESETS,
  builderToCron,
  createCronBuilderState,
  describeCron,
  parseCronToBuilder,
  splitKeywords,
  validateCronExpression,
  type CronBuilderState,
} from '../utils';

const CUSTOM_CRON = '__custom__';
const WEEKDAY_OPTIONS = [
  { value: 1, label: '周一' },
  { value: 2, label: '周二' },
  { value: 3, label: '周三' },
  { value: 4, label: '周四' },
  { value: 5, label: '周五' },
  { value: 6, label: '周六' },
  { value: 0, label: '周日' },
];
const HOUR_INTERVALS = [1, 2, 3, 4, 6, 8, 12];
const MINUTE_INTERVALS = [1, 2, 5, 10, 15, 20, 30, 45];

const props = defineProps<{
  modelValue: boolean;
  schedule?: Schedule | null;
  sources: SourceMeta[];
}>();
const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'saved', schedule: Schedule): void;
}>();

const DEFAULT_SOURCES = ['weibo', 'baidu', 'toutiao', 'bilibili', 'juejin', 'gcores', 'gamersky', '3dm', 'ithome'];

const form = reactive({
  name: '',
  keywordsText: '',
  sources: [...DEFAULT_SOURCES],
  useWebSearch: true,
  cronSelection: CRON_PRESETS[0].value,
  minAuthenticity: 60,
  notifyChannels: ['inapp', 'webhook', 'email'] as string[],
  enabled: true,
});
const builder = reactive<CronBuilderState>(createCronBuilderState());
const advancedMode = ref(false);
const advancedCron = ref('');
const saving = ref(false);
const cronTouched = ref(false);

const visible = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value),
});
const isEdit = computed(() => Boolean(props.schedule));
const title = computed(() => (isEdit.value ? '编辑定时任务' : '新建定时任务'));
const isCustomCron = computed(() => form.cronSelection === CUSTOM_CRON);

const builderError = computed(() => {
  if (!isCustomCron.value || advancedMode.value) return '';
  if (builder.mode === 'weekly' && !builder.weekdays.length) return '请至少选择一个星期';
  if (['daily', 'weekly', 'monthly'].includes(builder.mode) && !builder.time) return '请选择执行时间';
  return '';
});
const builderCron = computed(() => builderToCron(builder));
const effectiveCron = computed(() => {
  if (!isCustomCron.value) return form.cronSelection;
  if (advancedMode.value) return advancedCron.value.trim();
  return builderError.value ? '' : builderCron.value;
});
const cronValidation = computed(() => {
  const expr = effectiveCron.value;
  if (!expr) {
    const message =
      isCustomCron.value && !advancedMode.value && builderError.value
        ? builderError.value
        : '请填写 cron 表达式（分 时 日 月 周 共 5 段）';
    return { valid: false, empty: true, message };
  }
  const result = validateCronExpression(expr);
  return { ...result, empty: false };
});
const cronPreview = computed(() => {
  const raw = effectiveCron.value;
  if (!raw) {
    const message = cronValidation.value.message || '尚未设置执行时间';
    return { status: 'invalid' as const, text: message, raw, showRaw: false };
  }
  if (!cronValidation.value.valid) {
    return { status: 'invalid' as const, text: cronValidation.value.message || 'cron 表达式不合法', raw, showRaw: false };
  }
  const human = describeCron(raw);
  return { status: 'ok' as const, text: human, raw, showRaw: human !== raw };
});
const showCronError = computed(() => cronTouched.value && isCustomCron.value && advancedMode.value && !cronValidation.value.valid);

function onCronSelectionChange() {
  cronTouched.value = false;
}

function switchToAdvanced() {
  advancedCron.value = builderCron.value || '';
  advancedMode.value = true;
  cronTouched.value = false;
}

function switchToBuilder() {
  const parsed = parseCronToBuilder(advancedCron.value);
  if (!parsed) {
    ElMessage.warning('当前 cron 表达式无法转换为可视化选项，请继续使用高级模式');
    return;
  }
  Object.assign(builder, parsed);
  advancedMode.value = false;
  cronTouched.value = false;
}

function applyCronToBuilder(cron: string) {
  const parsed = parseCronToBuilder(cron);
  if (parsed) {
    Object.assign(builder, parsed);
    advancedMode.value = false;
    advancedCron.value = '';
  } else {
    Object.assign(builder, createCronBuilderState());
    advancedMode.value = true;
    advancedCron.value = cron;
  }
}

const sourceGroups = computed(() => {
  const list = props.sources.length
    ? props.sources
    : DEFAULT_SOURCES.map((id) => ({ id, name: id, category: 'hotlist' as const, description: '' }));
  return list.filter((s) => s.category === 'hotlist' || s.category === 'news');
});

watch(
  () => props.modelValue,
  (open) => {
    if (!open) return;
    if (props.schedule) {
      form.name = props.schedule.name;
      form.keywordsText = props.schedule.keywords.join('\n');
      form.sources = [...props.schedule.sources];
      form.useWebSearch = props.schedule.useWebSearch;
      const matched = CRON_PRESETS.some((p) => p.value === props.schedule!.cron);
      form.cronSelection = matched ? props.schedule.cron : CUSTOM_CRON;
      applyCronToBuilder(props.schedule.cron);
      form.minAuthenticity = props.schedule.minAuthenticity;
      form.notifyChannels = [...props.schedule.notifyChannels];
      form.enabled = props.schedule.enabled;
    } else {
      form.name = '';
      form.keywordsText = '';
      form.sources = [...DEFAULT_SOURCES];
      form.useWebSearch = true;
      form.cronSelection = CRON_PRESETS[0].value;
      Object.assign(builder, createCronBuilderState());
      advancedMode.value = false;
      advancedCron.value = '';
      form.minAuthenticity = 60;
      form.notifyChannels = ['inapp', 'webhook', 'email'];
      form.enabled = true;
    }
    cronTouched.value = false;
  },
);

async function submit() {
  const keywords = splitKeywords(form.keywordsText);
  if (!form.name.trim()) {
    ElMessage.warning('请填写任务名称');
    return;
  }
  if (!keywords.length) {
    ElMessage.warning('请至少填写一个关键词');
    return;
  }
  const cron = effectiveCron.value;
  cronTouched.value = true;
  const validation = validateCronExpression(cron);
  if (!validation.valid) {
    ElMessage.warning(validation.message || '请填写合法的 cron 表达式');
    return;
  }
  if (!form.sources.length && !form.useWebSearch) {
    ElMessage.warning('请至少选择一个采集来源或开启全网搜索');
    return;
  }
  saving.value = true;
  try {
    const payload = {
      name: form.name.trim(),
      keywords,
      sources: form.sources,
      useWebSearch: form.useWebSearch,
      cron,
      minAuthenticity: form.minAuthenticity,
      notifyChannels: form.notifyChannels as Array<'inapp' | 'webhook' | 'email'>,
      enabled: form.enabled,
    };
    const res = props.schedule
      ? await api.updateSchedule(props.schedule.id, payload)
      : await api.createSchedule(payload);
    ElMessage.success(isEdit.value ? '定时任务已更新' : '定时任务已创建');
    emit('saved', res.schedule);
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
      <el-form-item label="任务名称" required>
        <el-input v-model="form.name" maxlength="40" placeholder="例如：每日游戏资讯早报" />
      </el-form-item>

      <el-form-item label="监控关键词（每行一个，或用逗号分隔）" required>
        <el-input
          v-model="form.keywordsText"
          type="textarea"
          :rows="3"
          placeholder="例如：&#10;原神&#10;黑神话悟空"
        />
      </el-form-item>

      <el-form-item label="执行时间" required>
        <div class="cron-picker">
          <el-radio-group v-model="form.cronSelection" class="cron-presets" @change="onCronSelectionChange">
            <el-radio-button v-for="p in CRON_PRESETS" :key="p.value" :value="p.value">{{ p.label }}</el-radio-button>
            <el-radio-button :value="CUSTOM_CRON">自定义时间</el-radio-button>
          </el-radio-group>

          <div v-if="isCustomCron" class="cron-builder">
            <template v-if="!advancedMode">
              <div class="builder-row">
                <span class="builder-label">重复</span>
                <el-select v-model="builder.mode" style="width: 124px" aria-label="重复方式">
                  <el-option label="每天" value="daily" />
                  <el-option label="每周" value="weekly" />
                  <el-option label="每月" value="monthly" />
                  <el-option label="按小时" value="everyHours" />
                  <el-option label="按分钟" value="everyMinutes" />
                </el-select>

                <template v-if="builder.mode === 'weekly'">
                  <span class="builder-label">星期</span>
                  <el-checkbox-group v-model="builder.weekdays" class="weekday-group" aria-label="选择星期">
                    <el-checkbox-button v-for="d in WEEKDAY_OPTIONS" :key="d.value" :value="d.value">{{ d.label }}</el-checkbox-button>
                  </el-checkbox-group>
                </template>

                <template v-if="builder.mode === 'monthly'">
                  <span class="builder-label">日期</span>
                  <el-select v-model="builder.monthDay" style="width: 96px" aria-label="每月几号">
                    <el-option v-for="d in 31" :key="d" :label="`${d} 日`" :value="d" />
                  </el-select>
                </template>

                <template v-if="builder.mode === 'everyHours'">
                  <span class="builder-label">每</span>
                  <el-select v-model="builder.everyHours" style="width: 104px" aria-label="间隔小时">
                    <el-option v-for="h in HOUR_INTERVALS" :key="h" :label="h === 1 ? '1 小时' : `${h} 小时`" :value="h" />
                  </el-select>
                  <span class="builder-label">第</span>
                  <el-select v-model="builder.hourMinute" style="width: 96px" aria-label="每小时第几分钟">
                    <el-option v-for="m in 60" :key="m - 1" :label="`${m - 1} 分`" :value="m - 1" />
                  </el-select>
                  <span class="builder-unit">执行</span>
                </template>

                <template v-if="builder.mode === 'everyMinutes'">
                  <span class="builder-label">每</span>
                  <el-select v-model="builder.everyMinutes" style="width: 116px" aria-label="间隔分钟">
                    <el-option v-for="n in MINUTE_INTERVALS" :key="n" :label="`${n} 分钟`" :value="n" />
                  </el-select>
                </template>

                <template v-if="builder.mode === 'daily' || builder.mode === 'weekly' || builder.mode === 'monthly'">
                  <span class="builder-label">时间</span>
                  <el-time-picker
                    v-model="builder.time"
                    format="HH:mm"
                    value-format="HH:mm"
                    placeholder="选择时间"
                    :clearable="false"
                    style="width: 128px"
                    aria-label="执行时间"
                  />
                </template>
              </div>

              <div class="cron-preview" :class="cronPreview.status">
                <span class="glow-dot" :class="cronPreview.status === 'ok' ? '' : 'is-red'"></span>
                <template v-if="cronPreview.status === 'ok'">
                  <span>执行计划：<strong>{{ cronPreview.text }}</strong></span>
                  <span class="mono text-mute">（{{ cronPreview.raw }}）</span>
                </template>
                <span v-else class="cron-error-text">{{ cronPreview.text }}</span>
              </div>
              <div class="cron-advanced-toggle">
                <el-button text size="small" @click="switchToAdvanced">高级：直接填写 cron 表达式</el-button>
              </div>
            </template>

            <template v-else>
              <div class="cron-custom">
                <el-input
                  v-model="advancedCron"
                  class="cron-input"
                  :class="{ 'is-invalid': showCronError }"
                  placeholder="按「分 时 日 月 周」填写，例如：0 9 * * 1-5"
                  clearable
                  @input="cronTouched = true"
                />
              </div>
              <div class="cron-help">
                <div class="cron-help-row">
                  <span>字段顺序：</span>
                  <code>分</code><code>时</code><code>日</code><code>月</code><code>周</code>
                  <span class="text-mute">（0-59 / 0-23 / 1-31 / 1-12 / 0-7）</span>
                </div>
                <div class="cron-help-row">
                  <span>写法：</span><code>*</code> 任意 · <code>*/5</code> 每 5 · <code>1-5</code> 范围 · <code>1,3,5</code> 列表
                </div>
                <div class="cron-help-row">
                  <span>示例：</span><code>0 9 * * 1-5</code> 工作日 09:00 · <code>30 8 * * *</code> 每天 08:30 · <code>0 */2 * * *</code> 每 2 小时
                </div>
              </div>
              <div class="cron-preview" :class="cronPreview.status">
                <span class="glow-dot" :class="cronPreview.status === 'ok' ? '' : 'is-red'"></span>
                <template v-if="cronPreview.status === 'ok'">
                  <span>执行计划：<strong>{{ cronPreview.text }}</strong></span>
                  <span v-if="cronPreview.showRaw" class="mono text-mute">（{{ cronPreview.raw }}）</span>
                </template>
                <span v-else class="cron-error-text">{{ cronPreview.text }}</span>
              </div>
              <div class="cron-advanced-toggle">
                <el-button text size="small" @click="switchToBuilder">返回可视化选择</el-button>
              </div>
            </template>
          </div>

          <div v-if="!isCustomCron" class="cron-preview ok">
            <span class="glow-dot"></span>
            <span>执行计划：<strong>{{ describeCron(form.cronSelection) }}</strong></span>
            <span class="mono text-mute">（{{ form.cronSelection }}）</span>
          </div>
        </div>
      </el-form-item>

      <el-form-item label="采集来源">
        <el-checkbox-group v-model="form.sources" class="source-grid">
          <el-checkbox v-for="s in sourceGroups" :key="s.id" :value="s.id" border>{{ s.name }}</el-checkbox>
        </el-checkbox-group>
        <div class="check-line">
          <el-switch v-model="form.useWebSearch" />
          <span class="field-hint">同时进行全网关键词搜索（Google 新闻 + Firecrawl）</span>
        </div>
      </el-form-item>

      <el-form-item :label="`最低可信度阈值：${form.minAuthenticity}`">
        <el-slider v-model="form.minAuthenticity" :min="0" :max="100" :step="5" show-stops />
      </el-form-item>

      <el-form-item label="通知渠道">
        <el-checkbox-group v-model="form.notifyChannels">
          <el-checkbox value="inapp" border>站内通知</el-checkbox>
          <el-checkbox value="webhook" border>Webhook</el-checkbox>
          <el-checkbox value="email" border>邮件</el-checkbox>
        </el-checkbox-group>
        <div class="field-hint">任务完成后会生成汇总提醒，并推送每条可信内容。</div>
      </el-form-item>

      <el-form-item label="启用任务">
        <div class="check-line">
          <el-switch v-model="form.enabled" />
          <span class="field-hint">{{ form.enabled ? '到达计划时间自动执行' : '保存后暂不自动执行' }}</span>
        </div>
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="visible = false">取消</el-button>
      <el-button type="primary" :loading="saving" @click="submit">
        {{ isEdit ? '保存修改' : '创建任务' }}
      </el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.cron-picker {
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: 100%;
}
.cron-presets {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.cron-presets :deep(.el-radio-button__inner) {
  border-radius: 8px !important;
  border-left: 1px solid var(--el-border-color) !important;
  font-size: 12.5px;
  padding: 7px 11px;
}
.cron-builder {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
  border-radius: 11px;
  border: 1px solid var(--border);
  background: rgba(9, 15, 28, 0.45);
}
.builder-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.builder-label {
  font-size: 12.5px;
  color: var(--text-dim);
  white-space: nowrap;
}
.builder-unit {
  font-size: 12.5px;
  color: var(--text-dim);
}
.weekday-group {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.weekday-group :deep(.el-checkbox-button__inner) {
  border-radius: 8px !important;
  border-left: 1px solid var(--el-border-color) !important;
  padding: 5px 9px;
  font-size: 12px;
}
.cron-advanced-toggle {
  display: flex;
  justify-content: flex-end;
  margin: -4px 0 -6px;
}
.cron-custom {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.cron-custom .cron-input {
  width: 100%;
  max-width: 340px;
}
.cron-input.is-invalid :deep(.el-input__wrapper) {
  box-shadow: 0 0 0 1px var(--red) inset, 0 0 0 3px rgba(248, 113, 113, 0.12) !important;
}
.cron-help {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 9px 12px;
  border-radius: 9px;
  background: rgba(56, 189, 248, 0.06);
  border: 1px solid rgba(56, 189, 248, 0.16);
  font-size: 12px;
  line-height: 1.65;
  color: var(--text-dim);
}
.cron-help-row {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}
.cron-help code {
  font-family: var(--font-mono);
  font-size: 11.5px;
  color: #bae6fd;
  background: rgba(9, 15, 28, 0.65);
  border: 1px solid rgba(56, 189, 248, 0.22);
  border-radius: 5px;
  padding: 0 5px;
}
.cron-preview {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12.5px;
  color: var(--text-dim);
  padding: 8px 12px;
  border-radius: 9px;
  border: 1px dashed var(--border-strong);
  background: rgba(9, 15, 28, 0.5);
  flex-wrap: wrap;
  transition: border-color 180ms ease, background 180ms ease;
}
.cron-preview strong {
  color: #4ade80;
}
.cron-preview.invalid {
  border-color: rgba(248, 113, 113, 0.45);
  background: rgba(248, 113, 113, 0.08);
}
.cron-preview.empty {
  border-style: dashed;
}
.cron-error-text {
  color: #fca5a5;
  line-height: 1.5;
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
.check-line {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 8px;
}
.field-hint {
  font-size: 12px;
  color: var(--text-mute);
  line-height: 1.5;
}
</style>

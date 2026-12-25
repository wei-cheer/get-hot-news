export function parseDate(iso?: string | null): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatDateTime(iso?: string | null): string {
  const d = parseDate(iso);
  if (!d) return '—';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function timeAgo(iso?: string | null): string {
  const d = parseDate(iso);
  if (!d) return '—';
  const diff = Date.now() - d.getTime();
  if (diff < 0) {
    const future = -diff;
    if (future < 60_000) return '即将';
    if (future < 3_600_000) return `${Math.round(future / 60_000)} 分钟后`;
    if (future < 86_400_000) return `${Math.round(future / 3_600_000)} 小时后`;
    return `${Math.round(future / 86_400_000)} 天后`;
  }
  if (diff < 60_000) return '刚刚';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`;
  if (diff < 7 * 86_400_000) return `${Math.floor(diff / 86_400_000)} 天前`;
  return formatDateTime(iso);
}

export function formatHeat(value?: number | null): string {
  if (value === null || value === undefined) return '—';
  if (value >= 100_000_000) return `${(value / 100_000_000).toFixed(1)}亿`;
  if (value >= 10_000) return `${(value / 10_000).toFixed(1)}万`;
  return String(value);
}

export function verdictLabel(verdict: string, isRumor = false): string {
  if (verdict === 'real') return isRumor ? '待核实' : '可信';
  if (verdict === 'suspicious') return '存疑';
  if (verdict === 'fake') return '疑似虚假';
  return '不相关';
}

export function verdictClass(verdict: string): string {
  if (verdict === 'real') return 'real';
  if (verdict === 'suspicious') return 'suspicious';
  if (verdict === 'fake') return 'fake';
  return 'irrelevant';
}

export const CRON_PRESETS = [
  { label: '每天 09:00', value: '0 9 * * *' },
  { label: '每 2 小时', value: '0 */2 * * *' },
  { label: '每小时整点', value: '0 * * * *' },
  { label: '每 30 分钟', value: '*/30 * * * *' },
  { label: '工作日 09:00', value: '0 9 * * 1-5' },
  { label: '每天 20:00', value: '0 20 * * *' },
];

const CRON_FIELD_RANGES = [
  { name: '分钟', min: 0, max: 59 },
  { name: '小时', min: 0, max: 23 },
  { name: '日', min: 1, max: 31 },
  { name: '月', min: 1, max: 12 },
  { name: '周', min: 0, max: 7 },
];

/** 校验 5 段 cron 表达式（分 时 日 月 周），返回具体错误原因。 */
export function validateCronExpression(expr: string): { valid: boolean; message?: string } {
  const normalized = expr.trim().replace(/\s+/g, ' ');
  if (!normalized) return { valid: false, message: '请填写 cron 表达式（分 时 日 月 周 共 5 段）' };
  const parts = normalized.split(' ');
  if (parts.length !== 5) {
    return { valid: false, message: `cron 表达式需要 5 段（分 时 日 月 周），当前为 ${parts.length} 段` };
  }
  for (let i = 0; i < 5; i++) {
    const field = parts[i];
    const range = CRON_FIELD_RANGES[i];
    for (const seg of field.split(',')) {
      if (!seg) return { valid: false, message: `${range.name}字段存在空项` };
      const slashCount = seg.split('/').length - 1;
      if (slashCount > 1) return { valid: false, message: `${range.name}字段「${seg}」格式不正确` };
      const [base, stepRaw] = seg.split('/');
      if (stepRaw !== undefined) {
        const step = Number(stepRaw);
        if (!/^\d+$/.test(stepRaw) || step < 1 || step > 59) {
          return { valid: false, message: `${range.name}字段步长「${stepRaw}」不合法，应为 1-59 的正整数` };
        }
      }
      if (base === '*') continue;
      const rangeMatch = base.match(/^(\d+)-(\d+)$/);
      if (rangeMatch) {
        const start = Number(rangeMatch[1]);
        const end = Number(rangeMatch[2]);
        if (start < range.min || start > range.max || end < range.min || end > range.max) {
          return { valid: false, message: `${range.name}字段范围「${base}」超出 ${range.min}-${range.max}` };
        }
        if (start > end) return { valid: false, message: `${range.name}字段范围「${base}」起始值不应大于结束值` };
        continue;
      }
      if (/^\d+$/.test(base)) {
        const value = Number(base);
        if (value < range.min || value > range.max) {
          return { valid: false, message: `${range.name}字段「${base}」超出取值范围 ${range.min}-${range.max}` };
        }
        continue;
      }
      return { valid: false, message: `${range.name}字段「${base}」格式不正确，可用 *、数字、a-b、*/n 或逗号列表` };
    }
  }
  return { valid: true };
}

function weekdayText(dow: string): string {
  const days = parseDowField(dow);
  if (!days || days.length === 7) return '';
  if (days.length === 5 && [1, 2, 3, 4, 5].every((d) => days.includes(d))) return '工作日';
  if (days.length === 2 && days.includes(0) && days.includes(6)) return '周末';
  const names = ['日', '一', '二', '三', '四', '五', '六'];
  return `每周${days.map((d) => names[d]).join('、')}`;
}

export function describeCron(expr: string): string {
  const normalized = expr.trim().replace(/\s+/g, ' ');
  const preset = CRON_PRESETS.find((p) => p.value === normalized);
  if (preset) return preset.label;
  const parts = normalized.split(' ');
  if (parts.length !== 5) return '按 Cron 规则执行';
  const [minute, hour, dom, month, dow] = parts;
  const everyDayWindow = dom === '*' && month === '*' && dow === '*';

  if (minute === '*' && hour === '*' && everyDayWindow) return '每分钟';
  if (minute.startsWith('*/') && hour === '*' && everyDayWindow) return `每 ${minute.slice(2)} 分钟`;
  if (minute === '0' && hour.startsWith('*/') && everyDayWindow) return `每 ${hour.slice(2)} 小时`;

  if (/^\d+$/.test(minute) && hour === '*' && everyDayWindow) {
    const value = Number(minute);
    return value === 0 ? '每小时整点' : `每小时第 ${value} 分`;
  }
  if (/^\d+$/.test(minute) && hour.startsWith('*/') && everyDayWindow) {
    const value = Number(minute);
    return value === 0 ? `每 ${hour.slice(2)} 小时` : `每 ${hour.slice(2)} 小时的第 ${value} 分`;
  }

  if (/^\d+$/.test(minute) && /^\d+$/.test(hour)) {
    const time = `${hour.padStart(2, '0')}:${minute.padStart(2, '0')}`;
    if (month !== '*') {
      const dayPart = dom === '*' ? '每天' : `${dom} 日`;
      return `每年 ${month} 月 ${dayPart} ${time}`;
    }
    if (dom !== '*' && dow === '*') return `每月 ${dom} 日 ${time}`;
    if (dom === '*' && dow === '*') return `每天 ${time}`;
    if (dom === '*') {
      const weekdays = weekdayText(dow);
      if (weekdays) return `${weekdays} ${time}`;
    }
  }
  return '按 Cron 规则执行';
}

export type CronBuilderMode = 'daily' | 'weekly' | 'monthly' | 'everyHours' | 'everyMinutes';

export interface CronBuilderState {
  mode: CronBuilderMode;
  time: string;
  weekdays: number[];
  monthDay: number;
  everyHours: number;
  hourMinute: number;
  everyMinutes: number;
}

export function createCronBuilderState(): CronBuilderState {
  return {
    mode: 'daily',
    time: '09:00',
    weekdays: [1, 2, 3, 4, 5],
    monthDay: 1,
    everyHours: 2,
    hourMinute: 0,
    everyMinutes: 30,
  };
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function compressWeekdays(days: number[]): string {
  const sorted = Array.from(new Set(days)).sort((a, b) => a - b);
  if (!sorted.length) return '';
  if (sorted.length === 7) return '*';
  const parts: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];
  for (let i = 1; i <= sorted.length; i++) {
    const current = sorted[i];
    if (current === prev + 1) {
      prev = current;
      continue;
    }
    if (prev - start >= 2) parts.push(`${start}-${prev}`);
    else if (prev === start) parts.push(`${start}`);
    else parts.push(`${start},${prev}`);
    start = current;
    prev = current;
  }
  return parts.join(',');
}

export function builderToCron(state: CronBuilderState): string {
  if (state.mode === 'everyMinutes') return `*/${state.everyMinutes} * * * *`;
  if (state.mode === 'everyHours') {
    const minute = state.hourMinute;
    return state.everyHours <= 1 ? `${minute} * * * *` : `${minute} */${state.everyHours} * * *`;
  }
  const [hourRaw, minuteRaw] = (state.time || '09:00').split(':');
  const hour = Number(hourRaw);
  const minute = Number(minuteRaw);
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return '';
  if (state.mode === 'daily') return `${minute} ${hour} * * *`;
  if (state.mode === 'monthly') return `${minute} ${hour} ${state.monthDay} * *`;
  const dow = compressWeekdays(state.weekdays);
  return dow ? `${minute} ${hour} * * ${dow}` : '';
}

function parseDowField(field: string): number[] | null {
  const days = new Set<number>();
  for (const seg of field.split(',')) {
    const range = seg.match(/^(\d)-(\d)$/);
    if (range) {
      const start = Number(range[1]);
      const end = Number(range[2]);
      if (start > end || start < 0 || end > 7) return null;
      for (let i = start; i <= end; i++) days.add(i === 7 ? 0 : i);
      continue;
    }
    if (/^\d$/.test(seg)) {
      const n = Number(seg);
      if (n < 0 || n > 7) return null;
      days.add(n === 7 ? 0 : n);
      continue;
    }
    return null;
  }
  return days.size ? Array.from(days).sort((a, b) => a - b) : null;
}

export function parseCronToBuilder(expr: string): CronBuilderState | null {
  const normalized = expr.trim().replace(/\s+/g, ' ');
  const parts = normalized.split(' ');
  if (parts.length !== 5) return null;
  const [minute, hour, dom, month, dow] = parts;
  const base = createCronBuilderState();

  const minuteStep = minute.match(/^\*\/(\d+)$/);
  if (minuteStep && hour === '*' && dom === '*' && month === '*' && dow === '*') {
    const step = Number(minuteStep[1]);
    return step >= 1 && step <= 59 ? { ...base, mode: 'everyMinutes', everyMinutes: step } : null;
  }
  if (!/^\d+$/.test(minute)) return null;
  const minuteNum = Number(minute);
  if (minuteNum < 0 || minuteNum > 59) return null;

  if (hour === '*' && dom === '*' && month === '*' && dow === '*') {
    return { ...base, mode: 'everyHours', everyHours: 1, hourMinute: minuteNum };
  }
  const hourStep = hour.match(/^\*\/(\d+)$/);
  if (hourStep && dom === '*' && month === '*' && dow === '*') {
    const step = Number(hourStep[1]);
    if (step >= 2 && step <= 23) return { ...base, mode: 'everyHours', everyHours: step, hourMinute: minuteNum };
    return null;
  }
  if (!/^\d+$/.test(hour)) return null;
  const hourNum = Number(hour);
  if (hourNum < 0 || hourNum > 23 || month !== '*') return null;
  const time = `${pad2(hourNum)}:${pad2(minuteNum)}`;

  if (dom === '*' && dow === '*') return { ...base, mode: 'daily', time };
  if (dom === '*' && dow !== '*') {
    const days = parseDowField(dow);
    return days ? { ...base, mode: 'weekly', time, weekdays: days } : null;
  }
  if (dow === '*' && /^\d+$/.test(dom)) {
    const day = Number(dom);
    if (day >= 1 && day <= 31) return { ...base, mode: 'monthly', time, monthDay: day };
  }
  return null;
}

export function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

export function channelLabel(channel: string): string {
  if (channel === 'inapp') return '站内';
  if (channel === 'webhook') return 'Webhook';
  if (channel === 'email') return '邮件';
  return channel;
}

export function splitKeywords(input: string): string[] {
  return Array.from(
    new Set(
      input
        .split(/[,，\n;；]+/)
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  );
}

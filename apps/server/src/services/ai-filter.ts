import type { DatabaseSync } from 'node:sqlite';
import type { Config } from '../config.js';
import { getAppSettings } from '../settings.js';
import type { AiFilter, FilterVerdict, JudgeContext } from '../types.js';
import { clamp, errorMessage } from '../utils.js';
import { extractJson } from './text.js';

function buildSystemPrompt(): string {
  const today = new Date().toLocaleDateString('sv-SE');
  return `你是中文新闻事实核查与热点审核员。当前日期：${today}。
任务：判断候选内容是否真正与关键词相关，并鉴别真伪与可信度。
1) relevant：内容主体确实在讨论关键词所指的人物/作品/事件/品牌才为 true；同字不同义、断句巧合、谐音、纯广告、无关事件必须为 false（如关键词“原神”，“神风特攻队”无关）。
2) authenticity 0-100：官方/主流媒体 85+；正规门户/垂直媒体 70-84；自媒体/论坛/聚合号 40-69；营销号/匿名爆料/明显虚假 0-39。信息具体（时间地点人物）加分，含糊夸张减分；标题党（感叹号堆砌、绝对化、悬念式）减 10-25 并 isRumor=true；多信源交叉印证 +10~15；发布时间不晚于今天（${today}）均正常。
3) verdict：real(>=70)、suspicious(40-69)、fake(<40)、irrelevant(不相关)。
4) isRumor：疑似谣言/标题党/未证实爆料为 true，否则 false。
5) reason：不超过 40 字，点出关键原因。summary：相关时一句客观中文概括（<=60字），不相关为空字符串。
6) category：游戏/科技/娱乐/社会/财经/体育/其他 之一；sentiment：positive/neutral/negative 之一。

示例：
- 标题“原神：海灯节火弓女辅进池！草系男四星确定！新地图开启！”，来源自媒体，信源数 1 → {"relevant":true,"authenticity":45,"verdict":"suspicious","isRumor":true,"reason":"自媒体爆料且标题夸张，无交叉印证","summary":"自媒体爆料原神海灯节卡池与新角色","category":"游戏","sentiment":"neutral"}
- 标题“米哈游构建《原神》IP生态”，来源新浪财经，信源数 2 → {"relevant":true,"authenticity":85,"verdict":"real","isRumor":false,"reason":"主流财经媒体报道，信源交叉印证","summary":"米哈游推进原神IP生态建设","category":"游戏","sentiment":"positive"}
- 标题“原神风特攻队队员去世”，来源纽约时报，信源数 1 → {"relevant":false,"authenticity":0,"verdict":"irrelevant","isRumor":false,"reason":"与游戏《原神》无关，仅字词巧合","summary":"","category":"其他","sentiment":"neutral"}

只输出 JSON：{"relevant":boolean,"authenticity":number,"verdict":"real|suspicious|fake|irrelevant","isRumor":boolean,"reason":string,"summary":string,"category":string,"sentiment":"positive|neutral|negative"}`;
}

const CLICKBAIT_RE = /(震惊|紧急|速看|必看|炸裂|吓尿|竟然|没想到|内幕|独家爆料|网友炸锅|紧急提醒|千万注意)/;
const AD_RE = /(优惠券|领券|折扣|促销|到手价|哪里买|值得买|购买链接|限时秒杀)/;

/** 规则兜底：对标题党、营销导购类内容做可信度封顶，降低小模型误判影响。 */
function applyHeuristics(ctx: JudgeContext, verdict: FilterVerdict): FilterVerdict {
  if (!verdict.relevant) return verdict;
  const title = ctx.item.title;
  const exclamations = (title.match(/[!！]/g) ?? []).length;
  let cap = 100;
  let isRumor = verdict.isRumor;
  const notes: string[] = [];
  if ((exclamations >= 2 || CLICKBAIT_RE.test(title)) && ctx.crossSources <= 1) {
    cap = Math.min(cap, 55);
    isRumor = true;
    notes.push('标题党特征且无交叉信源');
  }
  if (AD_RE.test(title)) {
    cap = Math.min(cap, 60);
    notes.push('疑似营销导购内容');
  }
  if (verdict.authenticity <= cap) return { ...verdict, isRumor };
  const authenticity = cap;
  const verdictLabel: FilterVerdict['verdict'] = authenticity >= 70 ? 'real' : authenticity >= 40 ? 'suspicious' : 'fake';
  const reason = [verdict.reason, `规则校准：${notes.join('、')}`].filter(Boolean).join('；').slice(0, 80);
  return { ...verdict, authenticity, verdict: verdictLabel, isRumor, reason };
}

function buildUserPrompt(ctx: JudgeContext): string {
  const { item } = ctx;
  const lines = [
    `关键词：${ctx.keywords.join('、')}`,
    '候选内容：',
    `- 标题：${item.title}`,
    `- 摘要：${item.summary || '（无）'}`,
    `- 来源：${item.sourceName || item.source}`,
    `- 发布时间：${item.publishedAt || '未知'}`,
    `- 热度：${item.heat ?? '未知'}`,
    `- 同事件其他独立信源数：${ctx.crossSources}`,
  ];
  if (ctx.relatedTitles.length) {
    lines.push(`- 其他信源相关标题：${ctx.relatedTitles.slice(0, 3).join(' | ')}`);
  }
  lines.push('请给出审核结果 JSON。');
  return lines.join('\n');
}

function normalizeVerdict(raw: Record<string, unknown>): FilterVerdict {
  const verdictRaw = String(raw.verdict ?? '').toLowerCase();
  const relevant = raw.relevant === true || raw.relevant === 'true' || verdictRaw === 'real' || verdictRaw === 'suspicious';
  let authenticity = Number(raw.authenticity);
  if (!Number.isFinite(authenticity)) authenticity = 0;
  authenticity = clamp(Math.round(authenticity), 0, 100);
  let verdict: FilterVerdict['verdict'];
  if (!relevant) verdict = 'irrelevant';
  else if (['real', 'suspicious', 'fake'].includes(verdictRaw)) verdict = verdictRaw as FilterVerdict['verdict'];
  else verdict = authenticity >= 70 ? 'real' : authenticity >= 40 ? 'suspicious' : 'fake';
  if (verdict === 'irrelevant') authenticity = 0;
  const sentimentRaw = String(raw.sentiment ?? 'neutral').toLowerCase();
  const sentiment = ['positive', 'neutral', 'negative'].includes(sentimentRaw)
    ? (sentimentRaw as FilterVerdict['sentiment'])
    : 'neutral';
  return {
    relevant,
    authenticity,
    verdict,
    isRumor: raw.isRumor === true || raw.isRumor === 'true',
    reason: String(raw.reason ?? '').slice(0, 200),
    summary: String(raw.summary ?? '').slice(0, 300),
    category: String(raw.category ?? '其他').slice(0, 20),
    sentiment,
  };
}

export interface AiStatus {
  configured: boolean;
  model: string;
  mock: boolean;
}

export class SiliconFlowFilter implements AiFilter {
  constructor(
    private readonly db: DatabaseSync,
    private readonly config: Config,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  status(): AiStatus {
    if (this.config.mockAi) return { configured: true, model: 'mock-rule', mock: true };
    const settings = getAppSettings(this.db, this.config);
    return { configured: Boolean(settings.siliconflowApiKey), model: settings.siliconflowModel, mock: false };
  }

  isConfigured(): boolean {
    return this.status().configured;
  }

  async judge(ctx: JudgeContext): Promise<FilterVerdict> {
    if (this.config.mockAi) return this.mockJudge(ctx);
    const settings = getAppSettings(this.db, this.config);
    if (!settings.siliconflowApiKey) throw new Error('未配置硅基流动 API Key，请在「设置」中填写');
    const payload = {
      model: settings.siliconflowModel,
      messages: [
        { role: 'system', content: buildSystemPrompt() },
        { role: 'user', content: buildUserPrompt(ctx) },
      ],
      temperature: 0,
      max_tokens: 220,
      response_format: { type: 'json_object' },
      stream: false,
    };
    let lastText = '';
    for (let attempt = 0; attempt < 2; attempt++) {
      const text = await this.chat(settings.siliconflowBaseUrl, settings.siliconflowApiKey, payload);
      lastText = text;
      const parsed = extractJson(text);
      if (parsed) return applyHeuristics(ctx, normalizeVerdict(parsed));
    }
    return {
      relevant: false,
      authenticity: 0,
      verdict: 'suspicious',
      isRumor: false,
      reason: `AI 输出无法解析：${lastText.slice(0, 40)}`,
      summary: '',
      category: '其他',
      sentiment: 'neutral',
    };
  }

  private async chat(baseUrl: string, apiKey: string, payload: unknown): Promise<string> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45_000);
    try {
      const res = await this.fetchImpl(`${baseUrl.replace(/\/+$/, '')}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      const bodyText = await res.text();
      if (!res.ok) {
        throw new Error(`硅基流动请求失败 (${res.status})：${bodyText.slice(0, 200)}`);
      }
      const json = JSON.parse(bodyText) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      return json.choices?.[0]?.message?.content ?? '';
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') throw new Error('硅基流动请求超时');
      throw new Error(errorMessage(err));
    } finally {
      clearTimeout(timer);
    }
  }

  async testConnection(): Promise<{ ok: boolean; model: string; reply?: string; error?: string }> {
    if (this.config.mockAi) return { ok: true, model: 'mock-rule', reply: '模拟模式已启用' };
    const settings = getAppSettings(this.db, this.config);
    if (!settings.siliconflowApiKey) return { ok: false, model: settings.siliconflowModel, error: '未配置 API Key' };
    try {
      const reply = await this.chat(settings.siliconflowBaseUrl, settings.siliconflowApiKey, {
        model: settings.siliconflowModel,
        messages: [{ role: 'user', content: '请只回复：连通正常' }],
        temperature: 0,
        max_tokens: 16,
        stream: false,
      });
      return { ok: true, model: settings.siliconflowModel, reply: reply.trim() };
    } catch (err) {
      return { ok: false, model: settings.siliconflowModel, error: errorMessage(err) };
    }
  }

  private mockJudge(ctx: JudgeContext): FilterVerdict {
    const haystack = `${ctx.item.title} ${ctx.item.summary ?? ''}`.toLowerCase();
    const matched = ctx.keywords.some((k) => haystack.includes(k.toLowerCase()));
    if (!matched) {
      return {
        relevant: false,
        authenticity: 0,
        verdict: 'irrelevant',
        isRumor: false,
        reason: '模拟模式：未命中关键词',
        summary: '',
        category: '其他',
        sentiment: 'neutral',
      };
    }
    const authenticity = ctx.crossSources > 1 ? 88 : 76;
    return {
      relevant: true,
      authenticity,
      verdict: 'real',
      isRumor: false,
      reason: '模拟模式：标题命中关键词',
      summary: ctx.item.title.slice(0, 70),
      category: '其他',
      sentiment: 'neutral',
    };
  }
}

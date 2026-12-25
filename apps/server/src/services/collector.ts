import type { DatabaseSync } from 'node:sqlite';
import type { Config } from '../config.js';
import type { ToolCaller } from '../mcp/manager.js';
import type { AiFilter, ItemRecord, NotificationRecord, NotifyChannel, RawItem } from '../types.js';
import { errorMessage, mapWithConcurrency, nowIso } from '../utils.js';
import type { EventBus, Notifier } from './notifier.js';
import { isSimilarTitle, itemHash, matchKeyword, titleSimilarity } from './text.js';

export type AiFilterWithStatus = AiFilter & {
  isConfigured?: () => boolean;
};

export interface CollectParams {
  scope: 'monitor' | 'schedule' | 'manual';
  scopeId?: number;
  scopeName?: string;
  keywords: string[];
  sources: string[];
  useWebSearch: boolean;
  minAuthenticity: number;
  notifyChannels?: NotifyChannel[];
  digest?: boolean;
  maxCandidates?: number;
}

export interface CollectSummary {
  runId: number;
  status: 'done' | 'failed';
  collected: number;
  candidates: number;
  judged: number;
  matched: number;
  credible: number;
  notifications: number;
  errors: string[];
  items: ItemRecord[];
  startedAt: string;
  finishedAt: string;
}

interface Candidate extends RawItem {
  matchedKeyword: string;
  crossSources: number;
  relatedTitles: string[];
}

const MAX_KEYWORDS_FOR_SEARCH = 3;
const SEARCH_LIMIT_PER_KEYWORD = 10;
const FIRECRAWL_LIMIT_PER_KEYWORD = 5;

export class Collector {
  constructor(
    private readonly db: DatabaseSync,
    private readonly config: Config,
    private readonly mcp: ToolCaller,
    private readonly ai: AiFilterWithStatus,
    private readonly notifier: Notifier,
    private readonly bus: EventBus,
  ) {}

  async collect(params: CollectParams): Promise<CollectSummary> {
    const startedAt = nowIso();
    const keywords = params.keywords.map((k) => k.trim()).filter(Boolean);
    if (!keywords.length) throw new Error('至少需要提供一个关键词');

    const runRow = this.db
      .prepare('INSERT INTO runs (type, ref_id, ref_name, status, started_at) VALUES (?, ?, ?, ?, ?)')
      .run(params.scope, params.scopeId ?? null, params.scopeName ?? null, 'running', startedAt);
    const runId = Number(runRow.lastInsertRowid);
    const errors: string[] = [];
    const raw: RawItem[] = [];

    // 1) 通过 MCP 获取榜单/资讯
    for (const source of params.sources) {
      try {
        const res = await this.mcp.call('hotspot', 'get_hot_list', { source });
        const list: any[] = Array.isArray(res?.items) ? res.items : [];
        for (const it of list) {
          if (!it?.title) continue;
          raw.push({
            title: String(it.title),
            url: String(it.url ?? ''),
            source,
            sourceName: String(it.sourceName ?? source),
            summary: it.summary ? String(it.summary) : undefined,
            publishedAt: it.publishedAt ? String(it.publishedAt) : undefined,
            heat: typeof it.heat === 'number' ? it.heat : Number(it.heat) || undefined,
            category: it.category ? String(it.category) : undefined,
            author: it.author ? String(it.author) : undefined,
          });
        }
      } catch (err) {
        errors.push(`采集源「${source}」失败：${errorMessage(err)}`);
      }
    }

    // 2) 通过 MCP 做关键词新闻搜索（Google 新闻 + 可选 Firecrawl）
    if (params.useWebSearch) {
      for (const keyword of keywords.slice(0, MAX_KEYWORDS_FOR_SEARCH)) {
        try {
          const res = await this.mcp.call('hotspot', 'search_news', {
            query: keyword,
            limit: SEARCH_LIMIT_PER_KEYWORD,
          });
          const list: any[] = Array.isArray(res?.items) ? res.items : [];
          for (const it of list) {
            if (!it?.title) continue;
            raw.push({
              title: String(it.title),
              url: String(it.url ?? ''),
              source: 'google_news',
              sourceName: String(it.sourceName || 'Google 新闻'),
              summary: it.summary ? String(it.summary) : undefined,
              publishedAt: it.publishedAt ? String(it.publishedAt) : undefined,
              author: it.author ? String(it.author) : undefined,
              fromWebSearch: true,
            });
          }
        } catch (err) {
          errors.push(`关键词「${keyword}」新闻搜索失败：${errorMessage(err)}`);
        }

        if (this.mcp.isAvailable?.('firecrawl')) {
          try {
            const res = await this.mcp.call('firecrawl', 'firecrawl_search', {
              query: `${keyword} 最新消息`,
              limit: FIRECRAWL_LIMIT_PER_KEYWORD,
              sources: ['news'],
            });
            const list: any[] = res?.data?.news ?? res?.data?.web ?? [];
            for (const it of list) {
              if (!it?.title || !it?.url) continue;
              let sourceName = String(it.source || '');
              if (!sourceName || sourceName.toLowerCase() === 'news' || sourceName.toLowerCase() === 'web') {
                try {
                  sourceName = new URL(String(it.url)).hostname.replace(/^www\./, '');
                } catch {
                  sourceName = 'Firecrawl 搜索';
                }
              }
              raw.push({
                title: String(it.title),
                url: String(it.url),
                source: 'firecrawl',
                sourceName,
                summary: it.description ? String(it.description) : it.snippet ? String(it.snippet) : undefined,
                publishedAt: it.date ? String(it.date) : undefined,
                fromWebSearch: true,
              });
            }
          } catch (err) {
            errors.push(`关键词「${keyword}」Firecrawl 搜索失败：${errorMessage(err)}`);
          }
        }
      }
    }

    // 3) 关键词预筛 + 交叉信源统计
    const prefiltered = this.prefilter(raw, keywords);
    const candidates = this.dedupeCandidates(prefiltered).slice(
      0,
      params.maxCandidates ?? this.config.maxCandidates,
    );

    // 4) 已入库去重（跨轮次）
    const fresh = this.filterAlreadyStored(params.scope, params.scopeId ?? 0, candidates);

    // 5) 大模型真伪鉴别
    let judged = 0;
    let matched = 0;
    let credible = 0;
    let notificationCount = 0;
    const storedItems: ItemRecord[] = [];
    const notifyEnabled = params.scope !== 'manual' || (params.notifyChannels?.length ?? 0) > 0;
    const channels: NotifyChannel[] = notifyEnabled
      ? (params.notifyChannels?.length ? params.notifyChannels : ['inapp'])
      : [];

    if (fresh.length && this.ai.isConfigured && !this.ai.isConfigured()) {
      const message = '未配置硅基流动 API Key，无法进行真伪鉴别';
      errors.push(message);
      this.finishRun(runId, 'failed', {
        startedAt,
        collected: raw.length,
        candidates: candidates.length,
        judged: 0,
        matched: 0,
        credible: 0,
        notifications: 0,
        error: message,
        errors,
      });
      throw new Error(message);
    }

    const results = await mapWithConcurrency(fresh, this.config.aiConcurrency, async (cand) => {
      try {
        const verdict = await this.ai.judge({
          keywords,
          item: cand,
          crossSources: cand.crossSources,
          relatedTitles: cand.relatedTitles,
        });
        return { cand, verdict };
      } catch (err) {
        errors.push(`AI 鉴别「${cand.title.slice(0, 30)}」失败：${errorMessage(err)}`);
        return { cand, verdict: undefined };
      }
    });

    for (const { cand, verdict } of results) {
      if (!verdict) continue;
      judged++;
      if (!verdict.relevant) continue;
      matched++;
      const hash = itemHash(cand.title, cand.url);
      const insert = this.db
        .prepare(
          `INSERT OR IGNORE INTO items
            (scope, scope_id, title, url, source, source_name, summary, published_at, collected_at, heat, keyword, run_id,
             relevant, authenticity, verdict, is_rumor, reason, ai_summary, category, sentiment, cross_sources, dedupe_hash, notified)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
        )
        .run(
          params.scope,
          params.scopeId ?? 0,
          cand.title,
          cand.url,
          cand.source,
          cand.sourceName,
          cand.summary ?? null,
          cand.publishedAt ?? null,
          nowIso(),
          cand.heat ?? null,
          cand.matchedKeyword,
          runId,
          verdict.authenticity,
          verdict.verdict,
          verdict.isRumor ? 1 : 0,
          verdict.reason,
          verdict.summary || cand.summary || null,
          verdict.category,
          verdict.sentiment,
          cand.crossSources,
          hash,
        );
      if (Number(insert.changes) === 0) continue;
      const itemId = Number(insert.lastInsertRowid);
      const isCredible =
        verdict.authenticity >= params.minAuthenticity && verdict.verdict === 'real' && !verdict.isRumor;

      let notified = 0;
      if (isCredible && notifyEnabled && channels.length) {
        const record = await this.notifier.notify({
          title: `热点命中：${cand.matchedKeyword} · 可信度 ${verdict.authenticity}`,
          body: this.buildItemBody(cand, verdict.authenticity, verdict.reason, verdict.summary),
          level: 'success',
          channels,
          itemId,
          runId,
          monitorId: params.scope === 'monitor' ? params.scopeId : undefined,
          scheduleId: params.scope === 'schedule' ? params.scopeId : undefined,
          url: cand.url,
          meta: { keyword: cand.matchedKeyword, source: cand.sourceName },
        });
        notificationCount++;
        notified = record ? 1 : 0;
        if (notified) this.db.prepare('UPDATE items SET notified = 1 WHERE id = ?').run(itemId);
      }
      if (isCredible) credible++;

      const row = this.db.prepare('SELECT * FROM items WHERE id = ?').get(itemId) as unknown as ItemRecord;
      storedItems.push(row);
    }

    if (params.digest && notifyEnabled && channels.length && notificationCount > 0) {
      const top = storedItems
        .filter((it) => it.authenticity >= params.minAuthenticity && it.verdict === 'real' && !it.is_rumor)
        .sort((a, b) => b.authenticity - a.authenticity)
        .slice(0, 6);
      if (top.length) {
        const body = top
          .map((it, i) => `${i + 1}. ${it.title}（${it.source_name}｜可信度 ${it.authenticity}）`)
          .join('\n');
        await this.notifier.notify({
          title: `定时任务「${params.scopeName ?? '未命名'}」完成：发现 ${top.length} 条可信热点`,
          body,
          level: 'info',
          channels,
          runId,
          scheduleId: params.scope === 'schedule' ? params.scopeId : undefined,
          meta: { digest: true, keywords },
        });
        notificationCount++;
      }
    }

    const summary: CollectSummary = {
      runId,
      status: 'done',
      collected: raw.length,
      candidates: candidates.length,
      judged,
      matched,
      credible,
      notifications: notificationCount,
      errors,
      items: storedItems,
      startedAt,
      finishedAt: nowIso(),
    };
    this.finishRun(runId, 'done', {
      startedAt,
      collected: raw.length,
      candidates: candidates.length,
      judged,
      matched,
      credible,
      notifications: notificationCount,
      error: errors.length ? errors.slice(0, 5).join('; ') : undefined,
      errors,
    });
    this.bus.emit('run', { ...summary, scope: params.scope, scopeId: params.scopeId ?? null });
    return summary;
  }

  private buildItemBody(cand: Candidate, authenticity: number, reason: string, aiSummary: string): string {
    const lines = [cand.title];
    if (aiSummary) lines.push(aiSummary);
    lines.push(
      `来源：${cand.sourceName}${cand.crossSources > 1 ? `（${cand.crossSources} 个信源交叉印证）` : ''}｜可信度：${authenticity}`,
    );
    if (reason) lines.push(`判断依据：${reason}`);
    return lines.join('\n');
  }

  private prefilter(raw: RawItem[], keywords: string[]): Candidate[] {
    const result: Candidate[] = [];
    for (const item of raw) {
      const haystack = `${item.title} ${item.summary ?? ''}`;
      const hit = matchKeyword(haystack, keywords);
      if (!hit && !item.fromWebSearch) continue;
      const matchedKeyword = hit ?? keywords[0];
      let crossSources = 1;
      const related: string[] = [];
      if (item.fromWebSearch || hit) {
        const sources = new Set<string>([item.source + '|' + item.sourceName]);
        for (const other of raw) {
          if (other === item) continue;
          const sim = titleSimilarity(item.title, other.title);
          if (sim >= 0.5) {
            sources.add(other.source + '|' + other.sourceName);
            if (sources.size > 1 && related.length < 3 && other.title !== item.title) {
              related.push(`[${other.sourceName}] ${other.title}`);
            }
          }
        }
        crossSources = sources.size;
      }
      result.push({ ...item, matchedKeyword, crossSources, relatedTitles: related });
    }
    return result;
  }

  private dedupeCandidates(candidates: Candidate[]): Candidate[] {
    const kept: Candidate[] = [];
    const seenUrls = new Set<string>();
    for (const cand of candidates) {
      if (cand.url && seenUrls.has(cand.url)) continue;
      if (kept.some((k) => titleSimilarity(k.title, cand.title) >= 0.65)) continue;
      if (cand.url) seenUrls.add(cand.url);
      kept.push(cand);
    }
    return kept;
  }

  private filterAlreadyStored(scope: string, scopeId: number, candidates: Candidate[]): Candidate[] {
    const recent = this.db
      .prepare('SELECT title, dedupe_hash FROM items WHERE scope = ? AND scope_id = ? ORDER BY id DESC LIMIT 300')
      .all(scope, scopeId) as Array<{ title: string; dedupe_hash: string }>;
    const hashes = new Set(recent.map((r) => r.dedupe_hash));
    return candidates.filter((cand) => {
      const hash = itemHash(cand.title, cand.url);
      if (hashes.has(hash)) return false;
      if (recent.some((r) => isSimilarTitle(r.title, cand.title))) return false;
      return true;
    });
  }

  private finishRun(
    runId: number,
    status: 'done' | 'failed',
    stats: {
      startedAt: string;
      collected: number;
      candidates: number;
      judged: number;
      matched: number;
      credible: number;
      notifications: number;
      error?: string;
      errors: string[];
    },
  ): void {
    const finishedAt = nowIso();
    this.db
      .prepare(
        `UPDATE runs SET status = ?, finished_at = ?, collected = ?, candidates = ?, judged = ?, matched = ?, credible = ?,
           notifications = ?, error = ?, detail = ? WHERE id = ?`,
      )
      .run(
        status,
        finishedAt,
        stats.collected,
        stats.candidates,
        stats.judged,
        stats.matched,
        stats.credible,
        stats.notifications,
        stats.error ?? null,
        JSON.stringify({ errors: stats.errors, durationMs: new Date(finishedAt).getTime() - new Date(stats.startedAt).getTime() }),
        runId,
      );
  }
}

export type { NotificationRecord };

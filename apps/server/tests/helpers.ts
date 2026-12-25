import type { DatabaseSync } from 'node:sqlite';
import type { Config } from '../src/config.js';
import { loadConfig } from '../src/config.js';
import { openDb } from '../src/db.js';
import type { ToolCaller, McpServerName } from '../src/mcp/manager.js';
import type { AiFilter, FilterVerdict, JudgeContext, RawItem } from '../src/types.js';

export function testConfig(overrides: Partial<Config> = {}): Config {
  return loadConfig({
    dataDir: ':memory:',
    dbFile: ':memory:',
    siliconflowApiKey: 'test-key',
    firecrawlApiKey: '',
    mockAi: false,
    ...overrides,
  });
}

export function testDb(): DatabaseSync {
  return openDb(':memory:');
}

export interface FakeMcpData {
  hotLists: Record<string, RawItem[]>;
  searchResults: Record<string, RawItem[]>;
  firecrawlResults?: Record<string, RawItem[]>;
  failSources?: string[];
}

export class FakeMcp implements ToolCaller {
  calls: Array<{ server: McpServerName; tool: string; args: Record<string, unknown> }> = [];

  constructor(private readonly data: FakeMcpData) {}

  isAvailable(server: McpServerName): boolean {
    return server === 'hotspot' || Boolean(this.data.firecrawlResults);
  }

  async call(server: McpServerName, tool: string, args: Record<string, unknown>): Promise<any> {
    this.calls.push({ server, tool, args });
    if (server === 'hotspot' && tool === 'get_hot_list') {
      const source = String(args.source);
      if (this.data.failSources?.includes(source)) throw new Error(`模拟源失败: ${source}`);
      return { source, items: this.data.hotLists[source] ?? [] };
    }
    if (server === 'hotspot' && tool === 'search_news') {
      return { query: args.query, items: this.data.searchResults[String(args.query)] ?? [] };
    }
    if (server === 'firecrawl' && tool === 'firecrawl_search') {
      return { data: { news: this.data.firecrawlResults?.[String(args.query)] ?? [] } };
    }
    throw new Error(`未预期的 MCP 调用: ${server}/${tool}`);
  }

  async close(): Promise<void> {}
}

export type JudgeFn = (ctx: JudgeContext) => Promise<FilterVerdict> | FilterVerdict;

export class FakeAi implements AiFilter {
  constructor(
    private readonly judgeFn: JudgeFn,
    private readonly configured = true,
  ) {}

  isConfigured(): boolean {
    return this.configured;
  }

  status() {
    return { configured: this.configured, model: 'fake-model', mock: true };
  }

  async judge(ctx: JudgeContext): Promise<FilterVerdict> {
    return this.judgeFn(ctx);
  }
}

export function credibleVerdict(overrides: Partial<FilterVerdict> = {}): FilterVerdict {
  return {
    relevant: true,
    authenticity: 88,
    verdict: 'real',
    isRumor: false,
    reason: '主流媒体多信源报道',
    summary: '事件概述',
    category: '游戏',
    sentiment: 'neutral',
    ...overrides,
  };
}

export function notCredibleVerdict(overrides: Partial<FilterVerdict> = {}): FilterVerdict {
  return credibleVerdict({
    authenticity: 50,
    verdict: 'suspicious',
    isRumor: true,
    reason: '自媒体标题党，无交叉印证',
    ...overrides,
  });
}

export function makeItem(overrides: Partial<RawItem> = {}): RawItem {
  return {
    title: '测试标题',
    url: 'https://example.com/news/1',
    source: 'weibo',
    sourceName: '微博热搜',
    ...overrides,
  };
}

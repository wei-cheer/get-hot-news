#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { getHotList, listSources, searchNews } from './sources/index.js';
import { fetchPage } from './sources/page.js';

const server = new McpServer({
  name: 'hotpulse-hotspot',
  version: '1.0.0',
});

function ok(data: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }] };
}

function fail(err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  return { isError: true, content: [{ type: 'text' as const, text: JSON.stringify({ error: message }) }] };
}

server.tool('list_sources', '列出所有可用的热点源（热搜榜、游戏/科技新闻、关键词新闻搜索）', {}, async () => {
  return ok({ sources: listSources() });
});

server.tool(
  'get_hot_list',
  '获取指定热点源的最新榜单或资讯列表。source 取值见 list_sources。',
  { source: z.string().describe('热点源 ID，例如 weibo、baidu、bilibili、gcores、gamersky、3dm、ithome') },
  async ({ source }) => {
    try {
      const items = await getHotList(source);
      return ok({ source, count: items.length, items });
    } catch (err) {
      return fail(err);
    }
  },
);

server.tool(
  'search_news',
  '按关键词搜索全网新闻，返回标题、链接、来源与发布时间，用于发现与监测指定关键词的最新动态。',
  {
    query: z.string().min(1).describe('搜索关键词'),
    limit: z.number().int().min(1).max(50).optional().describe('返回条数，默认 20'),
  },
  async ({ query, limit }) => {
    try {
      const items = await searchNews(query, limit ?? 20);
      return ok({ query, count: items.length, items });
    } catch (err) {
      return fail(err);
    }
  },
);

server.tool(
  'fetch_page',
  '抓取指定网页正文文本，用于核实新闻内容真伪。',
  {
    url: z.string().url().describe('网页地址'),
    maxLength: z.number().int().min(500).max(20000).optional().describe('最大返回字符数，默认 4000'),
  },
  async ({ url, maxLength }) => {
    try {
      return ok(await fetchPage(url, maxLength ?? 4000));
    } catch (err) {
      return fail(err);
    }
  },
);

const transport = new StdioServerTransport();
await server.connect(transport);
console.error('[hotpulse-mcp-hotspot] MCP server ready on stdio');

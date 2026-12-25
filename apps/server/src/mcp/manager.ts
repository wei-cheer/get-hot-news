import type { DatabaseSync } from 'node:sqlite';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import type { Config } from '../config.js';
import { getAppSettings } from '../settings.js';
import { errorMessage } from '../utils.js';

export type McpServerName = 'hotspot' | 'firecrawl';

function cleanEnv(extra: Record<string, string> = {}): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined) env[key] = value;
  }
  return { ...env, ...extra };
}

export interface ToolCaller {
  call(server: McpServerName, tool: string, args: Record<string, unknown>): Promise<any>;
  isAvailable?(server: McpServerName): boolean;
  close(): Promise<void>;
}

export class McpManager implements ToolCaller {
  private clients = new Map<McpServerName, Promise<Client>>();

  constructor(
    private readonly db: DatabaseSync,
    private readonly config: Config,
  ) {}

  isAvailable(server: McpServerName): boolean {
    if (server === 'hotspot') return true;
    return Boolean(getAppSettings(this.db, this.config).firecrawlApiKey);
  }

  private async createClient(server: McpServerName): Promise<Client> {
    let transport: StdioClientTransport;
    if (server === 'hotspot') {
      transport = new StdioClientTransport({
        command: process.execPath,
        args: [this.config.mcpServerEntry],
        env: cleanEnv(),
        stderr: 'pipe',
      });
    } else {
      const key = getAppSettings(this.db, this.config).firecrawlApiKey;
      if (!key) throw new Error('未配置 Firecrawl API Key');
      transport = new StdioClientTransport({
        command: process.platform === 'win32' ? 'npx.cmd' : 'npx',
        args: ['-y', 'firecrawl-mcp'],
        env: cleanEnv({ FIRECRAWL_API_KEY: key }),
        stderr: 'pipe',
      });
    }
    const client = new Client({ name: 'hotpulse-server', version: '1.0.0' });
    await client.connect(transport);
    return client;
  }

  private getClient(server: McpServerName): Promise<Client> {
    let pending = this.clients.get(server);
    if (!pending) {
      pending = this.createClient(server).catch((err) => {
        this.clients.delete(server);
        throw err;
      });
      this.clients.set(server, pending);
    }
    return pending;
  }

  async call(server: McpServerName, tool: string, args: Record<string, unknown>): Promise<any> {
    let lastError: unknown;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const client = await this.getClient(server);
        const result = await Promise.race([
          client.callTool({ name: tool, arguments: args }),
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`MCP 调用超时: ${server}/${tool}`)), 45_000)),
        ]);
        const content = (result as { content?: Array<{ type: string; text?: string }> }).content ?? [];
        const text = content.find((c) => c.type === 'text')?.text ?? '';
        if ((result as { isError?: boolean }).isError) {
          throw new Error(text || `MCP 工具返回错误: ${server}/${tool}`);
        }
        try {
          return JSON.parse(text);
        } catch {
          return text;
        }
      } catch (err) {
        lastError = err;
        await this.reset(server);
      }
    }
    throw new Error(`MCP 调用失败 ${server}/${tool}: ${errorMessage(lastError)}`);
  }

  async reset(server: McpServerName): Promise<void> {
    const pending = this.clients.get(server);
    this.clients.delete(server);
    if (!pending) return;
    try {
      const client = await pending;
      await client.close();
    } catch {
      // ignore cleanup errors
    }
  }

  async close(): Promise<void> {
    await Promise.all([this.reset('hotspot'), this.reset('firecrawl')]);
  }
}

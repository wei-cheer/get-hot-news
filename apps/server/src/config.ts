import path from 'node:path';
import fs from 'node:fs';
import dotenv from 'dotenv';

export const ROOT_DIR = path.resolve(import.meta.dirname, '../../..');

dotenv.config({ path: path.join(ROOT_DIR, '.env') });

export interface Config {
  port: number;
  dataDir: string;
  dbFile: string;
  mcpServerEntry: string;
  webDist: string;
  siliconflowApiKey: string;
  siliconflowModel: string;
  siliconflowBaseUrl: string;
  firecrawlApiKey: string;
  mockAi: boolean;
  maxCandidates: number;
  aiConcurrency: number;
}

export function loadConfig(overrides: Partial<Config> = {}): Config {
  const dataDir = overrides.dataDir ?? process.env.DATA_DIR ?? path.join(ROOT_DIR, 'data');
  const config: Config = {
    port: Number(process.env.PORT ?? 8787),
    dataDir,
    dbFile: path.join(dataDir, 'hotpulse.db'),
    mcpServerEntry: path.join(ROOT_DIR, 'packages', 'mcp-hotspot', 'dist', 'index.js'),
    webDist: path.join(ROOT_DIR, 'apps', 'web', 'dist'),
    siliconflowApiKey: process.env.SILICONFLOW_API_KEY ?? '',
    siliconflowModel: process.env.SILICONFLOW_MODEL ?? 'Qwen/Qwen2.5-7B-Instruct',
    siliconflowBaseUrl: process.env.SILICONFLOW_BASE_URL ?? 'https://api.siliconflow.cn/v1',
    firecrawlApiKey: process.env.FIRECRAWL_API_KEY ?? '',
    mockAi: process.env.HOTPULSE_MOCK_AI === '1',
    maxCandidates: Number(process.env.HOTPULSE_MAX_CANDIDATES ?? 24),
    aiConcurrency: Number(process.env.HOTPULSE_AI_CONCURRENCY ?? 5),
    ...overrides,
  };
  if (!overrides.dbFile) config.dbFile = path.join(config.dataDir, 'hotpulse.db');
  return config;
}

export function ensureDataDir(config: Config): void {
  fs.mkdirSync(config.dataDir, { recursive: true });
}

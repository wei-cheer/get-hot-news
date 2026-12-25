import { createApp } from './app.js';
import { ensureDataDir, loadConfig } from './config.js';
import type { AppContext } from './context.js';
import { openDb } from './db.js';
import { McpManager } from './mcp/manager.js';
import { SiliconFlowFilter } from './services/ai-filter.js';
import { Collector } from './services/collector.js';
import { EventBus, Notifier } from './services/notifier.js';
import { SchedulerService } from './services/scheduler.js';

const config = loadConfig();
ensureDataDir(config);
const db = openDb(config.dbFile);
const bus = new EventBus();
const mcp = new McpManager(db, config);
const ai = new SiliconFlowFilter(db, config);
const notifier = new Notifier(db, bus, config);
const collector = new Collector(db, config, mcp, ai, notifier, bus);
const scheduler = new SchedulerService(db, collector);

const ctx: AppContext = { db, config, bus, mcp, ai, notifier, collector, scheduler };
const app = createApp(ctx);

const server = app.listen(config.port, () => {
  const aiStatus = ai.status();
  console.log(`HotPulse 热点雷达服务已启动：http://localhost:${config.port}`);
  console.log(`- 数据库：${config.dbFile}`);
  console.log(`- AI 鉴别：${aiStatus.mock ? '模拟模式' : aiStatus.configured ? `已配置（${aiStatus.model}）` : '未配置（请在设置页填写硅基流动 Key）'}`);
  console.log(`- Firecrawl 搜索：${mcp.isAvailable('firecrawl') ? '已启用' : '未配置'}`);
});

scheduler.start();

const shutdown = async () => {
  scheduler.stop();
  await mcp.close();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
};
process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());

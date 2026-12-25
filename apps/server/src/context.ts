import type { DatabaseSync } from 'node:sqlite';
import type { Config } from './config.js';
import type { McpManager } from './mcp/manager.js';
import type { SiliconFlowFilter } from './services/ai-filter.js';
import type { Collector } from './services/collector.js';
import type { EventBus, Notifier } from './services/notifier.js';
import type { SchedulerService } from './services/scheduler.js';

export interface AppContext {
  db: DatabaseSync;
  config: Config;
  bus: EventBus;
  mcp: McpManager;
  ai: SiliconFlowFilter;
  notifier: Notifier;
  collector: Collector;
  scheduler: SchedulerService;
}

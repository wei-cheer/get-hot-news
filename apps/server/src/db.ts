import { DatabaseSync } from 'node:sqlite';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS monitors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  keywords TEXT NOT NULL,
  sources TEXT NOT NULL DEFAULT '[]',
  use_web_search INTEGER NOT NULL DEFAULT 1,
  interval_minutes INTEGER NOT NULL DEFAULT 30,
  min_authenticity INTEGER NOT NULL DEFAULT 60,
  notify_channels TEXT NOT NULL DEFAULT '["inapp","webhook","email"]',
  enabled INTEGER NOT NULL DEFAULT 1,
  last_checked_at TEXT,
  next_check_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS schedules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  keywords TEXT NOT NULL,
  sources TEXT NOT NULL DEFAULT '[]',
  use_web_search INTEGER NOT NULL DEFAULT 1,
  cron TEXT NOT NULL,
  min_authenticity INTEGER NOT NULL DEFAULT 60,
  notify_channels TEXT NOT NULL DEFAULT '["inapp","webhook","email"]',
  enabled INTEGER NOT NULL DEFAULT 1,
  last_run_at TEXT,
  next_run_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL,
  ref_id INTEGER,
  ref_name TEXT,
  status TEXT NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  collected INTEGER NOT NULL DEFAULT 0,
  candidates INTEGER NOT NULL DEFAULT 0,
  judged INTEGER NOT NULL DEFAULT 0,
  matched INTEGER NOT NULL DEFAULT 0,
  credible INTEGER NOT NULL DEFAULT 0,
  notifications INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  detail TEXT
);

CREATE TABLE IF NOT EXISTS items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  scope TEXT NOT NULL,
  scope_id INTEGER NOT NULL DEFAULT 0,
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  source TEXT NOT NULL,
  source_name TEXT NOT NULL,
  summary TEXT,
  published_at TEXT,
  collected_at TEXT NOT NULL,
  heat INTEGER,
  keyword TEXT,
  run_id INTEGER,
  relevant INTEGER NOT NULL DEFAULT 0,
  authenticity INTEGER NOT NULL DEFAULT 0,
  verdict TEXT,
  is_rumor INTEGER NOT NULL DEFAULT 0,
  reason TEXT,
  ai_summary TEXT,
  category TEXT,
  sentiment TEXT,
  cross_sources INTEGER NOT NULL DEFAULT 1,
  dedupe_hash TEXT NOT NULL,
  notified INTEGER NOT NULL DEFAULT 0,
  UNIQUE(scope, scope_id, dedupe_hash)
);
CREATE INDEX IF NOT EXISTS idx_items_scope ON items(scope, scope_id, collected_at);
CREATE INDEX IF NOT EXISTS idx_items_collected ON items(collected_at);
CREATE INDEX IF NOT EXISTS idx_items_verdict ON items(verdict);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  level TEXT NOT NULL DEFAULT 'info',
  channels TEXT NOT NULL DEFAULT '[]',
  item_id INTEGER,
  run_id INTEGER,
  monitor_id INTEGER,
  schedule_id INTEGER,
  read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  meta TEXT
);
CREATE INDEX IF NOT EXISTS idx_notifications_created ON notifications(created_at);
`;

export function openDb(file: string): DatabaseSync {
  const db = new DatabaseSync(file);
  if (file !== ':memory:') {
    try {
      db.exec('PRAGMA journal_mode = WAL;');
    } catch {
      // some filesystems do not support WAL
    }
  }
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);
  return db;
}

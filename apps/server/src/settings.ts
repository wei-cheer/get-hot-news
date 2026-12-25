import type { DatabaseSync } from 'node:sqlite';
import type { Config } from './config.js';
import { nowIso, safeJson } from './utils.js';

export interface AppSettings {
  siliconflowApiKey: string;
  siliconflowModel: string;
  siliconflowBaseUrl: string;
  firecrawlApiKey: string;
  notifyWebhookUrl: string;
  notifyWebhookType: 'auto' | 'dingtalk' | 'feishu' | 'wecom' | 'serverchan' | 'generic';
  notifyEmailEnabled: boolean;
  notifyEmailProvider: 'qq' | '163' | 'gmail' | 'custom';
  notifyEmailUser: string;
  notifyEmailPass: string;
  notifyEmailTo: string;
  notifyEmailHost: string;
  notifyEmailPort: number;
}

const SETTING_KEYS: Record<keyof AppSettings, string> = {
  siliconflowApiKey: 'siliconflow_api_key',
  siliconflowModel: 'siliconflow_model',
  siliconflowBaseUrl: 'siliconflow_base_url',
  firecrawlApiKey: 'firecrawl_api_key',
  notifyWebhookUrl: 'notify_webhook_url',
  notifyWebhookType: 'notify_webhook_type',
  notifyEmailEnabled: 'notify_email_enabled',
  notifyEmailProvider: 'notify_email_provider',
  notifyEmailUser: 'notify_email_user',
  notifyEmailPass: 'notify_email_pass',
  notifyEmailTo: 'notify_email_to',
  notifyEmailHost: 'notify_email_host',
  notifyEmailPort: 'notify_email_port',
};

export function getSettingRaw(db: DatabaseSync, key: string): string | undefined {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined;
  return row?.value;
}

export function setSettingRaw(db: DatabaseSync, key: string, value: string): void {
  db.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  ).run(key, value, nowIso());
}

export function getAppSettings(db: DatabaseSync, config: Config): AppSettings {
  const defaults: AppSettings = {
    siliconflowApiKey: config.siliconflowApiKey,
    siliconflowModel: config.siliconflowModel,
    siliconflowBaseUrl: config.siliconflowBaseUrl,
    firecrawlApiKey: config.firecrawlApiKey,
    notifyWebhookUrl: '',
    notifyWebhookType: 'auto',
    notifyEmailEnabled: false,
    notifyEmailProvider: 'qq',
    notifyEmailUser: '',
    notifyEmailPass: '',
    notifyEmailTo: '',
    notifyEmailHost: '',
    notifyEmailPort: 465,
  };
  const result = { ...defaults };
  for (const [field, key] of Object.entries(SETTING_KEYS) as Array<[keyof AppSettings, string]>) {
    const raw = getSettingRaw(db, key);
    if (raw === undefined) continue;
    (result as Record<string, unknown>)[field] = safeJson(raw, raw);
  }
  return result;
}

export function updateAppSettings(db: DatabaseSync, patch: Record<string, unknown>, config: Config): AppSettings {
  const allowed = new Set(Object.keys(SETTING_KEYS));
  for (const [field, value] of Object.entries(patch)) {
    if (!allowed.has(field) || value === undefined) continue;
    const key = SETTING_KEYS[field as keyof AppSettings];
    setSettingRaw(db, key, JSON.stringify(value));
  }
  return getAppSettings(db, config);
}

export function maskSecret(secret: string): string {
  if (!secret) return '';
  if (secret.length <= 8) return '****';
  return `${secret.slice(0, 4)}****${secret.slice(-4)}`;
}

export function publicSettings(settings: AppSettings) {
  const {
    siliconflowApiKey,
    firecrawlApiKey,
    notifyEmailPass,
    ...rest
  } = settings;
  return {
    ...rest,
    siliconflowApiKey: '',
    siliconflowApiKeySet: Boolean(siliconflowApiKey),
    siliconflowApiKeyMask: maskSecret(siliconflowApiKey),
    firecrawlApiKey: '',
    firecrawlApiKeySet: Boolean(firecrawlApiKey),
    firecrawlApiKeyMask: maskSecret(firecrawlApiKey),
    notifyEmailPass: '',
    notifyEmailPassSet: Boolean(notifyEmailPass),
  };
}

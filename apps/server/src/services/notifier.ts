import { EventEmitter } from 'node:events';
import type { DatabaseSync } from 'node:sqlite';
import nodemailer from 'nodemailer';
import type { Config } from '../config.js';
import { getAppSettings, type AppSettings } from '../settings.js';
import type { NotificationRecord, NotifyChannel } from '../types.js';
import { errorMessage, nowIso } from '../utils.js';

export class EventBus extends EventEmitter {
  constructor() {
    super();
    this.setMaxListeners(100);
  }
}

export interface NotifyPayload {
  title: string;
  body: string;
  level?: 'info' | 'success' | 'warning' | 'danger';
  channels?: NotifyChannel[];
  itemId?: number;
  runId?: number;
  monitorId?: number;
  scheduleId?: number;
  url?: string;
  meta?: Record<string, unknown>;
}

export interface DeliveryResult {
  channel: string;
  ok: boolean;
  error?: string;
}

export const EMAIL_PRESETS: Record<string, { host: string; port: number }> = {
  qq: { host: 'smtp.qq.com', port: 465 },
  '163': { host: 'smtp.163.com', port: 465 },
  gmail: { host: 'smtp.gmail.com', port: 465 },
};

export function detectWebhookType(url: string, configured: string): string {
  if (configured && configured !== 'auto') return configured;
  const lower = url.toLowerCase();
  if (lower.includes('dingtalk')) return 'dingtalk';
  if (lower.includes('feishu') || lower.includes('larksuite')) return 'feishu';
  if (lower.includes('qyapi.weixin.qq.com')) return 'wecom';
  if (lower.includes('sctapi.ftqq.com') || lower.includes('sc.ftqq.com') || lower.includes('pushplus')) return 'serverchan';
  return 'generic';
}

export function buildWebhookRequest(
  url: string,
  type: string,
  payload: { title: string; body: string; level: string; link?: string },
): { url: string; init: RequestInit } {
  const link = payload.link ? `\n[查看详情](${payload.link})` : '';
  switch (type) {
    case 'dingtalk':
      return {
        url,
        init: {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            msgtype: 'markdown',
            markdown: { title: payload.title, text: `### ${payload.title}\n\n${payload.body}${link}` },
          }),
        },
      };
    case 'feishu':
      return {
        url,
        init: {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            msg_type: 'interactive',
            card: {
              config: { wide_screen_mode: true },
              header: {
                title: { tag: 'plain_text', content: payload.title },
                template: payload.level === 'success' ? 'green' : payload.level === 'danger' ? 'red' : 'blue',
              },
              elements: [{ tag: 'div', text: { tag: 'lark_md', content: `${payload.body}${link}` } }],
            },
          }),
        },
      };
    case 'wecom':
      return {
        url,
        init: {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            msgtype: 'markdown',
            markdown: { content: `**${payload.title}**\n${payload.body}${link}` },
          }),
        },
      };
    case 'serverchan': {
      const form = new URLSearchParams({ title: payload.title, desp: `${payload.body}${link}` });
      return {
        url,
        init: {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: form.toString(),
        },
      };
    }
    default:
      return {
        url,
        init: {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: payload.title,
            body: payload.body,
            level: payload.level,
            url: payload.link,
            source: 'HotPulse',
            timestamp: nowIso(),
          }),
        },
      };
  }
}

export class Notifier {
  constructor(
    private readonly db: DatabaseSync,
    private readonly bus: EventBus,
    private readonly config: Config,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly createTransport: typeof nodemailer.createTransport = nodemailer.createTransport,
  ) {}

  private async post(url: string, init: RequestInit, timeoutMs = 10_000): Promise<DeliveryResult> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await this.fetchImpl(url, { ...init, signal: controller.signal });
      const text = await res.text();
      if (!res.ok) return { channel: 'webhook', ok: false, error: `HTTP ${res.status}: ${text.slice(0, 120)}` };
      return { channel: 'webhook', ok: true };
    } catch (err) {
      return { channel: 'webhook', ok: false, error: errorMessage(err) };
    } finally {
      clearTimeout(timer);
    }
  }

  async sendWebhook(
    payload: { title: string; body: string; level: string; link?: string },
    settings?: AppSettings,
  ): Promise<DeliveryResult> {
    const s = settings ?? getAppSettings(this.db, this.config);
    if (!s.notifyWebhookUrl) return { channel: 'webhook', ok: false, error: '未配置 Webhook 地址' };
    const type = detectWebhookType(s.notifyWebhookUrl, s.notifyWebhookType);
    const { url, init } = buildWebhookRequest(s.notifyWebhookUrl, type, payload);
    const result = await this.post(url, init);
    return { ...result, channel: `webhook:${type}` };
  }

  async sendEmail(
    payload: { title: string; body: string; link?: string },
    settings?: AppSettings,
  ): Promise<DeliveryResult> {
    const s = settings ?? getAppSettings(this.db, this.config);
    if (!s.notifyEmailEnabled) return { channel: 'email', ok: false, error: '邮件通知未启用' };
    const preset = s.notifyEmailProvider === 'custom' ? undefined : EMAIL_PRESETS[s.notifyEmailProvider];
    const host = preset?.host ?? s.notifyEmailHost;
    const port = preset?.port ?? s.notifyEmailPort;
    if (!host || !s.notifyEmailUser || !s.notifyEmailPass || !s.notifyEmailTo) {
      return { channel: 'email', ok: false, error: '邮件配置不完整（发件邮箱/授权码/收件人）' };
    }
    try {
      const transporter = this.createTransport({
        host,
        port,
        secure: port === 465,
        auth: { user: s.notifyEmailUser, pass: s.notifyEmailPass },
        connectionTimeout: 15_000,
        greetingTimeout: 15_000,
        socketTimeout: 20_000,
      });
      const to = s.notifyEmailTo
        .split(/[,;，；\s]+/)
        .map((x) => x.trim())
        .filter(Boolean);
      const html = `<div style="font-family:sans-serif;line-height:1.6"><h3>${escapeHtml(payload.title)}</h3><p>${escapeHtml(payload.body).replace(/\n/g, '<br/>')}</p>${
        payload.link ? `<p><a href="${escapeHtml(payload.link)}">查看原文</a></p>` : ''
      }<hr/><p style="color:#888;font-size:12px">HotPulse 热点雷达自动通知</p></div>`;
      await transporter.sendMail({
        from: `"HotPulse 热点雷达" <${s.notifyEmailUser}>`,
        to: to.join(', '),
        subject: `[HotPulse] ${payload.title}`,
        text: `${payload.title}\n\n${payload.body}${payload.link ? `\n\n${payload.link}` : ''}`,
        html,
      });
      return { channel: 'email', ok: true };
    } catch (err) {
      return { channel: 'email', ok: false, error: errorMessage(err) };
    }
  }

  async notify(payload: NotifyPayload): Promise<NotificationRecord> {
    const channels = payload.channels ?? ['inapp'];
    const level = payload.level ?? 'info';
    const createdAt = nowIso();
    const meta: Record<string, unknown> = { ...(payload.meta ?? {}) };
    if (payload.url) meta.url = payload.url;
    const insert = this.db
      .prepare(
        `INSERT INTO notifications (title, body, level, channels, item_id, run_id, monitor_id, schedule_id, read, created_at, meta)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      )
      .run(
        payload.title,
        payload.body,
        level,
        JSON.stringify(channels),
        payload.itemId ?? null,
        payload.runId ?? null,
        payload.monitorId ?? null,
        payload.scheduleId ?? null,
        createdAt,
        JSON.stringify(meta),
      );
    const id = Number(insert.lastInsertRowid);
    let record = this.db.prepare('SELECT * FROM notifications WHERE id = ?').get(id) as unknown as NotificationRecord;
    this.bus.emit('notification', record);

    const delivery: DeliveryResult[] = [];
    if (channels.includes('webhook')) {
      delivery.push(await this.sendWebhook({ title: payload.title, body: payload.body, level, link: payload.url }));
    }
    if (channels.includes('email')) {
      delivery.push(await this.sendEmail({ title: payload.title, body: payload.body, link: payload.url }));
    }
    if (delivery.length) {
      meta.delivery = delivery;
      this.db.prepare('UPDATE notifications SET meta = ? WHERE id = ?').run(JSON.stringify(meta), id);
      record = this.db.prepare('SELECT * FROM notifications WHERE id = ?').get(id) as unknown as NotificationRecord;
    }
    return record;
  }
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

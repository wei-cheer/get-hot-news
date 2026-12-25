import { describe, expect, it, vi } from 'vitest';
import {
  detectWebhookType,
  buildWebhookRequest,
  EventBus,
  Notifier,
  EMAIL_PRESETS,
} from '../src/services/notifier.js';
import { updateAppSettings } from '../src/settings.js';
import { testConfig, testDb } from './helpers.js';

describe('webhook formatting', () => {
  const payload = { title: '热点通知', body: '正文内容', level: 'success', link: 'https://example.com/1' };

  it('detects webhook providers by url', () => {
    expect(detectWebhookType('https://oapi.dingtalk.com/robot/send?access_token=x', 'auto')).toBe('dingtalk');
    expect(detectWebhookType('https://open.feishu.cn/open-apis/bot/v2/hook/x', 'auto')).toBe('feishu');
    expect(detectWebhookType('https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=x', 'auto')).toBe('wecom');
    expect(detectWebhookType('https://sctapi.ftqq.com/KEY.send', 'auto')).toBe('serverchan');
    expect(detectWebhookType('https://hooks.example.com/x', 'auto')).toBe('generic');
    expect(detectWebhookType('https://hooks.example.com/x', 'wecom')).toBe('wecom');
  });

  it('builds dingtalk markdown payload', () => {
    const { url, init } = buildWebhookRequest('https://oapi.dingtalk.com/robot/send?access_token=x', 'dingtalk', payload);
    const body = JSON.parse(String(init.body));
    expect(url).toContain('dingtalk');
    expect(body.msgtype).toBe('markdown');
    expect(body.markdown.title).toBe('热点通知');
    expect(body.markdown.text).toContain('正文内容');
    expect(body.markdown.text).toContain('https://example.com/1');
  });

  it('builds feishu interactive card', () => {
    const { init } = buildWebhookRequest('https://open.feishu.cn/x', 'feishu', payload);
    const body = JSON.parse(String(init.body));
    expect(body.msg_type).toBe('interactive');
    expect(body.card.header.title.content).toBe('热点通知');
    expect(body.card.header.template).toBe('green');
  });

  it('builds wecom markdown', () => {
    const { init } = buildWebhookRequest('https://qyapi.weixin.qq.com/x', 'wecom', payload);
    const body = JSON.parse(String(init.body));
    expect(body.msgtype).toBe('markdown');
    expect(body.markdown.content).toContain('**热点通知**');
  });

  it('builds serverchan form payload', () => {
    const { init } = buildWebhookRequest('https://sctapi.ftqq.com/KEY.send', 'serverchan', payload);
    expect(String(init.headers?.['Content-Type' as keyof typeof init.headers])).toContain('x-www-form-urlencoded');
    const params = new URLSearchParams(String(init.body));
    expect(params.get('title')).toBe('热点通知');
    expect(params.get('desp')).toContain('正文内容');
  });

  it('builds generic json payload', () => {
    const { init } = buildWebhookRequest('https://hooks.example.com/x', 'generic', payload);
    const body = JSON.parse(String(init.body));
    expect(body).toMatchObject({ title: '热点通知', body: '正文内容', level: 'success', url: 'https://example.com/1', source: 'HotPulse' });
  });
});

describe('Notifier', () => {
  it('inserts in-app notification, emits event, and dispatches webhook', async () => {
    const db = testDb();
    const config = testConfig();
    updateAppSettings(
      db,
      {
        notifyWebhookUrl: 'https://oapi.dingtalk.com/robot/send?access_token=test',
        notifyWebhookType: 'auto',
      },
      config,
    );
    const bus = new EventBus();
    const fetchMock = vi.fn(async () => new Response('{"errcode":0}', { status: 200 }));
    const notifier = new Notifier(db, bus, config, fetchMock as unknown as typeof fetch);
    const events: any[] = [];
    bus.on('notification', (n) => events.push(n));

    const record = await notifier.notify({
      title: '热点命中：原神',
      body: '正文',
      level: 'success',
      channels: ['inapp', 'webhook'],
      url: 'https://example.com/1',
    });

    expect(record.id).toBeGreaterThan(0);
    expect(events).toHaveLength(1);
    expect(events[0].title).toBe('热点命中：原神');
    expect(fetchMock).toHaveBeenCalledOnce();
    const call = (fetchMock.mock.calls[0] as any[]);
    expect(call[0]).toContain('dingtalk');
    const meta = JSON.parse(String(record.meta));
    expect(meta.delivery[0]).toMatchObject({ channel: 'webhook:dingtalk', ok: true });
  });

  it('records delivery failure without throwing', async () => {
    const db = testDb();
    const config = testConfig();
    updateAppSettings(db, { notifyWebhookUrl: 'https://hooks.example.com/x', notifyWebhookType: 'generic' }, config);
    const bus = new EventBus();
    const fetchMock = vi.fn(async () => new Response('boom', { status: 500 }));
    const notifier = new Notifier(db, bus, config, fetchMock as unknown as typeof fetch);
    const record = await notifier.notify({
      title: 't',
      body: 'b',
      channels: ['inapp', 'webhook'],
    });
    const meta = JSON.parse(String(record.meta));
    expect(meta.delivery[0].ok).toBe(false);
    expect(meta.delivery[0].error).toContain('HTTP 500');
  });

  it('returns error when webhook url is missing', async () => {
    const db = testDb();
    const notifier = new Notifier(db, new EventBus(), testConfig(), vi.fn() as unknown as typeof fetch);
    const result = await notifier.sendWebhook({ title: 't', body: 'b', level: 'info' });
    expect(result.ok).toBe(false);
    expect(result.error).toContain('未配置 Webhook');
  });

  it('sends email via provider preset using injected transport', async () => {
    const db = testDb();
    const config = testConfig();
    updateAppSettings(
      db,
      {
        notifyEmailEnabled: true,
        notifyEmailProvider: 'qq',
        notifyEmailUser: 'sender@qq.com',
        notifyEmailPass: 'auth-code',
        notifyEmailTo: 'a@example.com, b@example.com',
      },
      config,
    );
    const sendMail = vi.fn(async () => ({ accepted: ['a@example.com'] }));
    const createTransport = vi.fn(() => ({ sendMail }));
    const notifier = new Notifier(
      db,
      new EventBus(),
      config,
      vi.fn() as unknown as typeof fetch,
      createTransport as any,
    );
    const result = await notifier.sendEmail({ title: '测试', body: '内容', link: 'https://example.com' });
    expect(result.ok).toBe(true);
    expect(createTransport).toHaveBeenCalledWith(
      expect.objectContaining({ host: EMAIL_PRESETS.qq.host, port: 465, secure: true }),
    );
    const mail = (sendMail.mock.calls[0] as any[])[0];
    expect(mail.to).toBe('a@example.com, b@example.com');
    expect(mail.subject).toContain('[HotPulse] 测试');
    expect(mail.html).toContain('https://example.com');
  });

  it('reports incomplete email config', async () => {
    const db = testDb();
    const config = testConfig();
    updateAppSettings(db, { notifyEmailEnabled: true, notifyEmailProvider: '163' }, config);
    const notifier = new Notifier(db, new EventBus(), config, vi.fn() as unknown as typeof fetch);
    const result = await notifier.sendEmail({ title: 't', body: 'b' });
    expect(result.ok).toBe(false);
    expect(result.error).toContain('邮件配置不完整');
  });
});

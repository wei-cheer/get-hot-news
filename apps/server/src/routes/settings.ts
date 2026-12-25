import { Router } from 'express';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { getAppSettings, publicSettings, updateAppSettings } from '../settings.js';

const settingsSchema = z.object({
  siliconflowApiKey: z.string().optional(),
  siliconflowModel: z.string().min(1).optional(),
  siliconflowBaseUrl: z.string().min(1).optional(),
  firecrawlApiKey: z.string().optional(),
  notifyWebhookUrl: z.string().optional(),
  notifyWebhookType: z.enum(['auto', 'dingtalk', 'feishu', 'wecom', 'serverchan', 'generic']).optional(),
  notifyEmailEnabled: z.boolean().optional(),
  notifyEmailProvider: z.enum(['qq', '163', 'gmail', 'custom']).optional(),
  notifyEmailUser: z.string().optional(),
  notifyEmailPass: z.string().optional(),
  notifyEmailTo: z.string().optional(),
  notifyEmailHost: z.string().optional(),
  notifyEmailPort: z.coerce.number().int().min(1).max(65535).optional(),
});

export function settingsRoutes(ctx: AppContext): Router {
  const router = Router();
  const { db, config, ai, mcp, notifier } = ctx;

  const respond = () => {
    const settings = getAppSettings(db, config);
    return {
      settings: publicSettings(settings),
      ai: ai.status(),
      firecrawlAvailable: mcp.isAvailable('firecrawl'),
    };
  };

  router.get('/settings', (_req, res) => {
    res.json(respond());
  });

  router.put('/settings', (req, res) => {
    const patch = settingsSchema.parse(req.body ?? {}) as Record<string, unknown>;
    for (const secretField of ['siliconflowApiKey', 'firecrawlApiKey', 'notifyEmailPass']) {
      if (patch[secretField] === '' || typeof patch[secretField] === 'string' && String(patch[secretField]).includes('****')) {
        delete patch[secretField];
      }
    }
    const firecrawlChanged = patch.firecrawlApiKey !== undefined;
    updateAppSettings(db, patch, config);
    if (firecrawlChanged) void mcp.reset('firecrawl');
    res.json(respond());
  });

  router.post('/settings/test-ai', async (_req, res) => {
    res.json(await ai.testConnection());
  });

  router.post('/settings/test-webhook', async (req, res) => {
    const body = (req.body ?? {}) as { url?: string; type?: string };
    const current = getAppSettings(db, config);
    const temp = {
      ...current,
      notifyWebhookUrl: body.url?.trim() || current.notifyWebhookUrl,
      notifyWebhookType: (body.type as typeof current.notifyWebhookType) || current.notifyWebhookType,
    };
    if (!temp.notifyWebhookUrl) {
      res.status(400).json({ ok: false, error: '请先填写 Webhook 地址' });
      return;
    }
    const result = await notifier.sendWebhook(
      { title: 'HotPulse 测试通知', body: '这是一条来自 HotPulse 热点雷达的 Webhook 测试消息，说明推送通道已打通。', level: 'info' },
      temp,
    );
    res.json(result);
  });

  router.post('/settings/test-email', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const current = getAppSettings(db, config);
    const temp = {
      ...current,
      notifyEmailEnabled: true,
      notifyEmailProvider: (body.provider as typeof current.notifyEmailProvider) || current.notifyEmailProvider,
      notifyEmailUser: String(body.user ?? current.notifyEmailUser),
      notifyEmailPass: String(body.pass || current.notifyEmailPass),
      notifyEmailTo: String(body.to ?? current.notifyEmailTo),
      notifyEmailHost: String(body.host ?? current.notifyEmailHost),
      notifyEmailPort: Number(body.port ?? current.notifyEmailPort),
    };
    const result = await notifier.sendEmail(
      {
        title: 'HotPulse 邮件测试',
        body: '这是一封来自 HotPulse 热点雷达的测试邮件，说明邮箱通知已配置成功。',
        link: 'https://weibo.com',
      },
      temp,
    );
    res.json(result);
  });

  return router;
}

import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import { ZodError } from 'zod';
import type { AppContext } from './context.js';
import { collectRoutes } from './routes/collect.js';
import { itemRoutes } from './routes/items.js';
import { monitorRoutes } from './routes/monitors.js';
import { notificationRoutes } from './routes/notifications.js';
import { settingsRoutes } from './routes/settings.js';
import { systemRoutes } from './routes/system.js';
import { HttpError } from './utils.js';

export function createApp(ctx: AppContext) {
  const app = express();
  app.disable('x-powered-by');
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  const api = express.Router();
  api.use(monitorRoutes(ctx));
  api.use(collectRoutes(ctx));
  api.use(itemRoutes(ctx));
  api.use(notificationRoutes(ctx));
  api.use(settingsRoutes(ctx));
  api.use(systemRoutes(ctx));
  app.use('/api', api);

  const indexHtml = path.join(ctx.config.webDist, 'index.html');
  if (fs.existsSync(indexHtml)) {
    app.use(express.static(ctx.config.webDist));
    app.use((req, res, next) => {
      if (req.method === 'GET' && !req.path.startsWith('/api')) {
        res.sendFile(indexHtml);
        return;
      }
      next();
    });
  }

  app.use((req: Request, res: Response) => {
    res.status(404).json({ error: `接口不存在：${req.method} ${req.path}` });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ZodError) {
      res.status(400).json({
        error: '参数校验失败',
        issues: err.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
      });
      return;
    }
    if (err instanceof SyntaxError) {
      res.status(400).json({ error: '请求体不是合法的 JSON' });
      return;
    }
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    const message = err instanceof Error ? err.message : '服务器内部错误';
    console.error('[api-error]', err);
    res.status(500).json({ error: message });
  });

  return app;
}

import { Router } from 'express';
import type { AppContext } from '../context.js';
import { notificationToApi } from '../mappers.js';
import type { NotificationRecord } from '../types.js';

export function notificationRoutes(ctx: AppContext): Router {
  const router = Router();
  const { db, bus } = ctx;

  router.get('/notifications', (req, res) => {
    const page = Math.max(Number(req.query.page ?? 1) || 1, 1);
    const pageSize = Math.min(Math.max(Number(req.query.pageSize ?? 20) || 20, 1), 100);
    const unreadOnly = req.query.unread === '1';
    const where = unreadOnly ? 'WHERE read = 0' : '';
    const totalRow = db.prepare(`SELECT COUNT(*) AS total FROM notifications ${where}`).get() as { total: number };
    const unreadRow = db.prepare('SELECT COUNT(*) AS total FROM notifications WHERE read = 0').get() as { total: number };
    const rows = db
      .prepare(`SELECT * FROM notifications ${where} ORDER BY id DESC LIMIT ? OFFSET ?`)
      .all(pageSize, (page - 1) * pageSize) as unknown as NotificationRecord[];
    res.json({
      notifications: rows.map(notificationToApi),
      total: totalRow.total,
      unread: unreadRow.total,
      page,
      pageSize,
    });
  });

  router.get('/notifications/unread-count', (_req, res) => {
    const row = db.prepare('SELECT COUNT(*) AS total FROM notifications WHERE read = 0').get() as { total: number };
    res.json({ count: row.total });
  });

  router.post('/notifications/read-all', (_req, res) => {
    db.prepare('UPDATE notifications SET read = 1 WHERE read = 0').run();
    res.json({ ok: true });
  });

  router.post('/notifications/:id/read', (req, res) => {
    const result = db.prepare('UPDATE notifications SET read = 1 WHERE id = ?').run(Number(req.params.id));
    res.json({ ok: Number(result.changes) > 0 });
  });

  router.delete('/notifications/:id', (req, res) => {
    const result = db.prepare('DELETE FROM notifications WHERE id = ?').run(Number(req.params.id));
    res.json({ ok: Number(result.changes) > 0 });
  });

  router.get('/events', (req, res) => {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write('retry: 3000\n\n');
    res.write(': connected\n\n');

    const onNotification = (record: NotificationRecord) => {
      res.write(`event: notification\ndata: ${JSON.stringify(notificationToApi(record))}\n\n`);
    };
    const onRun = (summary: unknown) => {
      res.write(`event: run\ndata: ${JSON.stringify(summary)}\n\n`);
    };
    bus.on('notification', onNotification);
    bus.on('run', onRun);
    const timer = setInterval(() => res.write(': ping\n\n'), 20_000);
    req.on('close', () => {
      clearInterval(timer);
      bus.off('notification', onNotification);
      bus.off('run', onRun);
      res.end();
    });
  });

  return router;
}

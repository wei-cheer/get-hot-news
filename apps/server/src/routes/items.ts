import { Router } from 'express';
import type { AppContext } from '../context.js';
import { itemToApi } from '../mappers.js';
import { mapWithConcurrency } from '../utils.js';

export function itemRoutes(ctx: AppContext): Router {
  const router = Router();
  const { db } = ctx;

  router.get('/items', (req, res) => {
    const page = Math.max(Number(req.query.page ?? 1) || 1, 1);
    const pageSize = Math.min(Math.max(Number(req.query.pageSize ?? 20) || 20, 1), 100);
    const clauses: string[] = [];
    const params: Array<string | number> = [];

    const scope = typeof req.query.scope === 'string' && req.query.scope ? req.query.scope : undefined;
    if (scope) {
      clauses.push('scope = ?');
      params.push(scope);
    }
    if (req.query.scopeId !== undefined && req.query.scopeId !== '') {
      clauses.push('scope_id = ?');
      params.push(Number(req.query.scopeId));
    }
    if (typeof req.query.verdict === 'string' && req.query.verdict) {
      clauses.push('verdict = ?');
      params.push(req.query.verdict);
    }
    if (req.query.credible === '1') {
      clauses.push("verdict = 'real' AND is_rumor = 0");
    }
    if (typeof req.query.keyword === 'string' && req.query.keyword) {
      clauses.push('keyword = ?');
      params.push(req.query.keyword);
    }
    if (typeof req.query.source === 'string' && req.query.source) {
      clauses.push('source = ?');
      params.push(req.query.source);
    }
    if (typeof req.query.q === 'string' && req.query.q.trim()) {
      clauses.push('(title LIKE ? OR summary LIKE ? OR ai_summary LIKE ?)');
      const like = `%${req.query.q.trim()}%`;
      params.push(like, like, like);
    }
    if (req.query.since) {
      clauses.push('collected_at >= ?');
      params.push(String(req.query.since));
    }

    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const sort = String(req.query.sort ?? 'newest');
    const orderBy =
      sort === 'authenticity'
        ? 'authenticity DESC, id DESC'
        : sort === 'heat'
          ? 'COALESCE(heat, 0) DESC, id DESC'
          : 'id DESC';

    const totalRow = db.prepare(`SELECT COUNT(*) AS total FROM items ${where}`).get(...params) as { total: number };
    const rows = db
      .prepare(`SELECT * FROM items ${where} ORDER BY ${orderBy} LIMIT ? OFFSET ?`)
      .all(...params, pageSize, (page - 1) * pageSize) as any[];

    res.json({
      items: rows.map((r) => itemToApi(r)),
      total: totalRow.total,
      page,
      pageSize,
    });
  });

  router.get('/items/:id', (req, res) => {
    const row = db.prepare('SELECT * FROM items WHERE id = ?').get(Number(req.params.id)) as any;
    if (!row) {
      res.status(404).json({ error: '内容不存在' });
      return;
    }
    res.json({ item: itemToApi(row) });
  });

  // 前台展示用：当前热点热榜聚合（直接调用 MCP，不经过 AI）
  router.get('/live-hot', async (_req, res) => {
    try {
      const sources = ['weibo', 'baidu', 'toutiao', 'bilibili'];
      const results = await mapWithConcurrency(sources, 4, async (source) => {
        try {
          const r = await ctx.mcp.call('hotspot', 'get_hot_list', { source });
          const items = (Array.isArray(r?.items) ? r.items : []).slice(0, 12).map((it: any) => ({
            title: String(it.title ?? ''),
            url: String(it.url ?? ''),
            source,
            sourceName: String(it.sourceName ?? source),
            heat: typeof it.heat === 'number' ? it.heat : Number(it.heat) || 0,
          }));
          return { source, items };
        } catch {
          return { source, items: [] as any[] };
        }
      });
      res.json({ sources: results });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  return router;
}

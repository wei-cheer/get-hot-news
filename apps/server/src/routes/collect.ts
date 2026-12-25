import { Router } from 'express';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { runToApi } from '../mappers.js';
import { DEFAULT_SOURCES } from './monitors.js';

const collectSchema = z.object({
  keywords: z.union([z.array(z.string()), z.string()]),
  sources: z.array(z.string()).default(DEFAULT_SOURCES),
  useWebSearch: z.boolean().default(true),
  minAuthenticity: z.number().int().min(0).max(100).default(0),
  notify: z.boolean().default(false),
  maxCandidates: z.number().int().min(1).max(60).default(12),
});

function parseKeywords(input: string[] | string): string[] {
  const list = Array.isArray(input) ? input : input.split(/[,，\n;；]+/);
  return Array.from(new Set(list.map((k) => k.trim()).filter(Boolean)));
}

export function collectRoutes(ctx: AppContext): Router {
  const router = Router();
  const { db, collector } = ctx;

  // 手动即时采集（不创建监控，用于热点发现页与 Agent Skill）
  router.post('/collect', async (req, res) => {
    const body = collectSchema.parse(req.body ?? {});
    const keywords = parseKeywords(body.keywords);
    if (!keywords.length) {
      res.status(400).json({ error: '请至少输入一个关键词' });
      return;
    }
    try {
      const summary = await collector.collect({
        scope: 'manual',
        scopeId: 0,
        scopeName: keywords.join('、'),
        keywords,
        sources: body.sources,
        useWebSearch: body.useWebSearch,
        minAuthenticity: body.minAuthenticity,
        notifyChannels: body.notify ? ['inapp', 'webhook', 'email'] : [],
        maxCandidates: body.maxCandidates,
      });
      res.json({ summary });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  router.get('/runs', (req, res) => {
    const limit = Math.min(Math.max(Number(req.query.limit ?? 20), 1), 100);
    const scope = typeof req.query.scope === 'string' ? req.query.scope : undefined;
    const refId = req.query.refId !== undefined ? Number(req.query.refId) : undefined;
    const clauses: string[] = [];
    const params: Array<string | number> = [];
    if (scope) {
      clauses.push('type = ?');
      params.push(scope);
    }
    if (refId !== undefined && Number.isFinite(refId)) {
      clauses.push('ref_id = ?');
      params.push(refId);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = db.prepare(`SELECT * FROM runs ${where} ORDER BY id DESC LIMIT ?`).all(...params, limit) as any[];
    res.json({ runs: rows.map(runToApi) });
  });

  return router;
}

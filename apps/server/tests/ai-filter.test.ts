import { describe, expect, it, vi } from 'vitest';
import { SiliconFlowFilter } from '../src/services/ai-filter.js';
import type { JudgeContext } from '../src/types.js';
import { testConfig, testDb } from './helpers.js';

function chatResponse(content: string) {
  return new Response(
    JSON.stringify({ choices: [{ message: { content } }] }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  ) as unknown as Response;
}

function ctx(overrides: Partial<JudgeContext> = {}): JudgeContext {
  return {
    keywords: ['原神'],
    crossSources: 1,
    relatedTitles: [],
    item: {
      title: '原神新版本上线',
      url: 'https://example.com/1',
      source: 'weibo',
      sourceName: '微博热搜',
      summary: '摘要',
    },
    ...overrides,
  };
}

describe('SiliconFlowFilter', () => {
  it('parses a normal verdict from the model', async () => {
    const fetchMock = vi.fn(async () =>
      chatResponse('{"relevant":true,"authenticity":88,"verdict":"real","isRumor":false,"reason":"多信源","summary":"概述","category":"游戏","sentiment":"positive"}'),
    );
    const filter = new SiliconFlowFilter(testDb(), testConfig(), fetchMock as unknown as typeof fetch);
    const verdict = await filter.judge(ctx());
    expect(verdict.relevant).toBe(true);
    expect(verdict.authenticity).toBe(88);
    expect(verdict.verdict).toBe('real');
    expect(verdict.category).toBe('游戏');
    expect(fetchMock).toHaveBeenCalledOnce();
    const body = JSON.parse(String((fetchMock.mock.calls[0] as any[])[1].body));
    expect(body.response_format).toEqual({ type: 'json_object' });
    expect(body.messages[0].content).toContain('当前日期');
  });

  it('forces irrelevant results to zero authenticity', async () => {
    const fetchMock = vi.fn(async () =>
      chatResponse('{"relevant":false,"authenticity":70,"verdict":"irrelevant","isRumor":false,"reason":"同名巧合","summary":"","category":"其他","sentiment":"neutral"}'),
    );
    const filter = new SiliconFlowFilter(testDb(), testConfig(), fetchMock as unknown as typeof fetch);
    const verdict = await filter.judge(ctx({ item: { ...ctx().item, title: '原神风特攻队队员去世' } }));
    expect(verdict.relevant).toBe(false);
    expect(verdict.verdict).toBe('irrelevant');
    expect(verdict.authenticity).toBe(0);
  });

  it('caps clickbait single-source items via heuristics', async () => {
    const fetchMock = vi.fn(async () =>
      chatResponse('{"relevant":true,"authenticity":80,"verdict":"real","isRumor":false,"reason":"信息具体","summary":"爆料","category":"游戏","sentiment":"neutral"}'),
    );
    const filter = new SiliconFlowFilter(testDb(), testConfig(), fetchMock as unknown as typeof fetch);
    const verdict = await filter.judge(
      ctx({
        crossSources: 1,
        item: { ...ctx().item, title: '原神：海灯节新角色进池！新地图开启！全新五星上线！' },
      }),
    );
    expect(verdict.authenticity).toBeLessThanOrEqual(55);
    expect(verdict.verdict).toBe('suspicious');
    expect(verdict.isRumor).toBe(true);
    expect(verdict.reason).toContain('规则校准');
  });

  it('does not cap clickbait when multiple sources corroborate', async () => {
    const fetchMock = vi.fn(async () =>
      chatResponse('{"relevant":true,"authenticity":80,"verdict":"real","isRumor":false,"reason":"多信源","summary":"爆料","category":"游戏","sentiment":"neutral"}'),
    );
    const filter = new SiliconFlowFilter(testDb(), testConfig(), fetchMock as unknown as typeof fetch);
    const verdict = await filter.judge(
      ctx({ crossSources: 3, item: { ...ctx().item, title: '原神：新版本上线！新角色公布！' } }),
    );
    expect(verdict.authenticity).toBe(80);
    expect(verdict.verdict).toBe('real');
  });

  it('retries once when model output is not valid json', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(chatResponse('not json'))
      .mockResolvedValueOnce(chatResponse('{"relevant":true,"authenticity":75,"verdict":"real","isRumor":false,"reason":"ok","summary":"s","category":"科技","sentiment":"neutral"}'));
    const filter = new SiliconFlowFilter(testDb(), testConfig(), fetchMock as unknown as typeof fetch);
    const verdict = await filter.judge(ctx());
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(verdict.authenticity).toBe(75);
  });

  it('falls back to a non-relevant verdict when output stays unparsable', async () => {
    const fetchMock = vi.fn(async () => chatResponse('still not json'));
    const filter = new SiliconFlowFilter(testDb(), testConfig(), fetchMock as unknown as typeof fetch);
    const verdict = await filter.judge(ctx());
    expect(verdict.relevant).toBe(false);
    expect(verdict.reason).toContain('无法解析');
  });

  it('throws a clear error when API key is missing', async () => {
    const filter = new SiliconFlowFilter(
      testDb(),
      testConfig({ siliconflowApiKey: '' }),
      vi.fn() as unknown as typeof fetch,
    );
    await expect(filter.judge(ctx())).rejects.toThrow('未配置硅基流动 API Key');
  });

  it('supports mock mode without network calls', async () => {
    const fetchMock = vi.fn();
    const filter = new SiliconFlowFilter(testDb(), testConfig({ mockAi: true }), fetchMock as unknown as typeof fetch);
    const verdict = await filter.judge(ctx());
    expect(verdict.relevant).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

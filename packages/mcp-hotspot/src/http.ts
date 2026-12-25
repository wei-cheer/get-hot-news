import { execFileSync } from 'node:child_process';
import { ProxyAgent, type Dispatcher } from 'undici';

export const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

export interface FetchOptions {
  headers?: Record<string, string>;
  encoding?: string;
  timeoutMs?: number;
}

function detectWindowsProxy(): string | undefined {
  if (process.platform !== 'win32') return undefined;
  try {
    const out = execFileSync(
      'reg',
      ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'],
      { encoding: 'utf8', timeout: 3000 },
    );
    const enabled = /ProxyEnable\s+REG_DWORD\s+0x1/i.test(out);
    const server = out.match(/ProxyServer\s+REG_SZ\s+(\S+)/i)?.[1];
    if (enabled && server) return /^https?:\/\//i.test(server) ? server : `http://${server}`;
  } catch {
    // registry not accessible; fall through to direct connection
  }
  return undefined;
}

let proxyResolved = false;
let proxyDispatcher: Dispatcher | undefined;

function getProxyDispatcher(): Dispatcher | undefined {
  if (!proxyResolved) {
    proxyResolved = true;
    const url =
      process.env.HOTSPOT_PROXY ||
      process.env.HTTPS_PROXY ||
      process.env.https_proxy ||
      process.env.HTTP_PROXY ||
      process.env.http_proxy ||
      detectWindowsProxy();
    if (url) {
      try {
        proxyDispatcher = new ProxyAgent({ uri: url, connect: { timeout: 30000 } });
      } catch {
        proxyDispatcher = undefined;
      }
    }
  }
  return proxyDispatcher;
}

async function requestOnce(url: string, opts: FetchOptions, dispatcher?: Dispatcher): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 15000);
  try {
    return await fetch(url, {
      headers: {
        'User-Agent': UA,
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
        ...opts.headers,
      },
      signal: controller.signal,
      redirect: 'follow',
      dispatcher,
    } as RequestInit & { dispatcher?: Dispatcher });
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchText(url: string, opts: FetchOptions = {}): Promise<string> {
  const proxy = getProxyDispatcher();
  const attempts: Array<Dispatcher | undefined> = proxy ? [proxy, undefined] : [undefined];
  let lastError: unknown;
  for (const dispatcher of attempts) {
    try {
      const res = await requestOnce(url, opts, dispatcher);
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      const buf = await res.arrayBuffer();
      const encoding = opts.encoding ?? detectCharset(buf);
      return new TextDecoder(encoding).decode(buf);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

export async function fetchJson<T>(url: string, opts: FetchOptions = {}): Promise<T> {
  const text = await fetchText(url, {
    ...opts,
    headers: { Accept: 'application/json, text/plain, */*', ...(opts.headers ?? {}) },
  });
  return JSON.parse(text) as T;
}

function detectCharset(buf: ArrayBuffer): string {
  const head = new TextDecoder('latin1').decode(new Uint8Array(buf, 0, Math.min(buf.byteLength, 2048)));
  const m = head.match(/charset\s*=\s*["']?([\w-]+)/i);
  const cs = m?.[1]?.toLowerCase();
  if (cs === 'gb2312' || cs === 'gbk' || cs === 'gb18030') return 'gb18030';
  return 'utf-8';
}

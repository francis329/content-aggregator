import { describe, it, expect } from 'vitest';
import { fetchSource, FetchError, type HttpFetcher, type RssParser } from '../../src/services/collector/rss-fetcher.js';
import type { RawFeedItem } from '../../src/services/collector/content-parser.js';

const items: RawFeedItem[] = [
  { title: 'hello world item', link: 'https://www.zhihu.com/p/1', guid: '1' }
];

function parserOf(list: RawFeedItem[]): RssParser {
  return async () => list;
}

function httpOf(
  respond: (url: string, attempt: number) => { ok: boolean; status: number; body: string }
): { http: HttpFetcher; calls: string[] } {
  const calls: string[] = [];
  let attempt = 0;
  const http: HttpFetcher = async (url) => {
    attempt += 1;
    calls.push(url);
    const r = respond(url, attempt);
    return { ok: r.ok, status: r.status, text: async () => r.body };
  };
  return { http, calls };
}

const noSleep = async () => undefined;

describe('rss-fetcher', () => {
  it('fetches and parses successfully', async () => {
    const { http } = httpOf(() => ({ ok: true, status: 200, body: '<rss/>' }));
    const result = await fetchSource(
      { platform: 'zhihu', platformId: 'u1' },
      { rsshubBase: 'https://rsshub.app', http, parser: parserOf(items), sleep: noSleep }
    );
    expect(result.parsedCount).toBe(1);
    expect(result.attempts).toBe(1);
    expect(result.feedUrl).toBe('https://rsshub.app/zhihu/people/activities/u1');
  });

  it('retries on 5xx and eventually succeeds', async () => {
    const { http, calls } = httpOf((_u, n) =>
      n < 3 ? { ok: false, status: 503, body: '' } : { ok: true, status: 200, body: '<rss/>' }
    );
    const result = await fetchSource(
      { platform: 'zhihu', platformId: 'u1' },
      { rsshubBase: 'https://rsshub.app', http, parser: parserOf(items), sleep: noSleep, maxRetries: 3 }
    );
    expect(result.attempts).toBe(3);
    expect(calls).toHaveLength(3);
  });

  it('does not retry on 404', async () => {
    const { http, calls } = httpOf(() => ({ ok: false, status: 404, body: '' }));
    await expect(
      fetchSource(
        { platform: 'zhihu', platformId: 'u1' },
        { rsshubBase: 'https://rsshub.app', http, parser: parserOf(items), sleep: noSleep }
      )
    ).rejects.toBeInstanceOf(FetchError);
    expect(calls).toHaveLength(1);
  });

  it('retries on 429 then gives up', async () => {
    const { http, calls } = httpOf(() => ({ ok: false, status: 429, body: '' }));
    await expect(
      fetchSource(
        { platform: 'zhihu', platformId: 'u1' },
        { rsshubBase: 'https://rsshub.app', http, parser: parserOf(items), sleep: noSleep, maxRetries: 2 }
      )
    ).rejects.toBeInstanceOf(FetchError);
    expect(calls).toHaveLength(3);
  });

  it('wraps network errors in FetchError after retries', async () => {
    let attempt = 0;
    const http: HttpFetcher = async () => {
      attempt += 1;
      throw new Error('boom');
    };
    await expect(
      fetchSource(
        { platform: 'zhihu', platformId: 'u1' },
        { rsshubBase: 'https://rsshub.app', http, parser: parserOf(items), sleep: noSleep, maxRetries: 1 }
      )
    ).rejects.toBeInstanceOf(FetchError);
    expect(attempt).toBe(2);
  });

  it('passes timeout to http', async () => {
    const seen: Array<number | undefined> = [];
    const http: HttpFetcher = async (_u, init) => {
      seen.push(init?.timeoutMs);
      return { ok: true, status: 200, text: async () => '<rss/>' };
    };
    await fetchSource(
      { platform: 'zhihu', platformId: 'u1' },
      { rsshubBase: 'https://rsshub.app', http, parser: parserOf(items), sleep: noSleep, timeoutMs: 1234 }
    );
    expect(seen).toEqual([1234]);
  });
});
import { describe, it, expect } from 'vitest';
import {
  collectSource,
  collectAll,
  type CollectorStore,
  type SourceRecord
} from '../../src/services/collector/collector-service.js';
import type { DedupExisting } from '../../src/services/collector/deduplicator.js';
import type { HttpFetcher, RssParser } from '../../src/services/collector/rss-fetcher.js';

function store(over: Partial<CollectorStore> = {}, existing: DedupExisting[] = []): CollectorStore {
  return {
    getActiveSources: async () => [],
    getExistingKeys: async () => existing,
    saveContents: async (_id, contents) => contents.length,
    markSourceSuccess: async () => undefined,
    markSourceFailure: async () => undefined,
    ...over
  };
}

const source: SourceRecord = {
  id: 's1',
  platform: 'zhihu',
  platformId: 'u1',
  consecutiveFailures: 0,
  isActive: true
};

const parser: RssParser = async () => [
  { title: 'first long enough title', link: 'https://www.zhihu.com/p/1', guid: '1' },
  { title: 'second long enough title', link: 'https://www.zhihu.com/p/2', guid: '2' }
];

const okHttp: HttpFetcher = async () => ({
  ok: true,
  status: 200,
  text: async () => '<rss/>'
});

const baseOpts = { rsshubBase: 'https://rsshub.app', http: okHttp, parser };

describe('collector-service', () => {
  it('collects a source end-to-end', async () => {
    const result = await collectSource(source, store(), baseOpts);
    expect(result.ok).toBe(true);
    expect(result.fetched).toBe(2);
    expect(result.saved).toBe(2);
    expect(result.attempts).toBe(1);
  });

  it('reports duplicates against existing and saves only unique', async () => {
    const existing: DedupExisting[] = [
      { platform: 'zhihu', platformId: '1', title: 'first long enough title' }
    ];
    let savedCount = -1;
    const result = await collectSource(
      source,
      store({ saveContents: async (_id, c) => { savedCount = c.length; return c.length; } }, existing),
      baseOpts
    );
    expect(result.exactDuplicates).toBe(1);
    expect(savedCount).toBe(1);
  });

  it('marks success and failure appropriately', async () => {
    let successAt: Date | null = null;
    const okStore = store({ markSourceSuccess: async (_id, at) => { successAt = at; } });
    await collectSource(source, okStore, baseOpts);
    expect(successAt).toBeInstanceOf(Date);

    let failureThresh = -1;
    const failStore = store({
      markSourceFailure: async (_id, _at, t) => { failureThresh = t; }
    });
    const failHttp: HttpFetcher = async () => ({ ok: false, status: 404, text: async () => '' });
    const failed = await collectSource(source, failStore, {
      ...baseOpts,
      http: failHttp,
      deactivateThreshold: 5
    });
    expect(failed.ok).toBe(false);
    expect(failed.error).toContain('404');
    expect(failureThresh).toBe(5);
  });

  it('enforces per-source timeout', async () => {
    const hangHttp: HttpFetcher = () => new Promise(() => undefined);
    const result = await collectSource(source, store(), {
      rsshubBase: 'https://rsshub.app',
      http: hangHttp,
      parser,
      perSourceTimeoutMs: 20,
      maxRetries: 0
    });
    expect(result.ok).toBe(false);
    expect(result.error).toContain('timed out');
  });

  it('collectAll aggregates and counts failures', async () => {
    const sources = [source, { ...source, id: 's2', platformId: 'u2' }];
    let calls = 0;
    const http: HttpFetcher = async () => {
      calls += 1;
      return calls === 1
        ? { ok: true, status: 200, text: async () => '<rss/>' }
        : { ok: false, status: 500, text: async () => '' };
    };
    const summary = await collectAll(store({ getActiveSources: async () => sources }), {
      ...baseOpts,
      http,
      maxRetries: 0
    });
    expect(summary.sources).toHaveLength(2);
    expect(summary.failedSources).toBe(1);
    expect(summary.totalSaved).toBe(2);
    expect(summary.startedAt).toBeTruthy();
  });
});
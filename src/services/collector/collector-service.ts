/**
 * 采集编排服务
 *
 * 把「抓取 → 去重 → 落库 → 更新源状态」串起来。
 * 存储以接口注入，便于单测不依赖真实数据库。
 */

import type { PlatformId } from '../../config/rsshub-routes.js';
import { fetchSource, type FetchResult, type FetcherOptions } from './rss-fetcher.js';
import { deduplicate, type DedupExisting } from './deduplicator.js';
import type { ParsedContent } from './content-parser.js';

export interface SourceRecord {
  id: string;
  platform: PlatformId;
  platformId: string;
  consecutiveFailures: number;
  isActive: boolean;
}

export interface CollectorStore {
  /** 获取待采集的活跃源 */
  getActiveSources(): Promise<SourceRecord[]>;
  /** 读取某源已有内容的去重键（可限制数量） */
  getExistingKeys(sourceId: string): Promise<DedupExisting[]>;
  /** 批量写入新内容，返回写入条数 */
  saveContents(sourceId: string, contents: ParsedContent[]): Promise<number>;
  /** 抓取成功：更新最后抓取时间、清零失败计数 */
  markSourceSuccess(sourceId: string, at: Date): Promise<void>;
  /** 抓取失败：累加失败计数，超过阈值则停用 */
  markSourceFailure(
    sourceId: string,
    at: Date,
    deactivateThreshold: number
  ): Promise<void>;
}

export interface CollectOptions extends FetcherOptions {
  /** 连续失败达到该次数即停用源 */
  deactivateThreshold?: number;
  /** 每源保留内容上限（用于休眠；本实现交由存储层处理） */
  retentionLimit?: number;
  /** 单源超时（毫秒），避免一个源拖垮整批 */
  perSourceTimeoutMs?: number;
}

export interface SourceCollected {
  sourceId: string;
  platform: PlatformId;
  ok: boolean;
  fetched: number;
  saved: number;
  exactDuplicates: number;
  fuzzyDuplicates: number;
  attempts: number;
  error?: string;
}

export interface CollectSummary {
  startedAt: string;
  finishedAt: string;
  sources: SourceCollected[];
  totalSaved: number;
  failedSources: number;
}

function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  if (!Number.isFinite(ms) || ms <= 0) return p;
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
  });
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer)) as Promise<T>;
}

/** 采集单个源 */
export async function collectSource(
  source: SourceRecord,
  store: CollectorStore,
  options: CollectOptions
): Promise<SourceCollected> {
  const threshold = options.deactivateThreshold ?? 3;
  const now = new Date();
  const base: Omit<SourceCollected, 'ok' | 'fetched' | 'saved' | 'exactDuplicates' | 'fuzzyDuplicates' | 'attempts'> = {
    sourceId: source.id,
    platform: source.platform
  };

  try {
    const fetchPromise: Promise<FetchResult> = fetchSource(
      { platform: source.platform, platformId: source.platformId },
      options
    );
    const result = await withTimeout(
      fetchPromise,
      options.perSourceTimeoutMs ?? options.timeoutMs ?? 15_000,
      `fetch ${source.id}`
    );

    const existing = await store.getExistingKeys(source.id);
    const { unique, exactDuplicates, fuzzyDuplicates } = deduplicate(
      result.contents,
      existing
    );

    const saved = await store.saveContents(source.id, unique);
    await store.markSourceSuccess(source.id, now);

    return {
      ...base,
      ok: true,
      fetched: result.parsedCount,
      saved,
      exactDuplicates,
      fuzzyDuplicates,
      attempts: result.attempts
    };
  } catch (error) {
    await store.markSourceFailure(source.id, now, threshold).catch(() => undefined);
    return {
      ...base,
      ok: false,
      fetched: 0,
      saved: 0,
      exactDuplicates: 0,
      fuzzyDuplicates: 0,
      attempts: 0,
      error: error instanceof Error ? error.message : String(error)
    };
  }
}

/** 采集所有活跃源 */
export async function collectAll(
  store: CollectorStore,
  options: CollectOptions
): Promise<CollectSummary> {
  const startedAt = new Date().toISOString();
  const sources = await store.getActiveSources();
  const results: SourceCollected[] = [];

  for (const source of sources) {
    results.push(await collectSource(source, store, options));
  }

  return {
    startedAt,
    finishedAt: new Date().toISOString(),
    sources: results,
    totalSaved: results.reduce((sum, r) => sum + r.saved, 0),
    failedSources: results.filter((r) => !r.ok).length
  };
}
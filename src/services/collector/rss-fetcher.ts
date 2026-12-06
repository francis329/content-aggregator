/**
 * RSS 内容抓取服务
 *
 * 职责：
 * - 从 RSSHub 构造并拉取 feed
 * - 解析并标准化条目
 * - 失败自动重试（指数退避）
 * - 可注入 fetcher / parser 以便测试
 */

import { buildFeedUrl, type PlatformId } from '../../config/rsshub-routes.js';
import {
  parseFeed,
  type ParsedContent,
  type RawFeedItem
} from './content-parser.js';

/** 可注入的 HTTP 客户端 */
export interface HttpFetcher {
  (url: string, init?: { signal?: AbortSignal; timeoutMs?: number }): Promise<{
    ok: boolean;
    status: number;
    text(): Promise<string>;
  }>;
}

/** 可注入的 RSS 解析器：把 feed 文本解析为原始条目数组 */
export interface RssParser {
  (xml: string): Promise<RawFeedItem[]>;
}

export interface FetchSourceInput {
  platform: PlatformId;
  platformId: string;
}

export interface FetcherOptions {
  rsshubBase: string;
  http: HttpFetcher;
  parser: RssParser;
  /** 重试次数（不含首次） */
  maxRetries?: number;
  /** 首次退避毫秒数 */
  baseBackoffMs?: number;
  /** 单次请求超时 */
  timeoutMs?: number;
  /** 摘要最大长度 */
  summaryMax?: number;
  /** sleep 注入，便于测试快进 */
  sleep?: (ms: number) => Promise<void>;
}

export interface FetchResult {
  contents: ParsedContent[];
  parsedCount: number;
  failedParseCount: number;
  attempts: number;
  feedUrl: string;
}

export class FetchError extends Error {
  readonly feedUrl: string;
  readonly status?: number;
  constructor(message: string, feedUrl: string, status?: number) {
    super(message);
    this.name = 'FetchError';
    this.feedUrl = feedUrl;
    this.status = status;
  }
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * 抓取单个源。
 * 可恢复错误（网络失败、5xx、429）会重试；4xx（除 429）不重试。
 */
export async function fetchSource(
  input: FetchSourceInput,
  options: FetcherOptions
): Promise<FetchResult> {
  const {
    rsshubBase,
    http,
    parser,
    maxRetries = 3,
    baseBackoffMs = 500,
    timeoutMs = 15_000,
    summaryMax = 200,
    sleep = defaultSleep
  } = options;

  const feedUrl = buildFeedUrl(rsshubBase, input.platform, input.platformId);
  const maxAttempts = maxRetries + 1;
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await http(feedUrl, { timeoutMs });
      if (!res.ok) {
        throw new FetchError(`HTTP ${res.status} for ${feedUrl}`, feedUrl, res.status);
      }
      const xml = await res.text();
      const items = await parser(xml);
      const { parsed, failed } = parseFeed(items, {
        platform: input.platform,
        summaryMax
      });
      return {
        contents: parsed,
        parsedCount: parsed.length,
        failedParseCount: failed,
        attempts: attempt,
        feedUrl
      };
    } catch (error) {
      lastError = error;
      const status = (error as FetchError).status;
      const retriable = status === undefined || status === 429 || status >= 500;
      if (!retriable || attempt === maxAttempts) {
        break;
      }
      const backoff = baseBackoffMs * Math.pow(2, attempt - 1);
      await sleep(backoff);
    }
  }

  if (lastError instanceof FetchError) throw lastError;
  throw new FetchError(
    `Failed after ${maxAttempts} attempts: ${String(lastError)}`,
    feedUrl
  );
}
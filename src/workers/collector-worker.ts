/**
 * 采集 Worker
 *
 * 使用 BullMQ 的 repeatable job 定时触发采集。
 * 业务逻辑（collectAll）与调度分离，便于测试。
 */

import { Queue, Worker, type Job } from 'bullmq';
import IORedis from 'ioredis';
import type { PrismaClient } from '@prisma/client';
import { PrismaCollectorStore } from '../services/collector/prisma-store.js';
import { collectAll, type CollectOptions } from '../services/collector/collector-service.js';
import type { HttpFetcher, RssParser } from '../services/collector/rss-fetcher.js';
import { logger } from '../utils/logger.js';

export const COLLECT_QUEUE = 'content-collect';

export interface WorkerDeps {
  prisma: PrismaClient;
  redisUrl: string;
  rsshubBase: string;
  intervalMs: number;
  http: HttpFetcher;
  parser: RssParser;
  collectOptions?: Omit<CollectOptions, 'rsshubBase' | 'http' | 'parser'>;
}

/** 执行一次采集任务（可独立调用与测试） */
export async function runCollectJob(
  prisma: PrismaClient,
  rsshubBase: string,
  http: HttpFetcher,
  parser: RssParser,
  extra: Omit<CollectOptions, 'rsshubBase' | 'http' | 'parser'> = {}
) {
  const store = new PrismaCollectorStore(prisma);
  const summary = await collectAll(store, {
    rsshubBase,
    http,
    parser,
    ...extra
  });
  logger.info(
    {
      totalSaved: summary.totalSaved,
      failed: summary.failedSources,
      sources: summary.sources.length
    },
    'collection finished'
  );
  return summary;
}

/** 启动 Worker 与定时调度 */
export async function startCollectorWorker(deps: WorkerDeps): Promise<{
  worker: Worker;
  queue: Queue;
  close: () => Promise<void>;
}> {
  const { prisma, redisUrl, rsshubBase, intervalMs, http, parser, collectOptions } = deps;

  const connection = new IORedis(redisUrl, { maxRetriesPerRequest: null });
  const queue = new Queue(COLLECT_QUEUE, { connection });

  const worker = new Worker(
    COLLECT_QUEUE,
    async (_job: Job) => {
      return runCollectJob(prisma, rsshubBase, http, parser, collectOptions);
    },
    { connection }
  );

  worker.on('failed', (job, err) => {
    logger.error({ jobId: job?.id, err: err?.message }, 'collect job failed');
  });

  // 定时调度：移除旧调度后重建，保证幂等
  await queue.upsertJobScheduler(
    'collect-scheduler',
    { every: intervalMs },
    { name: 'collect', data: {} }
  );

  const close = async () => {
    await worker.close();
    await queue.close();
    await connection.quit();
  };

  return { worker, queue, close };
}
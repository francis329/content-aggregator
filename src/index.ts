import Fastify from 'fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import { PrismaClient } from '@prisma/client';
import { logger } from './utils/logger.js';
import { registerSourceRoutes } from './api/sources.js';
import { createNodeFetcher, createRssParser } from './utils/http.js';
import { startCollectorWorker } from './workers/collector-worker.js';

const prisma = new PrismaClient();

const fastify = Fastify({ logger });

await fastify.register(cors, { origin: true });
await fastify.register(rateLimit, { max: 100, timeWindow: '1 minute' });

fastify.get('/health', async () => ({
  status: 'ok',
  timestamp: new Date().toISOString()
}));

const rsshubBase = process.env.RSSHUB_URL || 'https://rsshub.app';
registerSourceRoutes(fastify, { prisma, rsshubBase });

fastify.get('/api/v1/contents', async () => {
  const contents = await prisma.content.findMany({
    take: 20,
    orderBy: { publishedAt: 'desc' },
    include: { source: true }
  });
  return { data: contents };
});

const shutdown = async () => {
  await fastify.close();
  await prisma.$disconnect();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

const start = async () => {
  const port = Number(process.env.PORT) || 3000;
  const host = process.env.HOST || '0.0.0.0';
  await fastify.listen({ port, host });
  logger.info(`server listening on http://${host}:${port}`);

  // 启动采集 Worker（需要 Redis）
  const redisUrl = process.env.REDIS_URL;
  if (redisUrl) {
    const intervalMs = Number(process.env.COLLECT_INTERVAL_MS) || 15 * 60 * 1000;
    const { close } = await startCollectorWorker({
      prisma,
      redisUrl,
      rsshubBase,
      intervalMs,
      http: createNodeFetcher(),
      parser: createRssParser()
    });
    logger.info({ intervalMs }, 'collector worker started');
    process.on('SIGTERM', close);
  } else {
    logger.warn('REDIS_URL not set; collector worker disabled');
  }
};

start().catch((err) => {
  logger.error(err);
  process.exit(1);
});
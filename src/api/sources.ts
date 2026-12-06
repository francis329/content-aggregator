/**
 * 订阅源管理 API
 *
 * 提供订阅源的增删查，并在写入前校验平台与 RSSHub 地址。
 */

import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { PrismaClient } from '@prisma/client';
import {
  isSupportedPlatform,
  isValidRssHubBase,
  buildFeedUrl,
  SUPPORTED_PLATFORMS
} from '../config/rsshub-routes.js';

const CreateSourceSchema = z.object({
  platform: z.string(),
  platformId: z.string().min(1),
  name: z.string().min(1),
  category: z.string().optional(),
  tags: z.array(z.string()).optional()
});

export interface SourceRoutesOptions {
  prisma: PrismaClient;
  rsshubBase: string;
}

export function registerSourceRoutes(
  app: FastifyInstance,
  { prisma, rsshubBase }: SourceRoutesOptions
): void {
  app.get('/api/v1/sources', async () => {
    const sources = await prisma.source.findMany({
      orderBy: { createdAt: 'desc' }
    });
    return { data: sources };
  });

  app.post('/api/v1/sources', async (request, reply) => {
    const parsed = CreateSourceSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'validation_failed',
        details: parsed.error.flatten()
      });
    }
    const input = parsed.data;

    if (!isSupportedPlatform(input.platform)) {
      return reply.code(400).send({
        error: 'unsupported_platform',
        supported: SUPPORTED_PLATFORMS
      });
    }

    if (!isValidRssHubBase(rsshubBase)) {
      return reply.code(500).send({ error: 'invalid_rsshub_base', rsshubBase });
    }

    // 校验生成的 feed URL 合法
    const feedUrl = buildFeedUrl(rsshubBase, input.platform, input.platformId);
    if (new URL(feedUrl).hostname === '') {
      return reply.code(400).send({ error: 'invalid_feed_url', feedUrl });
    }

    try {
      const source = await prisma.source.create({
        data: {
          platform: input.platform,
          platformId: input.platformId,
          name: input.name,
          category: input.category,
          tags: input.tags ?? [],
          rssUrl: feedUrl,
          isActive: true
        }
      });
      return reply.code(201).send({ data: source });
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code === 'P2002') {
        return reply.code(409).send({
          error: 'source_exists',
          platform: input.platform,
          platformId: input.platformId
        });
      }
      throw error;
    }
  });

  app.delete('/api/v1/sources/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    try {
      await prisma.source.delete({ where: { id } });
      return reply.code(204).send();
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code === 'P2025') {
        return reply.code(404).send({ error: 'source_not_found', id });
      }
      throw error;
    }
  });
}
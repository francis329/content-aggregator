/**
 * Prisma 存储适配器
 *
 * 将 CollectorStore 接口落地到 Prisma。
 * PrismaClient 以注入方式传入，避免在单测中建立真实连接。
 */

import type { PrismaClient } from '@prisma/client';
import type { PlatformId } from '../../config/rsshub-routes.js';
import type { CollectorStore, SourceRecord } from './collector-service.js';
import type { DedupExisting } from './deduplicator.js';
import type { ParsedContent } from './content-parser.js';

export class PrismaCollectorStore implements CollectorStore {
  constructor(private readonly prisma: PrismaClient) {}

  async getActiveSources(): Promise<SourceRecord[]> {
    const rows = await this.prisma.source.findMany({
      where: { isActive: true },
      select: {
        id: true,
        platform: true,
        platformId: true,
        consecutiveFailures: true,
        isActive: true
      }
    });
    return rows.map((r) => ({
      id: r.id,
      platform: r.platform as PlatformId,
      platformId: r.platformId,
      consecutiveFailures: r.consecutiveFailures,
      isActive: r.isActive
    }));
  }

  async getExistingKeys(sourceId: string): Promise<DedupExisting[]> {
    const rows = await this.prisma.content.findMany({
      where: { sourceId },
      select: { platform: true, platformId: true, title: true },
      orderBy: { publishedAt: 'desc' },
      take: 1000
    });
    return rows;
  }

  async saveContents(sourceId: string, contents: ParsedContent[]): Promise<number> {
    let saved = 0;
    for (const item of contents) {
      try {
        await this.prisma.content.create({
          data: {
            sourceId,
            title: item.title,
            summary: item.summary,
            content: item.content,
            coverImage: item.coverImage,
            url: item.url,
            platform: item.platform,
            platformId: item.platformId,
            publishedAt: new Date(item.publishedAt)
          }
        });
        saved += 1;
      } catch (error) {
        // 唯一约束冲突（并发写入 / 已存在）视为跳过
        const code = (error as { code?: string }).code;
        if (code !== 'P2002') throw error;
      }
    }
    return saved;
  }

  async markSourceSuccess(sourceId: string, at: Date): Promise<void> {
    await this.prisma.source.update({
      where: { id: sourceId },
      data: { lastFetchAt: at, consecutiveFailures: 0 }
    });
  }

  async markSourceFailure(
    sourceId: string,
    at: Date,
    deactivateThreshold: number
  ): Promise<void> {
    const source = await this.prisma.source.findUnique({
      where: { id: sourceId },
      select: { consecutiveFailures: true }
    });
    const failures = (source?.consecutiveFailures ?? 0) + 1;
    await this.prisma.source.update({
      where: { id: sourceId },
      data: {
        lastFetchAt: at,
        consecutiveFailures: failures,
        isActive: failures < deactivateThreshold
      }
    });
  }
}
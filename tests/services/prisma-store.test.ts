import { describe, it, expect } from 'vitest';
import { PrismaCollectorStore } from '../../src/services/collector/prisma-store.js';
import type { PrismaClient } from '@prisma/client';
import type { ParsedContent } from '../../src/services/collector/content-parser.js';

function content(over: Partial<ParsedContent> = {}): ParsedContent {
  return {
    platform: 'zhihu',
    platformId: '1',
    title: '标题',
    summary: '摘要',
    content: '正文',
    coverImage: null,
    url: 'https://zhihu.com/p/1',
    author: null,
    publishedAt: new Date('2026-01-01').toISOString(),
    ...over
  };
}

describe('PrismaCollectorStore', () => {
  it('maps active sources', async () => {
    const prisma = {
      source: {
        findMany: async () => [
          { id: 'a', platform: 'zhihu', platformId: 'u1', consecutiveFailures: 0, isActive: true }
        ]
      }
    } as unknown as PrismaClient;
    const store = new PrismaCollectorStore(prisma);
    const rows = await store.getActiveSources();
    expect(rows[0]).toMatchObject({ id: 'a', platform: 'zhihu', platformId: 'u1' });
  });

  it('saves contents and skips unique conflicts', async () => {
    let created = 0;
    const prisma = {
      content: {
        create: async ({ data }: any) => {
          created += 1;
          if (data.platformId === 'dup') {
            throw Object.assign(new Error('dup'), { code: 'P2002' });
          }
          return { id: String(created) };
        }
      }
    } as unknown as PrismaClient;
    const store = new PrismaCollectorStore(prisma);
    const saved = await store.saveContents('s1', [
      content({ platformId: 'a' }),
      content({ platformId: 'dup' }),
      content({ platformId: 'b' })
    ]);
    expect(saved).toBe(2);
    expect(created).toBe(3);
  });

  it('rethrows non-unique errors', async () => {
    const prisma = {
      content: {
        create: async () => {
          throw Object.assign(new Error('other'), { code: 'P2025' });
        }
      }
    } as unknown as PrismaClient;
    await expect(
      new PrismaCollectorStore(prisma).saveContents('s1', [content()])
    ).rejects.toThrow('other');
  });

  it('marks success by resetting failures', async () => {
    let payload: any;
    const prisma = {
      source: { update: async (args: any) => { payload = args; return {}; } }
    } as unknown as PrismaClient;
    const at = new Date('2026-02-02');
    await new PrismaCollectorStore(prisma).markSourceSuccess('s1', at);
    expect(payload.data).toEqual({ lastFetchAt: at, consecutiveFailures: 0 });
  });

  it('accumulates failures and deactivates at threshold', async () => {
    let payload: any;
    const prisma = {
      source: {
        findUnique: async () => ({ consecutiveFailures: 2 }),
        update: async (args: any) => { payload = args; return {}; }
      }
    } as unknown as PrismaClient;
    const at = new Date('2026-02-02');
    await new PrismaCollectorStore(prisma).markSourceFailure('s1', at, 3);
    expect(payload.data.consecutiveFailures).toBe(3);
    expect(payload.data.isActive).toBe(false);
  });

  it('keeps source active below threshold', async () => {
    let payload: any;
    const prisma = {
      source: {
        findUnique: async () => ({ consecutiveFailures: 0 }),
        update: async (args: any) => { payload = args; return {}; }
      }
    } as unknown as PrismaClient;
    await new PrismaCollectorStore(prisma).markSourceFailure('s1', new Date(), 3);
    expect(payload.data.isActive).toBe(true);
  });
});
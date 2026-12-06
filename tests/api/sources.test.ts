import { describe, it, expect, beforeEach } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import { registerSourceRoutes } from '../../src/api/sources.js';
import type { PrismaClient } from '@prisma/client';

interface FakeState {
  rows: any[];
  createError?: { code: string };
  deleteError?: { code: string };
}

function fakePrisma(state: FakeState): PrismaClient {
  return {
    source: {
      findMany: async () => state.rows,
      create: async ({ data }: any) => {
        if (state.createError) throw state.createError;
        const row = { id: 'generated', ...data, createdAt: new Date() };
        state.rows.push(row);
        return row;
      },
      delete: async ({ where }: any) => {
        if (state.deleteError) throw state.deleteError;
        state.rows = state.rows.filter((r) => r.id !== where.id);
        return { id: where.id };
      }
    }
  } as unknown as PrismaClient;
}

async function buildApp(state: FakeState, rsshubBase = 'https://rsshub.app'): Promise<FastifyInstance> {
  const app = Fastify();
  registerSourceRoutes(app, { prisma: fakePrisma(state), rsshubBase });
  await app.ready();
  return app;
}

describe('source routes', () => {
  let state: FakeState;
  beforeEach(() => {
    state = { rows: [] };
  });

  it('lists sources', async () => {
    state.rows = [{ id: 'a', platform: 'zhihu' }];
    const app = await buildApp(state);
    const res = await app.inject({ method: 'GET', url: '/api/v1/sources' });
    expect(res.statusCode).toBe(200);
    expect(res.json().data).toHaveLength(1);
  });

  it('creates a valid source with generated feed url', async () => {
    const app = await buildApp(state);
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/sources',
      payload: { platform: 'bilibili', platformId: '123', name: 'UP主' }
    });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.data.rssUrl).toBe('https://rsshub.app/bilibili/user/dynamic/123');
    expect(body.data.tags).toEqual([]);
  });

  it('rejects invalid payload', async () => {
    const app = await buildApp(state);
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/sources',
      payload: { platform: 'bilibili' }
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe('validation_failed');
  });

  it('rejects unsupported platform', async () => {
    const app = await buildApp(state);
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/sources',
      payload: { platform: 'weibo', platformId: '1', name: 'n' }
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe('unsupported_platform');
  });

  it('rejects when rsshub base invalid', async () => {
    const app = await buildApp(state, 'not-a-url');
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/sources',
      payload: { platform: 'zhihu', platformId: '1', name: 'n' }
    });
    expect(res.statusCode).toBe(500);
    expect(res.json().error).toBe('invalid_rsshub_base');
  });

  it('maps unique conflict to 409', async () => {
    state.createError = { code: 'P2002' };
    const app = await buildApp(state);
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/sources',
      payload: { platform: 'zhihu', platformId: '1', name: 'n' }
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().error).toBe('source_exists');
  });

  it('deletes an existing source', async () => {
    state.rows = [{ id: 'x' }];
    const app = await buildApp(state);
    const res = await app.inject({ method: 'DELETE', url: '/api/v1/sources/x' });
    expect(res.statusCode).toBe(204);
    expect(state.rows).toHaveLength(0);
  });

  it('maps missing delete to 404', async () => {
    state.deleteError = { code: 'P2025' };
    const app = await buildApp(state);
    const res = await app.inject({ method: 'DELETE', url: '/api/v1/sources/nope' });
    expect(res.statusCode).toBe(404);
    expect(res.json().error).toBe('source_not_found');
  });
});
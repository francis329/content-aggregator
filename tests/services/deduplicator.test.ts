import { describe, it, expect } from 'vitest';
import {
  normalizeTitle,
  exactKey,
  fuzzyKey,
  deduplicate
} from '../../src/services/collector/deduplicator.js';
import type { ParsedContent } from '../../src/services/collector/content-parser.js';

function mk(over: Partial<ParsedContent>): ParsedContent {
  return {
    platform: 'bilibili',
    platformId: 'p1',
    title: '一个足够长的标题内容',
    summary: null,
    content: null,
    coverImage: null,
    url: 'https://bilibili.com/1',
    author: null,
    publishedAt: new Date(0).toISOString(),
    ...over
  };
}

describe('deduplicator', () => {
  it('normalizes titles', () => {
    expect(normalizeTitle('Hello, World! 「测试」')).toBe('helloworld测试');
    expect(normalizeTitle('   ')).toBe('');
  });

  it('exact key combines platform and id', () => {
    expect(exactKey({ platform: 'zhihu', platformId: 'x' })).toBe('zhihu::x');
  });

  it('fuzzy key ignores short titles', () => {
    expect(fuzzyKey({ title: 'abc' })).toBeNull();
    expect(fuzzyKey({ title: '这是一个足够长的标题' })).toHaveLength(40);
  });

  it('removes batch-internal exact duplicates', () => {
    const a = mk({ platformId: 'p1' });
    const b = mk({ platformId: 'p1' });
    const res = deduplicate([a, b]);
    expect(res.unique).toHaveLength(1);
    expect(res.exactDuplicates).toBe(1);
  });

  it('removes exact duplicates against existing', () => {
    const existing = [{ platform: 'bilibili', platformId: 'p1', title: 'x' }];
    const res = deduplicate([mk({ platformId: 'p1' })], existing);
    expect(res.unique).toHaveLength(0);
    expect(res.exactDuplicates).toBe(1);
  });

  it('removes fuzzy duplicates against existing', () => {
    const existing = [
      { platform: 'zhihu', platformId: 'z', title: '这是一个足够长的标题内容' }
    ];
    const res = deduplicate(
      [mk({ platform: 'bilibili', platformId: 'new', title: '这是一个 足够长的标题 内容!' })],
      existing
    );
    expect(res.unique).toHaveLength(0);
    expect(res.fuzzyDuplicates).toBe(1);
  });

  it('keeps distinct contents', () => {
    const res = deduplicate(
      [mk({ platformId: 'a', title: '第一条足够长的内容' })],
      [{ platform: 'zhihu', platformId: 'z', title: '完全不同的另一条长内容' }]
    );
    expect(res.unique).toHaveLength(1);
    expect(res.fuzzyDuplicates).toBe(0);
  });
});
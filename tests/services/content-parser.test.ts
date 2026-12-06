import { describe, it, expect } from 'vitest';
import {
  parseItem,
  parseFeed,
  stripHtml,
  truncate,
  derivePlatformId,
  ContentParseError,
  type RawFeedItem
} from '../../src/services/collector/content-parser.js';

const baseItem: RawFeedItem = {
  title: '一个测试标题',
  link: 'https://www.bilibili.com/video/BV123',
  guid: 'BV123#comment',
  description: '<p>这是 <b>摘要</b> 内容 &amp; 特殊字符</p>',
  'content:encoded': '<div>完整内容</div>',
  pubDate: '2026-01-02T03:04:05Z',
  author: '测试UP主',
  enclosure: { url: 'https://img.example.com/cover.jpg' }
};

describe('content-parser', () => {
  it('strips html and decodes entities', () => {
    expect(stripHtml('<p>Hello &amp; <b>world</b></p>')).toBe('Hello & world');
    expect(stripHtml('a&nbsp;&nbsp;b')).toBe('a b');
    expect(stripHtml(null)).toBe('');
  });

  it('truncates with ellipsis', () => {
    expect(truncate('abcdef', 4)).toBe('abcd…');
    expect(truncate('abc', 10)).toBe('abc');
  });

  it('derives stable platformId, trimming fragment', () => {
    expect(derivePlatformId({ guid: 'BV123#comment' })).toBe('BV123');
    expect(derivePlatformId({ link: 'https://x.com/a' })).toBe('https://x.com/a');
    const h1 = derivePlatformId({ title: 't', pubDate: 'd' });
    const h2 = derivePlatformId({ title: 't', pubDate: 'd' });
    expect(h1).toBe(h2);
    expect(h1).toHaveLength(40);
  });

  it('parses a full item', () => {
    const parsed = parseItem(baseItem);
    expect(parsed.platform).toBe('bilibili');
    expect(parsed.platformId).toBe('BV123');
    expect(parsed.title).toBe('一个测试标题');
    expect(parsed.summary).toBe('这是 摘要 内容 & 特殊字符');
    expect(parsed.content).toBe('完整内容');
    expect(parsed.coverImage).toBe('https://img.example.com/cover.jpg');
    expect(parsed.author).toBe('测试UP主');
    expect(parsed.publishedAt).toBe('2026-01-02T03:04:05.000Z');
  });

  it('honors summaryMax', () => {
    const parsed = parseItem(baseItem, { summaryMax: 3 });
    expect(parsed.summary).toBe('这是…');
  });

  it('falls back to placeholder url when link missing', () => {
    const parsed = parseItem({ title: 't', guid: 'g1' }, { platform: 'zhihu' });
    expect(parsed.url).toContain('placeholder.invalid');
    expect(parsed.platform).toBe('zhihu');
  });

  it('throws when platform cannot be determined', () => {
    expect(() => parseItem({ title: 't', link: 'https://unknown.example/x' })).toThrow(
      ContentParseError
    );
  });

  it('uses epoch when date invalid', () => {
    const parsed = parseItem({ ...baseItem, pubDate: 'garbage', isoDate: undefined });
    expect(parsed.publishedAt).toBe(new Date(0).toISOString());
  });

  it('parseFeed counts failures without throwing', () => {
    const good: RawFeedItem = { title: 'ok', link: 'https://www.zhihu.com/p/1' };
    const bad: RawFeedItem = { title: 'bad', link: 'https://unknown.example/x' };
    const result = parseFeed([good, bad]);
    expect(result.parsed).toHaveLength(1);
    expect(result.failed).toBe(1);
  });
});
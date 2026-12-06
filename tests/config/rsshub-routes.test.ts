import { describe, it, expect } from 'vitest';
import {
  detectPlatformFromUrl,
  buildFeedUrl,
  isValidRssHubBase,
  isSupportedPlatform
} from '../../src/config/rsshub-routes.js';

describe('rsshub-routes', () => {
  it('detects platform from url host', () => {
    expect(detectPlatformFromUrl('https://www.bilibili.com/video/BV1xx')).toBe('bilibili');
    expect(detectPlatformFromUrl('https://b23.tv/abc')).toBe('bilibili');
    expect(detectPlatformFromUrl('https://www.zhihu.com/question/1')).toBe('zhihu');
    expect(detectPlatformFromUrl('https://mp.weixin.qq.com/s/abc')).toBe('wechat');
    expect(detectPlatformFromUrl('https://x.com/user/status/1')).toBe('twitter');
    expect(detectPlatformFromUrl('https://example.com')).toBeNull();
    expect(detectPlatformFromUrl('not a url')).toBeNull();
  });

  it('builds feed url without double slashes', () => {
    expect(buildFeedUrl('https://rsshub.app/', 'bilibili', '123')).toBe(
      'https://rsshub.app/bilibili/user/dynamic/123'
    );
    expect(buildFeedUrl('https://rsshub.app', 'zhihu', 'user-1')).toBe(
      'https://rsshub.app/zhihu/people/activities/user-1'
    );
  });

  it('encodes platformId to avoid path injection', () => {
    expect(buildFeedUrl('https://rsshub.app', 'douyin', 'a/../b')).toBe(
      'https://rsshub.app/douyin/user/a%2F..%2Fb'
    );
  });

  it('validates rsshub base', () => {
    expect(isValidRssHubBase('https://rsshub.app')).toBe(true);
    expect(isValidRssHubBase('http://localhost:1200')).toBe(true);
    expect(isValidRssHubBase('ftp://nope')).toBe(false);
    expect(isValidRssHubBase('nonsense')).toBe(false);
  });

  it('recognizes supported platforms', () => {
    expect(isSupportedPlatform('bilibili')).toBe(true);
    expect(isSupportedPlatform('weibo')).toBe(false);
  });
});
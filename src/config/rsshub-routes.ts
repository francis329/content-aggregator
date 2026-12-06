/**
 * 支持的平台定义与 RSSHub 路由配置
 *
 * RSSHub 路由格式参考: https://docs.rsshub.app/
 * 每个平台定义:
 * - id: 内部平台标识
 * - label: 展示名
 * - route: 由 platformId 构造 RSSHub 路由的函数
 * - hostPatterns: 从原始链接反推平台的域名特征
 */

export type PlatformId =
  | 'bilibili'
  | 'douyin'
  | 'zhihu'
  | 'wechat'
  | 'twitter';

export interface PlatformRoute {
  id: PlatformId;
  label: string;
  /** 由平台内标识构造 RSSHub 路由（不含主机） */
  route: (platformId: string) => string;
  /** 匹配原始内容链接的域名特征 */
  hostPatterns: string[];
}

export const PLATFORM_ROUTES: Record<PlatformId, PlatformRoute> = {
  bilibili: {
    id: 'bilibili',
    label: '哔哩哔哩',
    // 用户动态: /bilibili/user/dynamic/:uid
    route: (uid) => `/bilibili/user/dynamic/${encodeURIComponent(uid)}`,
    hostPatterns: ['bilibili.com', 'b23.tv']
  },
  douyin: {
    id: 'douyin',
    label: '抖音',
    // 用户: /douyin/user/:uid
    route: (uid) => `/douyin/user/${encodeURIComponent(uid)}`,
    hostPatterns: ['douyin.com', 'iesdouyin.com']
  },
  zhihu: {
    id: 'zhihu',
    label: '知乎',
    // 用户动态: /zhihu/people/activities/:id
    route: (id) => `/zhihu/people/activities/${encodeURIComponent(id)}`,
    hostPatterns: ['zhihu.com']
  },
  wechat: {
    id: 'wechat',
    label: '微信公众号',
    // 公众号: /wechat/ce/:id  (需配合 RSSHub 的公众号方案)
    route: (id) => `/wechat/ce/${encodeURIComponent(id)}`,
    hostPatterns: ['mp.weixin.qq.com']
  },
  twitter: {
    id: 'twitter',
    label: 'X (Twitter)',
    route: (id) => `/twitter/user/${encodeURIComponent(id)}`,
    hostPatterns: ['twitter.com', 'x.com']
  }
};

export const SUPPORTED_PLATFORMS = Object.keys(PLATFORM_ROUTES) as PlatformId[];

export function isSupportedPlatform(value: string): value is PlatformId {
  return (SUPPORTED_PLATFORMS as string[]).includes(value);
}

/** 校验一个 RSSHub 基础地址是否形如 http(s)://host */
export function isValidRssHubBase(base: string): boolean {
  try {
    const url = new URL(base);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

/** 从内容原始链接推断平台 */
export function detectPlatformFromUrl(rawUrl: string): PlatformId | null {
  let host: string;
  try {
    host = new URL(rawUrl).hostname.toLowerCase();
  } catch {
    return null;
  }
  for (const platform of SUPPORTED_PLATFORMS) {
    if (PLATFORM_ROUTES[platform].hostPatterns.some((p) => host.endsWith(p))) {
      return platform;
    }
  }
  return null;
}

/** 构造完整的 feed URL */
export function buildFeedUrl(base: string, platform: PlatformId, platformId: string): string {
  const trimmed = base.replace(/\/+$/, '');
  return `${trimmed}${PLATFORM_ROUTES[platform].route(platformId)}`;
}
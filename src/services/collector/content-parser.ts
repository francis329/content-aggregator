/**
 * 内容解析器
 *
 * 将 RSS 条目标准化为内部 Content 结构。
 * 为便于测试，RSS 解析器本身以注入方式传入（生产环境用 fast-xml-parser/rss-parser）。
 */

import { createHash } from 'crypto';
import { detectPlatformFromUrl, type PlatformId } from '../../config/rsshub-routes.js';

/** 原始 RSS 条目（字段名因 feed 生成器而异，这里做宽松映射） */
export interface RawFeedItem {
  title?: string;
  link?: string;
  guid?: string;
  id?: string;
  summary?: string;
  description?: string;
  content?: string;
  'content:encoded'?: string;
  pubDate?: string;
  isoDate?: string;
  pubdate?: string;
  author?: string;
  creator?: string;
  enclosure?: { url?: string; link?: string };
  'media:content'?: { url?: string };
  image?: string;
}

export interface ParsedContent {
  platform: PlatformId;
  platformId: string;
  title: string;
  summary: string | null;
  content: string | null;
  coverImage: string | null;
  url: string;
  author: string | null;
  publishedAt: string; // ISO
}

export class ContentParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ContentParseError';
  }
}

const HTML_TAG = /<[^>]*>/g;

/** 去除 HTML 标签并压缩空白 */
export function stripHtml(input: string | undefined | null): string {
  if (!input) return '';
  return input
    .replace(HTML_TAG, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/** 截断到指定长度（按字符，避免半个 HTML 实体） */
export function truncate(input: string, max: number): string {
  if (input.length <= max) return input;
  return input.slice(0, max).trimEnd() + '…';
}

/**
 * 生成稳定的平台内内容标识。
 * 优先用显式 id/guid；否则用链接；再否则用标题+发布时间的哈希。
 */
export function derivePlatformId(item: RawFeedItem): string {
  const explicit = item.guid || item.id;
  if (explicit && explicit.trim()) {
    // RSSHub 的 guid 常带 # 片段，去掉以保证稳定
    return explicit.split('#')[0].trim();
  }
  if (item.link && item.link.trim()) return item.link.trim();
  const fallback = `${item.title ?? ''}|${item.pubDate ?? item.isoDate ?? item.pubdate ?? ''}`;
  return createHash('sha1').update(fallback).digest('hex');
}

function pickDate(item: RawFeedItem): string {
  const value = item.isoDate || item.pubDate || item.pubdate;
  if (!value) return new Date(0).toISOString();
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? new Date(0).toISOString() : d.toISOString();
}

function pickCover(item: RawFeedItem): string | null {
  return (
    item.enclosure?.url ||
    item['media:content']?.url ||
    item.image ||
    null
  );
}

export interface ParseOptions {
  /** 当无法从链接推断平台时强制指定 */
  platform?: PlatformId;
  /** 摘要最大长度 */
  summaryMax?: number;
}

/** 解析单条原始 RSS 条目 */
export function parseItem(item: RawFeedItem, options: ParseOptions = {}): ParsedContent {
  const url = (item.link || '').trim();
  const platform = options.platform ?? (url ? detectPlatformFromUrl(url) : null);

  if (!platform) {
    throw new ContentParseError('Unable to determine platform for item');
  }
  // 无 url 时仍可用 guid 构造占位，但要求有标题
  const platformId = derivePlatformId(item);
  if (!platformId) {
    throw new ContentParseError('Unable to derive platformId for item');
  }

  const rawSummary = stripHtml(item.summary || item.description || '');
  const rawContent = stripHtml(item['content:encoded'] || item.content || '');
  const summary = rawSummary ? truncate(rawSummary, options.summaryMax ?? 200) : null;
  const title = stripHtml(item.title) || '(无标题)';

  return {
    platform,
    platformId,
    title,
    summary,
    content: rawContent || null,
    coverImage: pickCover(item),
    url: url || `https://placeholder.invalid/${platform}/${platformId}`,
    author: item.author || item.creator || null,
    publishedAt: pickDate(item)
  };
}

/** 解析整个 feed */
export function parseFeed(
  items: RawFeedItem[],
  options: ParseOptions = {}
): { parsed: ParsedContent[]; failed: number } {
  const parsed: ParsedContent[] = [];
  let failed = 0;
  for (const item of items) {
    try {
      parsed.push(parseItem(item, options));
    } catch {
      failed += 1;
    }
  }
  return { parsed, failed };
}
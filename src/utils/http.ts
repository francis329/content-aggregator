/**
 * 生产环境 HTTP / RSS 适配器
 *
 * 将原生 fetch 与轻量 XML 解析包装成 collector 需要的注入接口。
 */

import type { HttpFetcher, RssParser } from '../services/collector/rss-fetcher.js';
import type { RawFeedItem } from '../services/collector/content-parser.js';

/** 基于原生 fetch 的实现，带超时 */
export function createNodeFetcher(): HttpFetcher {
  return async (url, init) => {
    const controller = new AbortController();
    const timeout = init?.timeoutMs ? setTimeout(() => controller.abort(), init.timeoutMs) : null;
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: { 'user-agent': 'content-aggregator/0.1 (+https://github.com/francis329)' }
      });
      return {
        ok: res.ok,
        status: res.status,
        text: () => res.text()
      };
    } finally {
      if (timeout) clearTimeout(timeout);
    }
  };
}

function decodeXmlEntities(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

/** 取标签内容（首个匹配） */
function tag(xml: string, name: string): string | undefined {
  const re = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i');
  const m = xml.match(re);
  return m ? decodeXmlEntities(m[1]).trim() : undefined;
}

/** 取带命名空间的标签，如 content:encoded */
function nsTag(xml: string, name: string): string | undefined {
  const re = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i');
  const m = xml.match(re);
  return m ? decodeXmlEntities(m[1]).trim() : undefined;
}

function attr(xml: string, tagName: string, attrName: string): string | undefined {
  const re = new RegExp(`<${tagName}[^>]*\\s${attrName}="([^"]*)"`, 'i');
  const m = xml.match(re);
  return m ? decodeXmlEntities(m[1]) : undefined;
}

/**
 * 轻量 RSS/Atom 解析器。
 * 只提取采集需要的字段，避免引入重量级依赖。
 */
export function createRssParser(): RssParser {
  return async (xml) => {
    const items: RawFeedItem[] = [];
    // RSS: <item>…</item>; Atom: <entry>…</entry>
    const blocks =
      xml.match(/<item(?:\s[^>]*)?>[\s\S]*?<\/item>/gi) ??
      xml.match(/<entry(?:\s[^>]*)?>[\s\S]*?<\/entry>/gi) ??
      [];

    for (const block of blocks) {
      const link =
        tag(block, 'link') ||
        attr(block, 'link', 'href') ||
        undefined;

      items.push({
        title: tag(block, 'title'),
        link,
        guid: tag(block, 'guid') || tag(block, 'id'),
        description: tag(block, 'description') || tag(block, 'summary'),
        content: nsTag(block, 'content:encoded') || tag(block, 'content'),
        pubDate: tag(block, 'pubDate') || tag(block, 'published') || tag(block, 'updated'),
        isoDate: tag(block, 'isoDate'),
        author: tag(block, 'author') || tag(block, 'creator'),
        enclosure: attr(block, 'enclosure', 'url')
          ? { url: attr(block, 'enclosure', 'url') }
          : undefined,
        'media:content': attr(block, 'media:content', 'url')
          ? { url: attr(block, 'media:content', 'url') }
          : undefined
      });
    }
    return items;
  };
}
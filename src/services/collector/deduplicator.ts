/**
 * 去重服务
 *
 * 两条防线：
 * 1) 精确去重：同一 (platform, platformId) 视为同一内容
 * 2) 近似去重：跨源转发的同一内容，用规范化标题 + 链接哈希识别
 */

import { createHash } from 'crypto';
import type { ParsedContent } from './content-parser.js';
import { stripHtml } from './content-parser.js';

/** 规范化标题：去 HTML、去空白、去标点、转小写 */
export function normalizeTitle(title: string): string {
  return stripHtml(title)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '')
    .trim();
}

/** 内容指纹：平台+平台ID */
export function exactKey(c: { platform: string; platformId: string }): string {
  return `${c.platform}::${c.platformId}`;
}

/** 近似指纹：规范化标题（忽略长度过短者） */
export function fuzzyKey(c: Pick<ParsedContent, 'title'>): string | null {
  const norm = normalizeTitle(c.title);
  if (norm.length < 6) return null;
  return createHash('sha1').update(norm).digest('hex');
}

export interface DedupExisting {
  platform: string;
  platformId: string;
  title: string;
}

export interface DedupResult {
  unique: ParsedContent[];
  exactDuplicates: number;
  fuzzyDuplicates: number;
}

/**
 * 对一批抓取内容去重。
 * - 批内去重（自身重复）
 * - 与已有库存去重（exactKey / fuzzyKey）
 */
export function deduplicate(
  incoming: ParsedContent[],
  existing: DedupExisting[] = []
): DedupResult {
  const seenExact = new Set(existing.map(exactKey));
  const seenFuzzy = new Set<string>();
  for (const e of existing) {
    const fk = fuzzyKey(e);
    if (fk) seenFuzzy.add(fk);
  }

  const unique: ParsedContent[] = [];
  let exactDuplicates = 0;
  let fuzzyDuplicates = 0;

  for (const item of incoming) {
    const ek = exactKey(item);
    if (seenExact.has(ek)) {
      exactDuplicates += 1;
      continue;
    }
    const fk = fuzzyKey(item);
    if (fk && seenFuzzy.has(fk)) {
      fuzzyDuplicates += 1;
      continue;
    }

    seenExact.add(ek);
    if (fk) seenFuzzy.add(fk);
    unique.push(item);
  }

  return { unique, exactDuplicates, fuzzyDuplicates };
}
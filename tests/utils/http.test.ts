import { describe, it, expect } from 'vitest';
import { createRssParser } from '../../src/utils/http.js';

const rss = `<?xml version="1.0"?>
<rss><channel>
  <item>
    <title><![CDATA[第一篇 &amp; 内容]]></title>
    <link>https://www.zhihu.com/p/1</link>
    <guid>1</guid>
    <description>摘要</description>
    <content:encoded><![CDATA[<p>正文</p>]]></content:encoded>
    <pubDate>Wed, 01 Jan 2026 00:00:00 GMT</pubDate>
    <author>作者</author>
    <enclosure url="https://img.example/c.jpg" type="image/jpeg"/>
  </item>
  <item>
    <title>第二篇</title>
    <link>https://www.zhihu.com/p/2</link>
    <guid>2</guid>
  </item>
</channel></rss>`;

const atom = `<?xml version="1.0"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <entry>
    <title>Atom 条目</title>
    <link href="https://x.com/user/status/9"/>
    <id>9</id>
    <summary>摘要</summary>
    <published>2026-01-02T03:04:05Z</published>
  </entry>
</feed>`;

describe('rss parser', () => {
  it('parses RSS items with cdata, entities and enclosure', async () => {
    const items = await createRssParser()(rss);
    expect(items).toHaveLength(2);
    expect(items[0].title).toBe('第一篇 & 内容');
    expect(items[0].link).toBe('https://www.zhihu.com/p/1');
    expect(items[0].guid).toBe('1');
    expect(items[0].description).toBe('摘要');
    expect(items[0].content).toBe('<p>正文</p>');
    expect(items[0].pubDate).toBe('Wed, 01 Jan 2026 00:00:00 GMT');
    expect(items[0].author).toBe('作者');
    expect(items[0].enclosure?.url).toBe('https://img.example/c.jpg');
  });

  it('parses Atom entries with href links', async () => {
    const items = await createRssParser()(atom);
    expect(items).toHaveLength(1);
    expect(items[0].title).toBe('Atom 条目');
    expect(items[0].link).toBe('https://x.com/user/status/9');
    expect(items[0].guid).toBe('9');
    expect(items[0].pubDate).toBe('2026-01-02T03:04:05Z');
  });

  it('returns empty array for feed without items', async () => {
    const items = await createRssParser()('<rss><channel></channel></rss>');
    expect(items).toHaveLength(0);
  });
});
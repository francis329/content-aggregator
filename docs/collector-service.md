# 采集服务（Collector Service）

v0.1.0 的核心：从 RSSHub 抓取多平台内容，标准化、去重、落库。

## 模块划分

| 模块 | 文件 | 职责 |
| --- | --- | --- |
| 平台路由 | `src/config/rsshub-routes.ts` | 平台定义、路由构造、URL 反推平台 |
| 内容解析 | `src/services/collector/content-parser.ts` | 把 RSS 条目标准化为内部结构 |
| 去重 | `src/services/collector/deduplicator.ts` | 精确去重 + 近似去重 |
| 抓取 | `src/services/collector/rss-fetcher.ts` | HTTP 拉取 + 重试 + 超时 |
| 编排 | `src/services/collector/collector-service.ts` | 抓取→去重→落库→更新源状态 |
| 存储适配 | `src/services/collector/prisma-store.ts` | Prisma 落地 |
| HTTP/解析适配 | `src/utils/http.ts` | 原生 fetch 与轻量 RSS/Atom 解析 |
| 定时任务 | `src/workers/collector-worker.ts` | BullMQ 定时采集 |
| 管理 API | `src/api/sources.ts` | 订阅源增删查 |

## 数据流

```
RSSHub ──HTTP──> rss-fetcher ──> content-parser ──> deduplicator ──> prisma-store
                                                                         │
                                          markSourceSuccess / markSourceFailure
                                                                         │
                                                                      Source 状态
```

## 关键约定

### 1. 依赖注入

`rss-fetcher` / `collector-service` / 存储层全部通过接口注入 HTTP、RSS 解析器与
Prisma 客户端。这样单元测试无需真实网络或数据库，也让生产实现可替换。

```ts
await collectAll(store, {
  rsshubBase: 'https://rsshub.app',
  http: createNodeFetcher(),
  parser: createRssParser()
});
```

### 2. 幂等与去重

- **精确键**：`platform::platformId`
- **近似键**：规范化标题（去 HTML、去标点、去空白、小写）的 SHA1
- 短标题（归一化后 < 6 字符）不参与近似去重，避免误杀
- 数据库层 `@@unique([platform, platformId])` 作为最后一道防线，冲突（P2002）静默跳过

### 3. 失败处理

- 网络错误、HTTP 5xx、429 会指数退避重试（默认最多 3 次）
- HTTP 4xx（除 429）不重试
- 单源超时（默认 15s）不会拖垮整批
- 连续失败达到阈值（默认 3）的源自动停用（`isActive=false`）

### 4. 内容规范化

- 去除 HTML 标签并解码常见实体
- 摘要按 `summaryMax`（默认 200）截断
- 发布时间无法解析时回落到 Unix epoch，保证字段非空
- 缺链接时使用 `placeholder.invalid` 占位，仍可凭 guid 去重

## 管理 API

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/v1/sources` | 列出所有订阅源 |
| POST | `/api/v1/sources` | 创建订阅源（校验平台与 RSSHub 地址） |
| DELETE | `/api/v1/sources/:id` | 删除订阅源 |

创建示例：

```json
POST /api/v1/sources
{
  "platform": "bilibili",
  "platformId": "123456",
  "name": "某UP主",
  "category": "tech",
  "tags": ["前端"]
}
```

响应包含由 RSSHub 基址生成的 `rssUrl`。

错误码：

- `400 validation_failed`：请求体字段缺失/类型错误
- `400 unsupported_platform`：平台不在支持列表
- `409 source_exists`：同平台同 ID 已存在
- `500 invalid_rsshub_base`：环境配置的 RSSHub 地址非法
- `404 source_not_found`：删除不存在的源

## 环境变量

| 变量 | 说明 |
| --- | --- |
| `RSSHUB_URL` | RSSHub 基址，默认 `https://rsshub.app` |
| `REDIS_URL` | 设置后启用定时采集 Worker |
| `COLLECT_INTERVAL_MS` | 采集间隔，默认 15 分钟 |

## 测试

```bash
npm test                 # 运行
npm run test:coverage    # 运行并检查覆盖率（阈值 70%）
```

覆盖：平台路由、内容解析、去重、抓取重试/超时、采集编排、Prisma 适配、管理 API。

## 已知边界（v0.1.0）

- 尚未实现「每源保留最近 N 条」的裁剪，交由后续版本
- 公众号路由依赖 RSSHub 端方案，可能需要额外 Cookie/配置
- 未做 HTTP 缓存与条件请求（ETag/Last-Modified）
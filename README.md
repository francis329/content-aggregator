# 内容聚合推荐系统

一个智能的多平台内容聚合和推荐系统，解决信息过载问题。

## 系统架构

```
┌─────────────────────────────────────────┐
│         Content Aggregation System       │
├─────────────────────────────────────────┤
│  1. Data Collection Layer                │
│     - RSSHub Adapter (多平台)            │
│     - Custom Crawlers (补充爬虫)         │
│     - Content Parser (统一解析)          │
├─────────────────────────────────────────┤
│  2. Storage Layer                        │
│     - PostgreSQL (内容、用户、订阅)      │
│     - Redis (缓存、队列、会话)           │
├─────────────────────────────────────────┤
│  3. AI Processing Layer                  │
│     - Quality Scorer (内容质量评分)      │
│     - Deduplicator (去重)                │
│     - Recommender (个性化推荐)           │
├─────────────────────────────────────────┤
│  4. Delivery Layer                       │
│     - WeChat Service Account             │
│     - Telegram Bot (可选)                │
│     - Email Service (可选)               │
├─────────────────────────────────────────┤
│  5. API & Frontend Layer                 │
│     - RESTful API                        │
│     - Web Dashboard                      │
│     - Mobile Responsive UI               │
└─────────────────────────────────────────┘
```

## 核心功能

### 1. 多平台内容聚合

- **Bilibili**: 视频动态、UP主更新
- **抖音**: 创作者内容
- **知乎**: 回答、文章、想法
- **微信公众号**: 文章更新
- **Twitter/X**: 推文（未来扩展）

### 2. AI智能筛选

- **质量评分**: 基于内容质量、相关性、原创性
- **去重**: 识别相似/重复内容
- **个性化推荐**: 根据用户兴趣和历史行为

### 3. 混合推送模式

- **实时推送**: 高质量/重要内容立即推送
- **定时摘要**: 每日/每周精选摘要
- **主动浏览**: Web界面浏览全部内容

### 4. 用户管理

- **订阅管理**: 添加/删除订阅源
- **偏好设置**: 内容类型、推送频率
- **历史记录**: 浏览、点赞、收藏

## 技术栈

### 后端

- **Runtime**: Node.js 20+
- **Framework**: Fastify (高性能)
- **Language**: TypeScript
- **ORM**: Prisma
- **Database**: PostgreSQL 15+
- **Cache**: Redis 7+
- **Queue**: BullMQ

### AI/ML

- **LLM**: 开源决策模型（如 Llama、Qwen）
- **Embedding**: BGE-M3 (多语言)
- **Vector DB**: pgvector (PostgreSQL extension)

### 前端

- **Framework**: React + Vite
- **UI**: TailwindCSS + shadcn/ui
- **State**: Zustand
- **Data Fetching**: TanStack Query

### DevOps

- **Container**: Docker + Docker Compose
- **CI/CD**: GitHub Actions
- **Monitoring**: Prometheus + Grafana
- **Logging**: Winston + Loki

## 快速开始

### 使用 AI Harness 开发

本项目使用 AI Harness 进行开发，遵循版本合约和证据驱动的方式：

```bash
# 1. 初始化项目
npm install

# 2. 启动开发环境
docker-compose up -d

# 3. 创建新功能（使用 Harness）
cd ../ai-harness
npm run harness:new -- --name "rss-collector" --version "v0.1.0"

# 4. 在 worktree 中开发
cd .worktrees/v0.1.0

# 5. 运行质量门禁
npm run harness:verify -- --version v0.1.0
```

### 手动开发（传统方式）

```bash
# 1. 安装依赖
npm install

# 2. 配置环境变量
cp .env.example .env

# 3. 启动数据库
docker-compose up -d postgres redis

# 4. 运行数据库迁移
npm run db:migrate

# 5. 启动开发服务器
npm run dev
```

## 项目结构

```
content-aggregator/
├── src/
│   ├── api/              # API路由
│   │   ├── content.ts    # 内容相关接口
│   │   ├── subscription.ts # 订阅管理
│   │   └── user.ts       # 用户管理
│   ├── services/         # 业务逻辑
│   │   ├── collector/    # 内容采集
│   │   ├── ai/           # AI处理
│   │   ├── delivery/     # 内容推送
│   │   └── storage/      # 数据存储
│   ├── models/           # 数据模型
│   ├── workers/          # 后台任务
│   ├── utils/            # 工具函数
│   └── index.ts          # 入口文件
├── tests/                # 测试文件
├── scripts/              # 脚本工具
├── docs/                 # 文档
├── prisma/               # 数据库Schema
└── docker-compose.yml    # Docker配置
```

## 开发路线图

### Phase 1: MVP (v0.1.0) - 2周

- [x] 项目架构设计
- [ ] RSSHub集成
- [ ] 基础数据模型
- [ ] 内容采集服务
- [ ] 简单的Web展示

### Phase 2: AI能力 (v0.2.0) - 3周

- [ ] 内容质量评分
- [ ] 去重算法
- [ ] 个性化推荐
- [ ] 向量搜索

### Phase 3: 推送服务 (v0.3.0) - 2周

- [ ] 微信服务号集成
- [ ] 推送策略引擎
- [ ] 用户偏好管理

### Phase 4: 完整功能 (v0.4.0) - 3周

- [ ] 完整的Web Dashboard
- [ ] 移动端适配
- [ ] 数据统计分析
- [ ] 性能优化

## 贡献指南

本项目使用 AI Harness 进行开发，请遵循以下流程：

1. 创建版本合约定义需求
2. 在隔离的worktree中开发
3. 运行质量门禁验证
4. 提交PR并附带证据报告

详见 [CONTRIBUTING.md](./docs/CONTRIBUTING.md)

## License

MIT

# 留白 · Field Notes

一套可直接发布的中文个人博客与轻量内容后台。公开站点强调长文阅读；受保护的 `/studio` 集中处理写作、草稿、定时发布、SEO、站点资料和订阅读者。

## 已完成

- 编辑部风格的响应式首页、文章归档、长文页与 About 页面
- D1 持久化内容模型：文章、站点资料、所有者身份、邮件订阅
- 写作台：文章新建、编辑、删除、草稿、定时发布、归档、精选与封面色彩
- 站点设置：中英文站名、主张、介绍、About 正文与联系邮箱
- 服务端保护：ChatGPT 登录 + 首位所有者认领，所有写操作再次校验身份
- Markdown 安全渲染、RSS、动态 Open Graph / X 分享卡、SEO 字段
- 三篇可在后台继续编辑的初始文章

## 架构

- Vinext / React 19 / Cloudflare Workers
- Cloudflare D1 + Drizzle schema / migration
- Sites 托管与平台提供的 Sign in with ChatGPT
- 无外部 CMS 账号、数据库账号或客户端密钥

公开页面在 D1 尚未接通时会使用内置文章作为只读回退；部署后 D1 会自动初始化并写入同一组内容。

## 本地运行

需要 Node.js `>=22.13.0`。

```bash
npm install
npm run dev
```

常用校验：

```bash
npm run db:generate
npm run build
npm run lint
npx tsc --noEmit
node --test tests/rendered-html.test.mjs
```

## 后台所有权

`/studio` 使用托管平台负责的 ChatGPT 登录。数据库第一次收到已登录访问时，会原子地把该用户记录为站点所有者；此后的页面和 API 只接受同一用户。

新部署建议先保持私有，站点创建者首次打开 `/studio` 完成所有者认领后，再根据需要调整公开访问策略。公开文章不要求登录。

## 内容模型与迁移

文章数据保留稳定 ID、Slug、Markdown 正文、主题、状态、发布时间、精选标记、封面色彩与独立 SEO 字段。页面通过统一 `BlogPost` / `SiteSettings` 类型消费内容，因此以后切换到 Payload、Ghost 或 Sanity 时，公开页面不需要整体重写。

调研结论是：若未来需要多人协作、媒体库、版本回滚和细粒度权限，Payload 是最自然的升级方向；如果会员、付费订阅和邮件投递成为核心，则优先迁移到 Ghost。

# 留白 · Field Notes

[线上博客](https://jianhao3776.github.io/liubai-field-notes/) · [写作台](https://jianhao3776.github.io/liubai-field-notes/studio/) · [发布记录](https://github.com/jianhao3776/liubai-field-notes/actions)

一套由 GitHub 托管的中文个人博客。公开页面部署在 GitHub Pages；文章、站点设置、版本历史与发布记录都由同一个仓库管理，不依赖数据库账号或客户端密钥。

## 已完成

- 编辑部风格的响应式首页、文章归档、长文、About、RSS 与分享卡
- Markdown 内容后台：新建、编辑、删除、草稿、精选与 SEO 字段
- GitHub Actions 自动构建发布，保留完整版本历史与回滚能力
- `/studio/` 提供新建文章、管理内容、修改设置和查看发布状态的入口
- 适配桌面与移动端的 404 和无障碍跳转
- 三篇可继续在线编辑的初始文章

## 架构

- `content/posts/*.md`：文章内容
- `content/site.json`：站点资料
- `scripts/build-pages.mjs`：无第三方运行时依赖的静态生成器
- `.github/workflows/pages.yml`：GitHub Pages 自动发布

原有 Vinext、D1 与写作台实现仍保留在 `app/`、`db/` 中，便于以后迁移到支持服务端运行的托管平台；当前公开站点不依赖它们。

## 本地运行

需要 Node.js `>=22.13.0`。

```bash
npm install
npm run build:pages
```

生成结果位于被忽略的 `site-dist/`。本地动态版本仍可用 `npm run dev` 运行。

## 发布文章

访问线上 `/studio/`，选择“新建文章”或“管理文章”。在 GitHub 中提交 Markdown 后，自动发布通常会在数分钟内完成。

字段说明与写作约定见 [`content/README.md`](content/README.md)。

## 完整校验

```bash
npm run db:generate
npm run build:pages
npm run build
npm run lint
npx tsc --noEmit
node --test tests/*.test.mjs
```

## 内容模型与迁移

文章保留稳定 ID、Slug、Markdown 正文、主题、状态、发布时间、精选标记、封面色彩与独立 SEO 字段。内容全部是可移植的文本文件，以后切换到 Payload、Ghost 或 Sanity 时无需从私有数据库导出。

调研结论是：若未来需要多人协作、媒体库、版本回滚和细粒度权限，Payload 是最自然的升级方向；如果会员、付费订阅和邮件投递成为核心，则优先迁移到 Ghost。

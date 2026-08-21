# 留白 · Field Notes

[线上博客](https://jianhao3776.github.io/liubai-field-notes/) · [写作台](https://jianhao3776.github.io/liubai-field-notes/studio/) · [发布记录](https://github.com/jianhao3776/liubai-field-notes/actions)

一套由 GitHub 托管的中文个人博客。公开页面部署在 GitHub Pages；日常写作可以在飞书完成，代码、构建与发布记录由 GitHub 管理。

## 已完成

- 编辑部风格的响应式首页、文章归档、长文、About、RSS 与分享卡
- 飞书内容后台：多维表格管理状态与 SEO，飞书文档编辑正文、图片和视频
- Markdown 仍可作为无飞书凭据时的本地内容源
- GitHub Actions 自动构建发布；代码与配置由 Git 版本化，文章历史由飞书保留
- `/studio/` 提供飞书配置、内容模型与发布状态入口
- 适配桌面与移动端的 404 和无障碍跳转
- 三篇可继续在线编辑的初始文章

## 架构

- `content/posts/*.md`：尚未启用飞书时的内置文章与离线后备
- `content/feishu.config.json`：飞书多维表格字段映射
- `content/site.json`：站点资料
- `scripts/sync-feishu.mjs`：飞书 Base、Docx 与媒体同步器
- `scripts/build-pages.mjs`：无第三方运行时依赖的静态生成器
- `.github/workflows/pages.yml`：飞书定时同步与 GitHub Pages 自动发布

原有 Vinext、D1 与写作台实现仍保留在 `app/`、`db/` 中，便于以后迁移到支持服务端运行的托管平台；当前公开站点不依赖它们。

## 本地运行

需要 Node.js `>=22.13.0`。

```bash
npm install
npm run build:pages
```

生成结果位于被忽略的 `site-dist/`。本地动态版本仍可用 `npm run dev` 运行。

## 发布文章

推荐直接使用飞书：在多维表格管理元数据，在对应飞书文档写正文、插入图片或上传视频；状态改成“已发布”后会自动同步上线。一次性配置步骤见[飞书写作后台](docs/FEISHU_CMS.md)。

没有配置飞书时，线上 `/studio/` 会提供接入指南、发布状态和 GitHub Markdown 入口；它不是内嵌编辑器。提交 Markdown 到 `main` 后仍会自动发布。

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

文章保留稳定 ID、Slug、Markdown 中间格式、主题、状态、发布时间、精选标记、封面色彩与独立 SEO 字段。飞书是编辑源，生成层保持可移植；以后切换到 Payload、Ghost 或 Sanity 时不需要改前台页面。

调研结论是：若未来需要多人协作、媒体库、版本回滚和细粒度权限，Payload 是最自然的升级方向；如果会员、付费订阅和邮件投递成为核心，则优先迁移到 Ghost。

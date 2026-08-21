# 飞书写作后台

这套接入把飞书作为日常内容后台，把 GitHub 作为代码与发布系统：

```text
飞书多维表格（标题、状态、发布时间）
        ↓
飞书文档（正文、图片、视频、附件）
        ↓ 每 15 分钟 / 手动触发
GitHub Actions（同步、校验、静态构建）
        ↓
GitHub Pages
```

同步不依赖付费服务器。飞书临时下载链接不会写入网页；图片和视频会在每次构建时复制进 GitHub Pages 发布产物。

## 一次性配置

### 1. 创建飞书自建应用

在[飞书开放平台](https://open.feishu.cn/app)创建企业自建应用，为应用开通以下权限并发布一个可用版本：

- `base:record:retrieve`：读取多维表格记录
- `docx:document:readonly`：读取新版飞书文档
- `docs:document.media:download`：下载文档内图片、视频和附件

### 2. 建立文章多维表格

新建一个 Base 数据表，并按下表创建字段。字段名可以在 [`content/feishu.config.json`](../content/feishu.config.json) 中调整。

| 字段 | 飞书类型 | 填写规则 |
|---|---|---|
| 标题 | 单行文本 | 必填 |
| Slug | 单行文本 | 必填；只用小写英文、数字和连字符 |
| 状态 | 单选 | `草稿`、`已发布` 或 `下线` |
| 正文文档 | 超链接 | 粘贴对应的 `/docx/...` 飞书文档链接 |
| 摘要 | 多行文本 | 可空；为空时从正文生成 |
| 主题 | 单选 | 例如“产品”“技术”“日常观察” |
| 精选 | 复选框 | 最多一篇开启 |
| 封面色 | 单选 | `cobalt`、`saffron`、`sage`、`ink` |
| 发布时间 | 日期 | 必填，建议包含具体时间；只用于展示和排序，不代表预约发布 |
| 阅读分钟 | 数字 | 可空；为空时自动估算 |
| 文章标识 | 单行文本 | 可空；默认使用飞书 record ID |
| SEO 标题 | 单行文本 | 可空 |
| SEO 描述 | 多行文本 | 可空 |

多维表格 URL 通常类似：

```text
https://example.feishu.cn/base/<APP_TOKEN>?table=<TABLE_ID>
```

复制其中的 `APP_TOKEN` 和 `TABLE_ID`，不要把应用密钥写进仓库文件。

请使用 URL 为 `/base/...` 的独立 Base。若 Base 位于知识库、地址为 `/wiki/...`，URL 中的 wiki token 不是 `APP_TOKEN`，不能直接填入；最省事的做法是把文章表复制为独立 Base。

Base 建好后，在右上角 **… → 更多 → 添加文档应用**（不同客户端可能直接显示“添加文档应用”），搜索第 1 步发布的自建应用并授予访问权限。若 Base 开启了高级权限，应用必须拥有目标 Base 的“可管理”权限；否则接口可能成功但返回空数据。个人博客建议直接关闭 Base 高级权限。搜索不到应用时，先确认应用版本已发布并通过本企业管理员审核。

### 3. 配置 GitHub Secrets

打开仓库的 [Actions Secrets 设置](https://github.com/jianhao3776/liubai-field-notes/settings/secrets/actions)，依次新增：

| Secret | 内容 |
|---|---|
| `FEISHU_APP_ID` | 自建应用 App ID |
| `FEISHU_APP_SECRET` | 自建应用 App Secret |
| `FEISHU_BITABLE_APP_TOKEN` | Base URL 中的 App Token |
| `FEISHU_BITABLE_TABLE_ID` | Base URL 中的 Table ID |

再到仓库的 **Settings → Secrets and variables → Actions → Variables** 新增 `FEISHU_CMS_ENABLED=true`。它是防误删开关：启用后，任何 Secrets 缺失都会中止发布，而不会静默退回内置文章。

可选变量：

- `FEISHU_MAX_MEDIA_MB`：单个媒体上限，默认 75，且必须小于 100。
- `FEISHU_MAX_TOTAL_MEDIA_MB`：单次站点媒体总量上限，默认 700，且必须小于 900，给 GitHub Pages 的 1 GB 站点上限留出页面与样式空间。
- `FEISHU_ALLOW_EMPTY=true`：只有确认要撤下所有飞书文章时才临时开启；默认拒绝“0 篇已发布”，避免高级权限配置错误造成整站清空。

### 4. 首次发布

先在 Base 中准备至少一篇“已发布”文章，再打开仓库的 [Deploy GitHub Pages 工作流](https://github.com/jianhao3776/liubai-field-notes/actions/workflows/pages.yml)，选择 **Run workflow**。绿色勾号出现后，飞书中所有“已发布”文章就会出现在[线上博客](https://jianhao3776.github.io/liubai-field-notes/)；之后每 15 分钟自动同步一次。飞书首次成功同步后，它会成为唯一文章源；仓库内置的三篇示例 Markdown 不再混入网站。

## 日常使用

1. 在飞书中新建一篇新版文档，在文档 **… → 更多 → 添加文档应用** 中把自建应用设为“可阅读”，再写正文。
2. 图片直接拖进文档；本地视频请以文件/附件块上传 MP4（H.264），默认单文件不超过 75 MB。
3. 在文章 Base 新建一行，填写标题、Slug 等信息，并把文档链接粘到“正文文档”。
4. 写作期间保持“草稿”。准备好后改成“已发布”；不论“发布时间”是否在未来，下一次同步都会立即上线。
5. 等待自动同步，或在 GitHub Actions 中手动点 **Run workflow** 立即发布。
6. 需要撤稿时把状态改成“下线”或“草稿”；下次同步会从当前网站移除。

草稿的文档 API 不会被读取，也不会进入公开的 Pages 产物。

站名、About 文案和联系入口仍由 GitHub 的 [`content/site.json`](../content/site.json) 管理；飞书负责文章，不负责这些全站设置。

## 图片、视频和附件

- 图片块会生成响应式图片并显示飞书图注。
- 飞书文档内以文件/附件块上传的 MP4、WebM 视频会同步，网页使用原生播放器且不自动播放；推荐 MP4（H.264）。
- Bilibili、YouTube、Vimeo、西瓜视频和优酷的受信播放器链接可以作为外链视频嵌入；其他域名会降级为普通链接。
- 非图片、非视频附件会显示为下载链接。
- 飞书返回的 24 小时临时链接不会持久化到文章。
- 已校验的历史媒体会按素材指纹写入 GitHub Actions 缓存；连续同步不会反复从飞书下载同一素材，新增或移除媒体后会立即生成新的缓存版本。
- 大视频更适合放在 Bilibili 等视频平台后嵌入。GitHub Pages 不适合承担大型视频分发。

## 发布与故障规则

- `main` 分支有代码变动时，会先同步飞书（已配置时）再发布。
- 首次未启用飞书时，定时任务缺少全部 Secrets 会安全跳过；`FEISHU_CMS_ENABLED=true` 后，缺少任一 Secret 都会拒绝发布。
- 手动发布缺少 Secrets 时明确失败并列出缺少的名称，不显示任何密钥值。
- 飞书接口、字段校验、重复 Slug、媒体下载或静态构建任一步失败，都不会部署半成品。
- GitHub 的定时任务可能延迟；公共仓库长时间没有活动时，GitHub 也可能暂停 schedule。此时先在 Actions 工作流页点击 **Enable workflow**，再手动运行一次。

## 常见错误

- **0 篇已发布**：检查状态字段、Base 是否开启高级权限以及应用是否有“可管理”权限。确实要清空时才设置 `FEISHU_ALLOW_EMPTY=true`。
- **HTTP 403**：Base 或某篇 Docx 没有通过“添加文档应用”授权给自建应用。
- **缺少 documentToken**：粘贴了 `/wiki/...` 或旧文档链接；“正文文档”必须是新版 `/docx/...` 链接。
- **重复 Slug / 多篇精选**：整次发布会停止。修正表格后重新运行工作流即可，线上保留上一个成功版本。

## 本地调试

把四个变量写入本地且不提交的 `.env.local`，用 Node.js 的环境文件参数执行：

```bash
node --env-file=.env.local scripts/sync-feishu.mjs
npm run build:pages
```

飞书生成的 `content/feishu/` 与 `public/media/feishu/` 已加入 `.gitignore`，不会把大视频写进 Git 历史。代码和配置由 GitHub 管理，内容原件与版本历史由飞书管理，发布记录和产物由 GitHub Pages 管理。

## 官方接口依据

- [获取 tenant_access_token](https://open.feishu.cn/document/server-docs/authentication-management/access-token/tenant_access_token_internal)
- [查询多维表格记录](https://open.feishu.cn/document/uAjLw4CM/ukTMukTMukTM/reference/bitable-v1/app-table-record/search)
- [获取文档所有块](https://open.feishu.cn/document/server-docs/docs/docs/docx-v1/document/list)
- [下载云文档素材](https://open.feishu.cn/document/server-docs/docs/drive-v1/media/download)
- [GitHub Actions Secrets](https://docs.github.com/en/actions/concepts/security/secrets)

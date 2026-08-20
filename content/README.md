# 留白内容后台

公开站点使用这里的 Markdown 作为唯一内容源。提交到 `main` 后，GitHub Actions 会自动构建并发布。

## 发布文章

1. 复制 `posts/` 中任一文件，或在 GitHub 中选择 **Add file → Create new file**。
2. 文件名和 `slug` 使用小写英文、数字与连字符，例如 `a-slower-kind-of-progress.md`。
3. `status: "published"` 会公开文章；其他值不会出现在站点中。
4. `featured: true` 会把文章放到首页主推荐位，同时只保留一篇为 `true`。
5. 提交修改，等待仓库 **Actions** 页面出现绿色勾号。

可用封面色：`cobalt`、`saffron`、`sage`、`ink`。

站名、介绍、联系入口等全局内容位于 [`site.json`](site.json)。

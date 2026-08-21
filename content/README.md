# 留白内容后台

公开站点支持两种互斥内容源：尚未配置飞书时使用这里的 Markdown；飞书首次成功同步后，改用多维表格 + 飞书文档，并由飞书控制整份文章列表。完整配置见 [`docs/FEISHU_CMS.md`](../docs/FEISHU_CMS.md)。提交到 `main` 或飞书定时同步后，GitHub Actions 会自动构建并发布。

## 发布文章

1. 复制 `posts/` 中任一文件，或在 GitHub 中选择 **Add file → Create new file**。
2. 文件名和 `slug` 使用小写英文、数字与连字符，例如 `a-slower-kind-of-progress.md`。
3. `status: "published"` 会公开文章；其他值不会出现在站点中。
4. `featured: true` 会把文章放到首页主推荐位，同时只保留一篇为 `true`。
5. 提交修改，等待仓库 **Actions** 页面出现绿色勾号。

可用封面色：`cobalt`、`saffron`、`sage`、`ink`。

## 插入图片和视频

图片或视频语法要单独占一个段落。标题文字是可选的；填写后会显示在媒体下方。

```markdown
![图片替代文字](media/my-photo.jpg "图片说明")

@[video](media/my-video.mp4 "视频说明")
```

媒体地址支持两种形式：

- 站内相对路径：先把文件上传到仓库的 `public/media/`，文章中写作 `media/文件名`。建议图片使用 WebP/JPEG，视频使用 MP4（H.264），并在上传前压缩。
- 外部地址：必须是可公开读取、长期有效的 `https://` 地址。例如 `![说明](https://example.com/photo.webp "图注")`。

图片会延迟加载；视频带有播放控件，不会自动播放，移动端支持页面内播放。为保障安全，构建会拒绝 `http:`、`javascript:`、`data:`、协议相对地址及包含目录穿越的路径。文件名如果有空格或括号，请先进行 URL 编码，或改用英文、数字和连字符。

站名、介绍、联系入口等全局内容位于 [`site.json`](site.json)。

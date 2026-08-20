import { access, copyFile, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outputDirectory = path.join(root, "site-dist");
const contentDirectory = path.join(root, "content");
const postsDirectory = path.join(contentDirectory, "posts");

function normalizeBasePath(value) {
  const clean = String(value ?? "").trim().replace(/^\/+|\/+$/g, "");
  return clean ? `/${clean}` : "";
}

const basePath = normalizeBasePath(process.env.BASE_PATH ?? "/liubai-field-notes/");
const defaultPublicRoot = `https://jianhao3776.github.io${basePath}`;
const publicRoot = String(process.env.SITE_URL || defaultPublicRoot).replace(/\/+$/, "");

function routeUrl(route = "") {
  const clean = String(route).replace(/^\/+/, "");
  return `${basePath}/${clean}`;
}

function absoluteUrl(route = "") {
  const clean = String(route).replace(/^\/+/, "");
  return clean ? `${publicRoot}/${clean}` : `${publicRoot}/`;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function escapeXml(value) {
  return escapeHtml(value);
}

function parseScalar(value) {
  const clean = value.trim();
  if (clean === "true") return true;
  if (clean === "false") return false;
  if (clean === "null") return null;
  if (/^-?\d+(?:\.\d+)?$/.test(clean)) return Number(clean);
  if ((clean.startsWith('"') && clean.endsWith('"')) || (clean.startsWith("'") && clean.endsWith("'"))) {
    if (clean.startsWith('"')) return JSON.parse(clean);
    return clean.slice(1, -1);
  }
  return clean;
}

function parsePost(source, fileName) {
  const normalized = source.replace(/\r\n?/g, "\n");
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) throw new Error(`${fileName}: 缺少有效的 front matter`);
  const metadata = {};
  for (const line of match[1].split("\n")) {
    if (!line.trim() || line.trimStart().startsWith("#")) continue;
    const separator = line.indexOf(":");
    if (separator < 1) throw new Error(`${fileName}: 无法解析 “${line}”`);
    metadata[line.slice(0, separator).trim()] = parseScalar(line.slice(separator + 1));
  }
  const post = { ...metadata, body: match[2].trim(), sourceFile: fileName };
  for (const field of ["id", "slug", "title", "excerpt", "topic", "publishedAt"]) {
    if (!post[field]) throw new Error(`${fileName}: 缺少 ${field}`);
  }
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(post.slug)) {
    throw new Error(`${fileName}: slug 只能包含小写字母、数字和连字符`);
  }
  if (!new Set(["cobalt", "saffron", "sage", "ink"]).has(post.coverTone)) {
    throw new Error(`${fileName}: coverTone 无效`);
  }
  return post;
}

function inlineMarkdown(value) {
  const tokens = String(value).split(/(\*\*[^*]+\*\*|`[^`]+`)/g).filter(Boolean);
  return tokens.map((token) => {
    if (token.startsWith("**") && token.endsWith("**")) return `<strong>${escapeHtml(token.slice(2, -2))}</strong>`;
    if (token.startsWith("`") && token.endsWith("`")) return `<code>${escapeHtml(token.slice(1, -1))}</code>`;
    return escapeHtml(token);
  }).join("");
}

function renderMarkdown(source) {
  const blocks = source.trim().split(/\n\s*\n/g);
  return `<div class="article-prose">${blocks.map((block) => {
    const value = block.trim();
    if (!value) return "";
    if (value.startsWith("```")) {
      const code = value.replace(/^```[^\n]*\n?/, "").replace(/```$/, "");
      return `<pre><code>${escapeHtml(code)}</code></pre>`;
    }
    if (value.startsWith("### ")) return `<h3>${inlineMarkdown(value.slice(4))}</h3>`;
    if (value.startsWith("## ")) return `<h2>${inlineMarkdown(value.slice(3))}</h2>`;
    const lines = value.split("\n");
    if (lines.every((line) => line.startsWith("- "))) {
      return `<ul>${lines.map((line) => `<li>${inlineMarkdown(line.slice(2))}</li>`).join("")}</ul>`;
    }
    if (lines.every((line) => /^\d+\.\s/.test(line))) {
      return `<ol>${lines.map((line) => `<li>${inlineMarkdown(line.replace(/^\d+\.\s/, ""))}</li>`).join("")}</ol>`;
    }
    if (value.startsWith("> ")) {
      return `<blockquote>${inlineMarkdown(lines.map((line) => line.replace(/^>\s?/, "")).join(" "))}</blockquote>`;
    }
    return `<p>${inlineMarkdown(value.replace(/\n/g, " "))}</p>`;
  }).join("")}</div>`;
}

function formatDate(value) {
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "Asia/Shanghai",
  }).format(new Date(value));
}

function documentTemplate({ title, description, canonicalPath = "", body, type = "website", publishedAt = "" }) {
  const pageTitle = title === "留白 · Field Notes" || title.endsWith("｜留白") ? title : `${title}｜留白`;
  const canonical = absoluteUrl(canonicalPath);
  const socialImage = absoluteUrl("og.png");
  const publishedMeta = publishedAt ? `<meta property="article:published_time" content="${escapeHtml(publishedAt)}">` : "";
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(pageTitle)}</title>
  <meta name="description" content="${escapeHtml(description)}">
  <link rel="canonical" href="${escapeHtml(canonical)}">
  <link rel="alternate" type="application/rss+xml" title="留白 · Field Notes" href="${routeUrl("feed.xml")}">
  <link rel="icon" href="${routeUrl("og.png")}">
  <link rel="stylesheet" href="${routeUrl("styles.css")}">
  <meta property="og:type" content="${escapeHtml(type)}">
  <meta property="og:locale" content="zh_CN">
  <meta property="og:site_name" content="留白 · Field Notes">
  <meta property="og:title" content="${escapeHtml(pageTitle)}">
  <meta property="og:description" content="${escapeHtml(description)}">
  <meta property="og:url" content="${escapeHtml(canonical)}">
  <meta property="og:image" content="${escapeHtml(socialImage)}">
  ${publishedMeta}
  <meta name="twitter:card" content="summary_large_image">
</head>
<body>
  <a class="skip-link" href="#main-content">跳到正文</a>
  ${body}
</body>
</html>`;
}

function siteHeader(settings) {
  return `<header class="site-header">
  <div class="site-shell header-inner">
    <a class="wordmark" href="${routeUrl()}" aria-label="${escapeHtml(settings.siteTitle)}首页">
      <span class="wordmark-mark" aria-hidden="true">留</span><span>${escapeHtml(settings.siteTitle)}</span>
    </a>
    <nav class="main-nav" aria-label="主导航">
      <a href="${routeUrl("writing/")}">文章</a>
      <a href="${routeUrl("about/")}">关于</a>
      <a href="${routeUrl("feed.xml")}">订阅</a>
      <a class="studio-link" href="${routeUrl("studio/")}">写作台 <span aria-hidden="true">↗</span></a>
    </nav>
  </div>
</header>`;
}

function siteFooter(settings) {
  return `<footer class="site-footer">
  <div class="site-shell footer-inner">
    <div><p class="footer-title">${escapeHtml(settings.siteTitle)}</p><p>给想法留一点变得清楚的时间。</p></div>
    <div class="footer-links">
      <a href="${routeUrl("writing/")}">全部文章</a>
      <a href="${routeUrl("about/")}">关于本站</a>
      <a href="${routeUrl("feed.xml")}">RSS</a>
    </div>
    <p class="footer-note">© ${new Date().getUTCFullYear()} · Built for slow reading</p>
  </div>
</footer>`;
}

function articleCard(post, index) {
  const articlePath = `writing/${post.slug}/`;
  return `<article class="article-card" data-topic="${escapeHtml(post.topic)}">
  <a class="card-cover cover-${escapeHtml(post.coverTone)}" href="${routeUrl(articlePath)}" aria-label="阅读《${escapeHtml(post.title)}》">
    <span class="cover-index">${String(index + 1).padStart(2, "0")}</span>
    <span class="cover-glyph" aria-hidden="true">${escapeHtml(post.title.slice(0, 1))}</span>
    <span class="cover-topic">${escapeHtml(post.topic)}</span>
  </a>
  <div class="card-copy">
    <p class="article-meta"><span>${escapeHtml(post.topic)}</span><span>${escapeHtml(post.readingMinutes)} 分钟</span></p>
    <h3><a href="${routeUrl(articlePath)}">${escapeHtml(post.title)}</a></h3>
    <p>${escapeHtml(post.excerpt)}</p>
    <a class="text-link" href="${routeUrl(articlePath)}">继续阅读 <span aria-hidden="true">→</span></a>
  </div>
</article>`;
}

function homePage(settings, posts) {
  const featured = posts.find((post) => post.featured) ?? posts[0];
  const recent = posts.filter((post) => post.id !== featured?.id).slice(0, 3);
  const featuredMarkup = featured ? `<section class="featured-section site-shell">
    <div class="section-heading"><p class="eyebrow"><span></span> 本期长文</p><p>${formatDate(featured.publishedAt)}</p></div>
    <article class="featured-card">
      <a class="featured-cover cover-${escapeHtml(featured.coverTone)}" href="${routeUrl(`writing/${featured.slug}/`)}">
        <span class="feature-seal">VOL. 01</span><span class="feature-character" aria-hidden="true">${escapeHtml(featured.title.slice(0, 1))}</span>
        <span class="feature-caption">${escapeHtml(featured.topic)} / ${escapeHtml(featured.readingMinutes)} MIN READ</span>
      </a>
      <div class="featured-copy">
        <p class="article-meta"><span>${escapeHtml(featured.topic)}</span><span>${escapeHtml(featured.readingMinutes)} 分钟阅读</span></p>
        <h2><a href="${routeUrl(`writing/${featured.slug}/`)}">${escapeHtml(featured.title)}</a></h2>
        <p>${escapeHtml(featured.excerpt)}</p>
        <a class="circle-link" href="${routeUrl(`writing/${featured.slug}/`)}" aria-label="阅读《${escapeHtml(featured.title)}》">→</a>
      </div>
    </article>
  </section>` : "";
  const body = `<main id="main-content">
  ${siteHeader(settings)}
  <section class="hero site-shell">
    <div class="hero-copy">
      <p class="eyebrow"><span></span> 独立写作 · 第 01 卷</p>
      <h1>在技术的速度里，<em>保留思考的慢。</em></h1>
      <p class="hero-description">${escapeHtml(settings.description)}</p>
      <div class="hero-actions">
        <a class="primary-button" href="${routeUrl("writing/")}">开始阅读 <span aria-hidden="true">↗</span></a>
        <a class="quiet-link" href="${routeUrl("about/")}">关于这份刊物</a>
      </div>
    </div>
    <div class="hero-object" aria-hidden="true">
      <div class="object-sheet"><span>FIELD</span><b>留</b><span>NOTES</span></div><div class="object-orbit"></div>
      <p>THOUGHTS<br>IN PROGRESS</p>
    </div>
  </section>
  ${featuredMarkup}
  <section class="recent-section site-shell">
    <div class="section-title-row"><div><p class="eyebrow"><span></span> 最近更新</p><h2>沿途记录</h2></div><a class="quiet-link" href="${routeUrl("writing/")}">查看全部 ${posts.length} 篇</a></div>
    <div class="article-grid">${recent.map(articleCard).join("")}</div>
  </section>
  <section class="belief-section"><div class="site-shell belief-grid">
    <p class="eyebrow light"><span></span> 写作原则</p><blockquote>“不急于成为答案，<br>先做一个诚实的问题。”</blockquote>
    <div class="belief-note"><span>01</span><p>这里记录仍在生长的想法。保持具体，也保留被新经验改写的余地。</p></div>
  </div></section>
  <section class="newsletter site-shell">
    <div><p class="eyebrow"><span></span> 安静抵达</p><h2>下一篇，也可以按你的节奏出现。</h2></div>
    <div><p>不追热点，不制造焦虑。通过 RSS 订阅更新，或者去 GitHub 看见每一次文字变动。</p>
      <div class="newsletter-actions"><a class="primary-button" href="${routeUrl("feed.xml")}">订阅 RSS <span aria-hidden="true">↗</span></a><a class="quiet-link" href="https://github.com/${escapeHtml(settings.githubRepository)}" rel="noreferrer">关注源码</a></div>
    </div>
  </section>
  ${siteFooter(settings)}
</main>`;
  return documentTemplate({ title: "留白 · Field Notes", description: settings.description, body });
}

function writingPage(settings, posts) {
  const topics = [...new Set(posts.map((post) => post.topic))];
  const topicLinks = topics.map((topic) => `<a href="${routeUrl(`writing/?topic=${encodeURIComponent(topic)}`)}" data-topic-filter="${escapeHtml(topic)}">${escapeHtml(topic)}</a>`).join("");
  const body = `<main id="main-content">
  ${siteHeader(settings)}
  <section class="archive-hero site-shell"><p class="eyebrow"><span></span> Archive · ${posts.length} 篇</p><h1>文章与笔记</h1><p>把快速变化的技术，放回人的尺度里观察。</p></section>
  <section class="archive-content site-shell">
    <nav class="topic-filter" aria-label="按主题筛选"><a class="active" href="${routeUrl("writing/")}" data-topic-filter="">全部</a>${topicLinks}</nav>
    <p class="filter-status sr-only" aria-live="polite"></p>
    <div class="article-grid archive-grid">${posts.map(articleCard).join("")}</div>
    <p class="empty-state" hidden>这个主题下暂时没有公开文章。</p>
  </section>
  ${siteFooter(settings)}
</main>
<script>
(() => {
  const selected = new URLSearchParams(location.search).get("topic") || "";
  const cards = [...document.querySelectorAll("[data-topic]")];
  let visible = 0;
  for (const card of cards) {
    const show = !selected || card.dataset.topic === selected;
    card.hidden = !show;
    if (show) visible += 1;
  }
  for (const link of document.querySelectorAll("[data-topic-filter]")) {
    const current = link.dataset.topicFilter === selected;
    link.classList.toggle("active", current);
    if (current) link.setAttribute("aria-current", "page");
  }
  document.querySelector(".empty-state").hidden = visible !== 0;
  document.querySelector(".filter-status").textContent = selected ? selected + "：" + visible + " 篇文章" : "全部：" + visible + " 篇文章";
})();
</script>`;
  return documentTemplate({ title: "文章", description: "关于产品、技术、创作与日常观察的全部文章。", canonicalPath: "writing/", body });
}

function articlePage(settings, post, posts) {
  const related = posts.find((item) => item.id !== post.id && item.topic === post.topic)
    ?? posts.find((item) => item.id !== post.id);
  const next = related ? `<section class="next-article"><div class="site-shell next-inner"><p class="eyebrow light"><span></span> 继续阅读</p>
    <a href="${routeUrl(`writing/${related.slug}/`)}"><span>${escapeHtml(related.topic)}</span><h2>${escapeHtml(related.title)}</h2><b aria-hidden="true">→</b></a>
  </div></section>` : "";
  const body = `<main id="main-content">
  ${siteHeader(settings)}
  <article class="article-page">
    <header class="article-header site-shell">
      <a class="back-link" href="${routeUrl("writing/")}">← 返回全部文章</a><p class="eyebrow"><span></span> ${escapeHtml(post.topic)}</p>
      <h1>${escapeHtml(post.title)}</h1><p class="article-deck">${escapeHtml(post.excerpt)}</p>
      <div class="article-byline"><span>${formatDate(post.publishedAt)}</span><span>${escapeHtml(post.readingMinutes)} 分钟阅读</span><span>FIELD NOTE / ${escapeHtml(post.id.replace("seed-", "").slice(0, 4).toUpperCase())}</span></div>
    </header>
    <div class="article-opening cover-${escapeHtml(post.coverTone)}" aria-hidden="true"><span>${escapeHtml(post.title.slice(0, 1))}</span><p>${escapeHtml(post.topic)}<br>留白 · FIELD NOTES</p></div>
    <div class="article-body site-shell"><aside class="article-rail"><span>SHARE</span><a href="mailto:?subject=${encodeURIComponent(post.title)}" aria-label="通过邮件分享">↗</a></aside>${renderMarkdown(post.body)}</div>
  </article>
  ${next}
  ${siteFooter(settings)}
</main>`;
  return documentTemplate({
    title: post.seoTitle || post.title,
    description: post.seoDescription || post.excerpt,
    canonicalPath: `writing/${post.slug}/`,
    type: "article",
    publishedAt: post.publishedAt,
    body,
  });
}

function aboutPage(settings) {
  const body = `<main id="main-content">
  ${siteHeader(settings)}
  <section class="about-page site-shell">
    <div class="about-title"><p class="eyebrow"><span></span> About</p><h1>给复杂的世界，<br>留一块安静的纸。</h1></div>
    <div class="about-copy">${settings.about.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join("")}
      <div class="about-contact"><span>保持联系</span><a href="${escapeHtml(settings.contactUrl)}">${escapeHtml(settings.contactLabel)}</a></div>
    </div>
    <div class="about-stamp" aria-hidden="true"><span>留</span><small>FIELD<br>NOTES</small></div>
  </section>
  <section class="about-values"><div class="site-shell values-grid">
    <div><span>01</span><h2>具体</h2><p>从真实的动作和感受出发，不用空洞的正确代替观察。</p></div>
    <div><span>02</span><h2>缓慢</h2><p>允许观点经过时间，也允许文章在发布之后继续生长。</p></div>
    <div><span>03</span><h2>开放</h2><p>把结论写成邀请，而不是边界。给不同经验留下入口。</p></div>
  </div></section>
  ${siteFooter(settings)}
</main>`;
  return documentTemplate({ title: "关于", description: "关于留白，以及这份个人刊物为什么存在。", canonicalPath: "about/", body });
}

function studioPage(settings) {
  const repository = process.env.GITHUB_REPOSITORY || settings.githubRepository;
  const branch = process.env.CONTENT_BRANCH || "main";
  const github = `https://github.com/${repository}`;
  const starter = `---\nid: "note-${new Date().toISOString().slice(0, 10)}"\nslug: "new-note"\ntitle: "新文章"\nexcerpt: "一句话摘要"\ntopic: "日常观察"\nstatus: "published"\nfeatured: false\ncoverTone: "cobalt"\nseoTitle: ""\nseoDescription: ""\npublishedAt: "${new Date().toISOString()}"\nreadingMinutes: 3\n---\n\n从这里开始写。`;
  const newPostUrl = `${github}/new/${branch}/content/posts?filename=new-note.md&value=${encodeURIComponent(starter)}`;
  const body = `<main id="main-content" class="static-studio">
  ${siteHeader(settings)}
  <section class="studio-landing site-shell">
    <div class="studio-intro"><p class="eyebrow"><span></span> GitHub Content Studio</p><h1>写作台，<br><em>现在由你掌握。</em></h1><p>文章以 Markdown 文件保存在 GitHub。在线编辑、历史版本、协作审核和自动发布都在一个地方完成，不依赖额外后台服务。</p>
      <div class="repo-badge"><span aria-hidden="true">●</span><b>${escapeHtml(repository)}</b><small>main · 自动发布</small></div>
    </div>
    <div class="admin-grid">
      <a class="admin-card admin-primary" href="${escapeHtml(newPostUrl)}" rel="noreferrer"><span>01 / WRITE</span><h2>新建文章</h2><p>从预填模板开始，在浏览器里完成一篇 Markdown 文章。</p><b aria-hidden="true">↗</b></a>
      <a class="admin-card" href="${github}/tree/${branch}/content/posts" rel="noreferrer"><span>02 / LIBRARY</span><h2>管理文章</h2><p>编辑、重命名或删除内容；每次变动都有完整历史。</p><b aria-hidden="true">↗</b></a>
      <a class="admin-card" href="${github}/edit/${branch}/content/site.json" rel="noreferrer"><span>03 / SETTINGS</span><h2>站点设置</h2><p>修改标题、简介、关于文字与联系入口。</p><b aria-hidden="true">↗</b></a>
      <a class="admin-card" href="${github}/actions" rel="noreferrer"><span>04 / PUBLISH</span><h2>发布状态</h2><p>查看每一次自动构建；绿色勾号表示新内容已上线。</p><b aria-hidden="true">↗</b></a>
    </div>
  </section>
  <section class="studio-process"><div class="site-shell"><p class="eyebrow light"><span></span> 从草稿到上线</p><ol class="process-list"><li><b>写</b><span>在 GitHub 新建或编辑 Markdown</span></li><li><b>存</b><span>提交更改，留下清楚的版本记录</span></li><li><b>发</b><span>GitHub Actions 自动构建并发布</span></li></ol><p class="static-note">内容、代码与发布记录都属于同一个 GitHub 仓库。没有数据库锁定，也没有额外 SaaS 账单。</p></div></section>
  ${siteFooter(settings)}
</main>`;
  return documentTemplate({ title: "写作台", description: "通过 GitHub 管理留白的文章、设置与自动发布。", canonicalPath: "studio/", body });
}

function notFoundPage(settings) {
  const body = `<main id="main-content" class="not-found-page">${siteHeader(settings)}<section class="site-shell not-found"><p class="eyebrow"><span></span> Error / 404</p><strong aria-hidden="true">留</strong><h1>这一页，还留在空白里。</h1><p>地址可能已经改变，也可能这篇文字尚未写下。</p><a class="primary-button" href="${routeUrl()}">返回首页 <span aria-hidden="true">→</span></a></section>${siteFooter(settings)}</main>`;
  return documentTemplate({ title: "页面未找到", description: "这一页还留在空白里。", body });
}

function rssFeed(settings, posts) {
  const items = posts.map((post) => `<item>
    <title>${escapeXml(post.title)}</title>
    <link>${escapeXml(absoluteUrl(`writing/${post.slug}/`))}</link>
    <guid isPermaLink="true">${escapeXml(absoluteUrl(`writing/${post.slug}/`))}</guid>
    <pubDate>${new Date(post.publishedAt).toUTCString()}</pubDate>
    <category>${escapeXml(post.topic)}</category>
    <description>${escapeXml(post.excerpt)}</description>
  </item>`).join("\n  ");
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
  <title>${escapeXml(settings.siteTitle)} · ${escapeXml(settings.englishTitle)}</title>
  <link>${escapeXml(absoluteUrl())}</link>
  <description>${escapeXml(settings.description)}</description>
  <language>zh-CN</language>
  <lastBuildDate>${new Date(posts[0]?.publishedAt ?? Date.now()).toUTCString()}</lastBuildDate>
  <atom:link href="${escapeXml(absoluteUrl("feed.xml"))}" rel="self" type="application/rss+xml" />
  ${items}
</channel>
</rss>`;
}

async function writeRoute(route, content) {
  const destination = route ? path.join(outputDirectory, route, "index.html") : path.join(outputDirectory, "index.html");
  await mkdir(path.dirname(destination), { recursive: true });
  await writeFile(destination, content, "utf8");
}

async function validateOutput(posts) {
  const expectedFiles = [
    "index.html",
    "writing/index.html",
    "about/index.html",
    "studio/index.html",
    "404.html",
    "styles.css",
    "feed.xml",
    "og.png",
    ...posts.map((post) => `writing/${post.slug}/index.html`),
  ];
  await Promise.all(expectedFiles.map((file) => access(path.join(outputDirectory, file))));

  const htmlFiles = expectedFiles.filter((file) => file.endsWith(".html"));
  for (const file of htmlFiles) {
    const html = await readFile(path.join(outputDirectory, file), "utf8");
    if (!/<title>[^<]+<\/title>/.test(html)) throw new Error(`${file}: 缺少页面标题`);
    if (html.includes("chatgpt.site")) throw new Error(`${file}: 仍引用不可用的旧域名`);

    for (const [, href] of html.matchAll(/href="([^"]+)"/g)) {
      if (/^(?:https?:|mailto:|#)/.test(href)) continue;
      const clean = href.split(/[?#]/, 1)[0];
      if (!clean.startsWith(`${basePath}/`)) continue;
      const relative = clean.slice(basePath.length + 1);
      const target = relative.endsWith("/") || relative === ""
        ? path.join(relative, "index.html")
        : relative;
      await access(path.join(outputDirectory, target));
    }
  }
}

async function build() {
  const settings = JSON.parse(await readFile(path.join(contentDirectory, "site.json"), "utf8"));
  const files = (await readdir(postsDirectory)).filter((file) => file.endsWith(".md")).sort();
  const posts = (await Promise.all(files.map(async (file) => parsePost(await readFile(path.join(postsDirectory, file), "utf8"), file))))
    .filter((post) => post.status === "published")
    .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());
  const duplicateSlugs = posts.filter((post, index) => posts.findIndex((candidate) => candidate.slug === post.slug) !== index);
  if (duplicateSlugs.length) throw new Error(`发现重复 slug: ${duplicateSlugs.map((post) => post.slug).join(", ")}`);

  await rm(outputDirectory, { recursive: true, force: true });
  await mkdir(outputDirectory, { recursive: true });

  const sourceCss = (await readFile(path.join(root, "app", "globals.css"), "utf8")).replace(/^@import\s+"tailwindcss";\s*/m, "");
  const staticCss = `
/* GitHub Pages static layer */
.skip-link { position: fixed; z-index: 100; left: 16px; top: 12px; padding: 10px 14px; background: var(--ink); color: white; transform: translateY(-160%); }
.skip-link:focus { transform: translateY(0); }
[hidden] { display: none !important; }
.newsletter-actions { display: flex; align-items: center; gap: 28px; }
.static-studio { background: var(--paper); }
.studio-landing { display: grid; grid-template-columns: .82fr 1.18fr; gap: 92px; padding-block: 92px 112px; }
.studio-intro { position: sticky; top: 48px; align-self: start; }
.studio-intro h1 { margin: 28px 0 26px; font: 500 clamp(54px, 6vw, 82px)/1.04 var(--font-serif); letter-spacing: -.055em; }
.studio-intro h1 em { color: var(--blue); font-weight: 400; }
.studio-intro > p:not(.eyebrow) { max-width: 510px; color: var(--muted); font: 400 16px/1.85 var(--font-serif); }
.repo-badge { display: grid; grid-template-columns: auto 1fr; column-gap: 10px; margin-top: 38px; padding-top: 20px; border-top: 1px solid var(--line); font: 600 10px/1.5 var(--font-mono); }
.repo-badge > span { color: #5b9865; }
.repo-badge small { grid-column: 2; color: var(--muted); font-weight: 500; }
.admin-grid { display: grid; grid-template-columns: repeat(2, 1fr); border-top: 1px solid var(--ink); border-left: 1px solid var(--ink); }
.admin-card { position: relative; min-height: 285px; padding: 28px; border-right: 1px solid var(--ink); border-bottom: 1px solid var(--ink); transition: background .2s ease, color .2s ease; }
.admin-card > span { font: 600 9px/1 var(--font-mono); letter-spacing: .12em; }
.admin-card h2 { margin: 58px 0 16px; font: 500 34px/1.1 var(--font-serif); }
.admin-card p { max-width: 250px; margin: 0; color: var(--muted); font: 400 13px/1.7 var(--font-serif); }
.admin-card > b { position: absolute; right: 24px; bottom: 20px; font-size: 25px; font-weight: 400; }
.admin-card:hover { background: var(--ink); color: white; }
.admin-card:hover p { color: rgba(255,255,255,.65); }
.admin-card.admin-primary { background: var(--blue); color: white; }
.admin-card.admin-primary p { color: rgba(255,255,255,.72); }
.admin-card.admin-primary:hover { background: var(--blue-dark); }
.studio-process { background: var(--ink); color: white; padding-block: 84px 92px; }
.process-list { list-style: none; display: grid; grid-template-columns: repeat(3, 1fr); gap: 0; margin: 52px 0 42px; padding: 0; border-top: 1px solid rgba(255,255,255,.28); border-bottom: 1px solid rgba(255,255,255,.28); }
.process-list li { display: grid; grid-template-columns: auto 1fr; gap: 18px; padding: 28px 30px 28px 0; }
.process-list li + li { padding-left: 30px; border-left: 1px solid rgba(255,255,255,.28); }
.process-list b { display: grid; place-items: center; width: 38px; height: 38px; border: 1px solid rgba(255,255,255,.36); border-radius: 50%; font: 400 20px/1 var(--font-serif); }
.process-list span { align-self: center; color: rgba(255,255,255,.68); font: 400 13px/1.6 var(--font-serif); }
.static-note { max-width: 660px; color: rgba(255,255,255,.58); font: 400 13px/1.8 var(--font-serif); }
.not-found { min-height: 670px; display: flex; flex-direction: column; align-items: flex-start; justify-content: center; padding-block: 80px; }
.not-found > strong { position: absolute; right: 9vw; color: var(--paper-deep); font: 400 clamp(230px, 30vw, 470px)/1 var(--font-serif); pointer-events: none; }
.not-found h1 { position: relative; max-width: 720px; margin: 34px 0 20px; font: 500 clamp(54px, 7vw, 92px)/1.08 var(--font-serif); letter-spacing: -.05em; }
.not-found > p:not(.eyebrow) { position: relative; margin: 0 0 36px; color: var(--muted); font: 400 16px/1.7 var(--font-serif); }
.not-found .primary-button { position: relative; }
@media (max-width: 980px) { .studio-landing { grid-template-columns: 1fr; gap: 58px; } .studio-intro { position: static; } }
@media (max-width: 680px) { .newsletter-actions { align-items: flex-start; flex-direction: column; gap: 22px; } .admin-grid, .process-list { grid-template-columns: 1fr; } .admin-card { min-height: 245px; } .process-list li + li { padding-left: 0; border-left: 0; border-top: 1px solid rgba(255,255,255,.28); } .studio-landing { padding-block: 64px 80px; } .not-found > strong { display: none; } }
`;
  await writeFile(path.join(outputDirectory, "styles.css"), `${sourceCss}\n${staticCss}`, "utf8");
  await copyFile(path.join(root, "public", "og.png"), path.join(outputDirectory, "og.png"));
  await writeFile(path.join(outputDirectory, ".nojekyll"), "", "utf8");

  await writeRoute("", homePage(settings, posts));
  await writeRoute("writing", writingPage(settings, posts));
  await Promise.all(posts.map((post) => writeRoute(path.join("writing", post.slug), articlePage(settings, post, posts))));
  await writeRoute("about", aboutPage(settings));
  await writeRoute("studio", studioPage(settings));
  await writeFile(path.join(outputDirectory, "feed.xml"), rssFeed(settings, posts), "utf8");
  await writeFile(path.join(outputDirectory, "404.html"), notFoundPage(settings), "utf8");
  await validateOutput(posts);

  console.log(`Built and validated ${posts.length} posts and 7 route groups in ${path.relative(root, outputDirectory)}/`);
  console.log(`Base path: ${basePath || "/"}`);
  console.log(`Public root: ${publicRoot}`);
}

await build();

"use client";

import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import type { BlogPost, CoverTone, PostInput, PostStatus, SiteSettings, StudioStats } from "@/lib/types";

type View = "overview" | "posts" | "settings";
type EditorState = PostInput & { id?: string };

const emptyEditor: EditorState = {
  title: "",
  slug: "",
  excerpt: "",
  body: "",
  topic: "产品思考",
  status: "draft",
  featured: false,
  coverTone: "cobalt",
  seoTitle: "",
  seoDescription: "",
  publishedAt: null,
};

const statusLabels: Record<PostStatus, string> = {
  draft: "草稿",
  scheduled: "定时",
  published: "已发布",
  archived: "已归档",
};

function formatDate(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("zh-CN", { month: "short", day: "numeric", year: "numeric" }).format(new Date(value));
}

function toDateTimeLocal(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function slugFromTitle(title: string): string {
  return title
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 100);
}

export function StudioApp({
  initialPosts,
  initialStats,
  initialSettings,
  user,
  signOutPath,
}: {
  initialPosts: BlogPost[];
  initialStats: StudioStats;
  initialSettings: SiteSettings;
  user: { displayName: string; email: string };
  signOutPath: string;
}) {
  const [view, setView] = useState<View>("overview");
  const [posts, setPosts] = useState(initialPosts);
  const [stats, setStats] = useState(initialStats);
  const [settings, setSettings] = useState(initialSettings);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<PostStatus | "all">("all");
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");

  const filteredPosts = useMemo(() => posts.filter((post) => {
    const matchesSearch = `${post.title} ${post.topic}`.toLowerCase().includes(search.toLowerCase());
    const matchesFilter = filter === "all" || post.status === filter;
    return matchesSearch && matchesFilter;
  }), [posts, search, filter]);

  function startNew() {
    setEditor({ ...emptyEditor });
    setView("posts");
    setNotice("");
  }

  function startEdit(post: BlogPost) {
    setEditor({
      id: post.id,
      title: post.title,
      slug: post.slug,
      excerpt: post.excerpt,
      body: post.body,
      topic: post.topic,
      status: post.status,
      featured: post.featured,
      coverTone: post.coverTone,
      seoTitle: post.seoTitle,
      seoDescription: post.seoDescription,
      publishedAt: post.publishedAt,
    });
    setView("posts");
    setNotice("");
  }

  function updateEditor<K extends keyof EditorState>(key: K, value: EditorState[K]) {
    setEditor((current) => current ? { ...current, [key]: value } : current);
  }

  async function refreshPosts() {
    const response = await fetch("/api/studio/posts");
    if (!response.ok) return;
    const payload = (await response.json()) as { posts: BlogPost[]; stats: StudioStats };
    setPosts(payload.posts);
    setStats(payload.stats);
  }

  async function savePost(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor) return;
    setPending(true);
    setNotice("");
    try {
      const response = await fetch(editor.id ? `/api/studio/posts/${editor.id}` : "/api/studio/posts", {
        method: editor.id ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(editor),
      });
      const payload = (await response.json()) as { post?: BlogPost; error?: string };
      if (!response.ok) throw new Error(payload.error ?? "保存失败");
      await refreshPosts();
      setEditor(null);
      setNotice(editor.status === "published" ? "文章已发布。" : "草稿已保存。");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "保存失败，请稍后再试。");
    } finally {
      setPending(false);
    }
  }

  async function removePost(post: BlogPost) {
    if (!window.confirm(`确定删除《${post.title}》吗？这个动作无法撤销。`)) return;
    setPending(true);
    const response = await fetch(`/api/studio/posts/${post.id}`, { method: "DELETE" });
    if (response.ok) {
      await refreshPosts();
      setNotice("文章已删除。");
    } else {
      setNotice("删除失败，请稍后再试。");
    }
    setPending(false);
  }

  async function saveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setNotice("");
    try {
      const response = await fetch("/api/studio/settings", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(settings),
      });
      const payload = (await response.json()) as { settings?: SiteSettings; error?: string };
      if (!response.ok || !payload.settings) throw new Error(payload.error ?? "保存失败");
      setSettings(payload.settings);
      setNotice("站点资料已更新。");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "保存失败，请稍后再试。");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="studio-root">
      <aside className="studio-sidebar">
        <Link className="studio-brand" href="/" aria-label="返回博客"><span>留</span><b>{settings.siteTitle}</b></Link>
        <nav aria-label="写作台导航">
          <button className={view === "overview" ? "active" : ""} onClick={() => { setView("overview"); setEditor(null); }}><span>⌂</span>总览</button>
          <button className={view === "posts" ? "active" : ""} onClick={() => { setView("posts"); setEditor(null); }}><span>□</span>文章</button>
          <button className={view === "settings" ? "active" : ""} onClick={() => { setView("settings"); setEditor(null); }}><span>◌</span>站点设置</button>
        </nav>
        <div className="studio-side-bottom">
          <Link href="/" target="_blank" rel="noreferrer">查看博客 <span>↗</span></Link>
          <p><span>{user.displayName.slice(0, 1).toUpperCase()}</span><b>{user.displayName}<small>{user.email}</small></b></p>
          <a className="sign-out" href={signOutPath}>退出登录</a>
        </div>
      </aside>

      <section className="studio-main">
        <header className="studio-topbar">
          <div><span className="status-dot" /> 内容已同步</div>
          <button className="new-post-button" onClick={startNew}>＋ 新建文章</button>
        </header>

        {notice && <div className="studio-notice" role="status">{notice}<button onClick={() => setNotice("")} aria-label="关闭提示">×</button></div>}

        {view === "overview" && !editor && (
          <div className="studio-page">
            <div className="studio-heading">
              <div><p>WORKSPACE / {settings.englishTitle}</p><h1>早上好，{user.displayName.split("@")[0]}。</h1><span>今天也写一点值得留下来的东西。</span></div>
              <p className="studio-date">{new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "long", day: "numeric", weekday: "long" }).format(new Date())}</p>
            </div>
            <div className="stat-grid">
              <div><span>全部文章</span><strong>{stats.total}</strong><small>篇内容</small></div>
              <div><span>已发布</span><strong>{stats.published}</strong><small>公开可读</small></div>
              <div><span>草稿</span><strong>{stats.drafts}</strong><small>继续打磨</small></div>
              <div><span>订阅读者</span><strong>{stats.subscribers}</strong><small>邮箱来信</small></div>
            </div>
            <div className="overview-grid">
              <section className="studio-panel recent-panel">
                <div className="panel-title"><div><span>RECENT</span><h2>最近编辑</h2></div><button onClick={() => setView("posts")}>查看全部 →</button></div>
                <div className="recent-list">
                  {posts.slice(0, 5).map((post) => (
                    <button key={post.id} onClick={() => startEdit(post)}>
                      <span className={`mini-cover tone-${post.coverTone}`}>{post.title.slice(0, 1)}</span>
                      <span className="recent-title"><b>{post.title}</b><small>{post.topic} · {formatDate(post.updatedAt)}</small></span>
                      <span className={`status-pill status-${post.status}`}>{statusLabels[post.status]}</span>
                      <span>›</span>
                    </button>
                  ))}
                </div>
              </section>
              <aside className="studio-panel writing-prompt">
                <span>WRITING PROMPT / 01</span>
                <p>“最近有什么细小的变化，正在悄悄改变你的工作方式？”</p>
                <button onClick={startNew}>从这里开始写 →</button>
              </aside>
            </div>
          </div>
        )}

        {view === "posts" && !editor && (
          <div className="studio-page">
            <div className="studio-heading compact"><div><p>CONTENT</p><h1>文章</h1><span>管理草稿、发布与定时内容。</span></div></div>
            <div className="content-toolbar">
              <label><span className="sr-only">搜索文章</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="搜索标题或主题…" /></label>
              <div>{(["all", "published", "draft", "scheduled", "archived"] as const).map((item) => <button key={item} className={filter === item ? "active" : ""} onClick={() => setFilter(item)}>{item === "all" ? "全部" : statusLabels[item]}</button>)}</div>
            </div>
            <section className="posts-table studio-panel">
              <div className="posts-row posts-head"><span>文章</span><span>状态</span><span>更新时间</span><span>操作</span></div>
              {filteredPosts.map((post) => (
                <div className="posts-row" key={post.id}>
                  <button className="post-title-cell" onClick={() => startEdit(post)}><span className={`mini-cover tone-${post.coverTone}`}>{post.title.slice(0, 1)}</span><span><b>{post.title}</b><small>/{post.slug} · {post.topic}</small></span></button>
                  <span><i className={`status-pill status-${post.status}`}>{statusLabels[post.status]}</i></span>
                  <span className="updated-cell">{formatDate(post.updatedAt)}</span>
                  <span className="row-actions"><button onClick={() => startEdit(post)}>编辑</button><button onClick={() => removePost(post)} disabled={pending}>删除</button></span>
                </div>
              ))}
              {!filteredPosts.length && <p className="table-empty">没有匹配的文章。</p>}
            </section>
          </div>
        )}

        {view === "posts" && editor && (
          <form className="editor-page" onSubmit={savePost}>
            <header className="editor-toolbar">
              <button type="button" onClick={() => setEditor(null)}>← 返回文章</button>
              <div><span>{editor.id ? "编辑文章" : "新文章"}</span><small>{editor.id ? "所有更改将在保存后生效" : "从一个清楚的标题开始"}</small></div>
              <div><button className="discard-button" type="button" onClick={() => setEditor(null)}>取消</button><button className="save-button" type="submit" disabled={pending}>{pending ? "保存中…" : editor.status === "published" ? "保存并发布" : "保存草稿"}</button></div>
            </header>
            <div className="editor-grid">
              <section className="editor-form">
                <div className="field wide"><label htmlFor="post-title">标题</label><input id="post-title" value={editor.title} onChange={(event) => { updateEditor("title", event.target.value); if (!editor.id && !editor.slug) updateEditor("slug", slugFromTitle(event.target.value)); }} placeholder="一篇文章从这里开始" /></div>
                <div className="field"><label htmlFor="post-slug">Slug</label><input id="post-slug" value={editor.slug} onChange={(event) => updateEditor("slug", event.target.value)} placeholder="article-url" /></div>
                <div className="field"><label htmlFor="post-topic">主题</label><input id="post-topic" value={editor.topic} onChange={(event) => updateEditor("topic", event.target.value)} /></div>
                <div className="field wide"><label htmlFor="post-excerpt">摘要</label><textarea id="post-excerpt" rows={3} value={editor.excerpt} onChange={(event) => updateEditor("excerpt", event.target.value)} placeholder="用一两句话告诉读者，这篇文章为什么值得读。" /></div>
                <div className="field wide body-field"><label htmlFor="post-body">正文 <span>支持 Markdown：## 标题、**粗体**、- 列表、&gt; 引用</span></label><textarea id="post-body" rows={18} value={editor.body} onChange={(event) => updateEditor("body", event.target.value)} placeholder="开始写作…" /></div>
                <details className="seo-fields wide"><summary>搜索与分享设置</summary><div className="field"><label htmlFor="seo-title">SEO 标题</label><input id="seo-title" value={editor.seoTitle} onChange={(event) => updateEditor("seoTitle", event.target.value)} placeholder={editor.title || "搜索结果标题"} /></div><div className="field"><label htmlFor="seo-description">SEO 描述</label><textarea id="seo-description" rows={3} value={editor.seoDescription} onChange={(event) => updateEditor("seoDescription", event.target.value)} placeholder={editor.excerpt || "搜索结果描述"} /></div></details>
              </section>
              <aside className="publish-panel">
                <div><label htmlFor="post-status">发布状态</label><select id="post-status" value={editor.status} onChange={(event) => updateEditor("status", event.target.value as PostStatus)}><option value="draft">草稿</option><option value="published">立即发布</option><option value="scheduled">定时发布</option><option value="archived">归档</option></select></div>
                <div><label htmlFor="published-at">发布时间</label><input id="published-at" type="datetime-local" value={toDateTimeLocal(editor.publishedAt)} onChange={(event) => updateEditor("publishedAt", event.target.value ? new Date(event.target.value).toISOString() : null)} /></div>
                <div><span className="control-label">封面色彩</span><div className="tone-picker">{(["cobalt", "saffron", "sage", "ink"] as CoverTone[]).map((tone) => <button key={tone} type="button" className={`tone-${tone} ${editor.coverTone === tone ? "selected" : ""}`} onClick={() => updateEditor("coverTone", tone)} aria-label={`选择 ${tone} 封面`} />)}</div></div>
                <label className="check-control"><input type="checkbox" checked={editor.featured} onChange={(event) => updateEditor("featured", event.target.checked)} /><span>设为首页精选</span></label>
                <div className={`editor-preview tone-${editor.coverTone}`}><small>LIVE PREVIEW</small><span>{editor.title.slice(0, 1) || "留"}</span><p>{editor.topic || "主题"}</p></div>
                <div className="editor-count"><span>{editor.body.length} 字符</span><span>约 {Math.max(1, Math.ceil(editor.body.length / 350))} 分钟</span></div>
              </aside>
            </div>
          </form>
        )}

        {view === "settings" && !editor && (
          <div className="studio-page settings-page">
            <div className="studio-heading compact"><div><p>IDENTITY</p><h1>站点设置</h1><span>这些内容会同步到博客的公开页面。</span></div></div>
            <form className="settings-form studio-panel" onSubmit={saveSettings}>
              <div className="settings-section"><div><span>01</span><h2>站点身份</h2><p>你的博客在导航、搜索与分享时使用的名字。</p></div><div className="settings-fields"><label>中文站名<input value={settings.siteTitle} onChange={(event) => setSettings({ ...settings, siteTitle: event.target.value })} /></label><label>英文副标题<input value={settings.englishTitle} onChange={(event) => setSettings({ ...settings, englishTitle: event.target.value })} /></label><label>首页主张<input value={settings.tagline} onChange={(event) => setSettings({ ...settings, tagline: event.target.value })} /></label></div></div>
              <div className="settings-section"><div><span>02</span><h2>介绍文字</h2><p>让读者知道这里关注什么，以及为什么值得回来。</p></div><div className="settings-fields"><label>站点描述<textarea rows={4} value={settings.description} onChange={(event) => setSettings({ ...settings, description: event.target.value })} /></label><label>关于页面<textarea rows={10} value={settings.about} onChange={(event) => setSettings({ ...settings, about: event.target.value })} /></label></div></div>
              <div className="settings-section"><div><span>03</span><h2>联系</h2><p>公开显示在 About 页面的联系邮箱。</p></div><div className="settings-fields"><label>邮箱地址<input type="email" value={settings.contactEmail} onChange={(event) => setSettings({ ...settings, contactEmail: event.target.value })} /></label></div></div>
              <footer><button className="save-button" type="submit" disabled={pending}>{pending ? "保存中…" : "保存站点设置"}</button></footer>
            </form>
          </div>
        )}
      </section>
    </main>
  );
}

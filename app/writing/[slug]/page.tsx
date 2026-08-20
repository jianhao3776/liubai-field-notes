import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { formatPostDate } from "@/components/ArticleCard";
import { Markdown } from "@/components/Markdown";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { getPublicPost, getSiteSettings, listPublicPosts } from "@/db/blog";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const post = await getPublicPost(decodeURIComponent(slug));
  if (!post) return { title: "文章未找到" };
  return {
    title: post.seoTitle || post.title,
    description: post.seoDescription || post.excerpt,
    openGraph: { type: "article", title: post.title, description: post.excerpt, publishedTime: post.publishedAt ?? undefined },
  };
}

export default async function ArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [post, settings, allPosts] = await Promise.all([
    getPublicPost(decodeURIComponent(slug)),
    getSiteSettings(),
    listPublicPosts(),
  ]);
  if (!post) notFound();
  const related = allPosts.find((item) => item.id !== post.id && item.topic === post.topic)
    ?? allPosts.find((item) => item.id !== post.id);

  return (
    <main>
      <SiteHeader title={settings.siteTitle} />
      <article className="article-page">
        <header className="article-header site-shell">
          <Link className="back-link" href="/writing">← 返回全部文章</Link>
          <p className="eyebrow"><span /> {post.topic}</p>
          <h1>{post.title}</h1>
          <p className="article-deck">{post.excerpt}</p>
          <div className="article-byline">
            <span>{formatPostDate(post.publishedAt)}</span>
            <span>{post.readingMinutes} 分钟阅读</span>
            <span>FIELD NOTE / {post.id.replace("seed-", "").slice(0, 4).toUpperCase()}</span>
          </div>
        </header>
        <div className={`article-opening cover-${post.coverTone}`} aria-hidden="true">
          <span>{post.title.slice(0, 1)}</span>
          <p>{post.topic}<br />留白 · FIELD NOTES</p>
        </div>
        <div className="article-body site-shell">
          <aside className="article-rail">
            <span>SHARE</span>
            <a href={`mailto:?subject=${encodeURIComponent(post.title)}`} aria-label="通过邮件分享">↗</a>
          </aside>
          <Markdown content={post.body} />
        </div>
      </article>
      {related && (
        <section className="next-article">
          <div className="site-shell next-inner">
            <p className="eyebrow light"><span /> 继续阅读</p>
            <Link href={`/writing/${related.slug}`}>
              <span>{related.topic}</span>
              <h2>{related.title}</h2>
              <b aria-hidden="true">→</b>
            </Link>
          </div>
        </section>
      )}
      <SiteFooter title={settings.siteTitle} />
    </main>
  );
}

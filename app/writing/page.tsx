import type { Metadata } from "next";
import Link from "next/link";
import { ArticleCard } from "@/components/ArticleCard";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { getSiteSettings, listPublicPosts } from "@/db/blog";

export const metadata: Metadata = {
  title: "文章",
  description: "关于产品、技术、创作与日常观察的全部文章。",
};
export const dynamic = "force-dynamic";

export default async function WritingPage({ searchParams }: { searchParams: Promise<{ topic?: string }> }) {
  const query = await searchParams;
  const [settings, allPosts] = await Promise.all([getSiteSettings(), listPublicPosts()]);
  const topics = Array.from(new Set(allPosts.map((post) => post.topic)));
  const posts = query.topic ? allPosts.filter((post) => post.topic === query.topic) : allPosts;

  return (
    <main>
      <SiteHeader title={settings.siteTitle} />
      <section className="archive-hero site-shell">
        <p className="eyebrow"><span /> Archive · {allPosts.length} 篇</p>
        <h1>文章与笔记</h1>
        <p>把快速变化的技术，放回人的尺度里观察。</p>
      </section>
      <section className="archive-content site-shell">
        <nav className="topic-filter" aria-label="按主题筛选">
          <Link className={!query.topic ? "active" : ""} href="/writing">全部</Link>
          {topics.map((topic) => (
            <Link key={topic} className={query.topic === topic ? "active" : ""} href={`/writing?topic=${encodeURIComponent(topic)}`}>{topic}</Link>
          ))}
        </nav>
        <div className="article-grid archive-grid">
          {posts.map((post, index) => <ArticleCard key={post.id} post={post} index={index} />)}
        </div>
        {!posts.length && <p className="empty-state">这个主题下暂时没有公开文章。</p>}
      </section>
      <SiteFooter title={settings.siteTitle} />
    </main>
  );
}

import Link from "next/link";
import { ArticleCard, formatPostDate } from "@/components/ArticleCard";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { SubscribeForm } from "@/components/SubscribeForm";
import { getSiteSettings, listPublicPosts } from "@/db/blog";

export const dynamic = "force-dynamic";

export default async function Home() {
  const [settings, posts] = await Promise.all([getSiteSettings(), listPublicPosts(undefined, 6)]);
  const featured = posts.find((post) => post.featured) ?? posts[0];
  const recent = posts.filter((post) => post.id !== featured?.id).slice(0, 3);

  return (
    <main>
      <SiteHeader title={settings.siteTitle} />
      <section className="hero site-shell">
        <div className="hero-copy">
          <p className="eyebrow"><span /> 独立写作 · 第 01 卷</p>
          <h1>在技术的速度里，<em>保留思考的慢。</em></h1>
          <p className="hero-description">{settings.description}</p>
          <div className="hero-actions">
            <Link className="primary-button" href="/writing">开始阅读 <span aria-hidden="true">↗</span></Link>
            <Link className="quiet-link" href="/about">关于这份刊物</Link>
          </div>
        </div>
        <div className="hero-object" aria-hidden="true">
          <div className="object-sheet">
            <span>FIELD</span>
            <b>留</b>
            <span>NOTES</span>
          </div>
          <div className="object-orbit" />
          <p>THOUGHTS<br />IN PROGRESS</p>
        </div>
      </section>

      {featured && (
        <section className="featured-section site-shell">
          <div className="section-heading">
            <p className="eyebrow"><span /> 本期长文</p>
            <p>{formatPostDate(featured.publishedAt)}</p>
          </div>
          <article className="featured-card">
            <Link className={`featured-cover cover-${featured.coverTone}`} href={`/writing/${featured.slug}`}>
              <span className="feature-seal">VOL. 01</span>
              <span className="feature-character" aria-hidden="true">{featured.title.slice(0, 1)}</span>
              <span className="feature-caption">{featured.topic} / {featured.readingMinutes} MIN READ</span>
            </Link>
            <div className="featured-copy">
              <p className="article-meta"><span>{featured.topic}</span><span>{featured.readingMinutes} 分钟阅读</span></p>
              <h2><Link href={`/writing/${featured.slug}`}>{featured.title}</Link></h2>
              <p>{featured.excerpt}</p>
              <Link className="circle-link" href={`/writing/${featured.slug}`} aria-label={`阅读《${featured.title}》`}>→</Link>
            </div>
          </article>
        </section>
      )}

      <section className="recent-section site-shell">
        <div className="section-title-row">
          <div>
            <p className="eyebrow"><span /> 最近更新</p>
            <h2>沿途记录</h2>
          </div>
          <Link className="quiet-link" href="/writing">查看全部 {posts.length || ""} 篇</Link>
        </div>
        <div className="article-grid">
          {recent.map((post, index) => <ArticleCard key={post.id} post={post} index={index} />)}
        </div>
      </section>

      <section className="belief-section">
        <div className="site-shell belief-grid">
          <p className="eyebrow light"><span /> 写作原则</p>
          <blockquote>“不急于成为答案，<br />先做一个诚实的问题。”</blockquote>
          <div className="belief-note">
            <span>01</span>
            <p>这里记录仍在生长的想法。保持具体，也保留被新经验改写的余地。</p>
          </div>
        </div>
      </section>

      <section className="newsletter site-shell">
        <div>
          <p className="eyebrow"><span /> 偶尔来信</p>
          <h2>把下一篇，寄到你的收件箱。</h2>
        </div>
        <div>
          <p>不追热点，不制造焦虑。每月一至两封，只有新文章和一些尚未成文的观察。</p>
          <SubscribeForm />
        </div>
      </section>
      <SiteFooter title={settings.siteTitle} />
    </main>
  );
}

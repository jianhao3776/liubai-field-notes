import Link from "next/link";
import type { BlogPost } from "@/lib/types";

export function formatPostDate(value: string | null): string {
  if (!value) return "未发布";
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "Asia/Shanghai",
  }).format(new Date(value));
}

export function ArticleCard({ post, index }: { post: BlogPost; index: number }) {
  return (
    <article className="article-card">
      <Link className={`card-cover cover-${post.coverTone}`} href={`/writing/${post.slug}`} aria-label={`阅读《${post.title}》`}>
        <span className="cover-index">{String(index + 1).padStart(2, "0")}</span>
        <span className="cover-glyph" aria-hidden="true">{post.title.slice(0, 1)}</span>
        <span className="cover-topic">{post.topic}</span>
      </Link>
      <div className="card-copy">
        <p className="article-meta">
          <span>{post.topic}</span>
          <span>{post.readingMinutes} 分钟</span>
        </p>
        <h3><Link href={`/writing/${post.slug}`}>{post.title}</Link></h3>
        <p>{post.excerpt}</p>
        <Link className="text-link" href={`/writing/${post.slug}`}>
          继续阅读 <span aria-hidden="true">→</span>
        </Link>
      </div>
    </article>
  );
}

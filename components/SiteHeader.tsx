import Link from "next/link";

export function SiteHeader({ title = "留白" }: { title?: string }) {
  return (
    <header className="site-header">
      <div className="site-shell header-inner">
        <Link className="wordmark" href="/" aria-label={`${title}首页`}>
          <span className="wordmark-mark" aria-hidden="true">留</span>
          <span>{title}</span>
        </Link>
        <nav className="main-nav" aria-label="主导航">
          <Link href="/writing">文章</Link>
          <Link href="/about">关于</Link>
          <a href="/feed.xml">订阅</a>
          <Link className="studio-link" href="/studio">
            写作台 <span aria-hidden="true">↗</span>
          </Link>
        </nav>
      </div>
    </header>
  );
}

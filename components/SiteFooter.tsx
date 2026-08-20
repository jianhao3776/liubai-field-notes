import Link from "next/link";

export function SiteFooter({ title = "留白" }: { title?: string }) {
  return (
    <footer className="site-footer">
      <div className="site-shell footer-inner">
        <div>
          <p className="footer-title">{title}</p>
          <p>给想法留一点变得清楚的时间。</p>
        </div>
        <div className="footer-links">
          <Link href="/writing">全部文章</Link>
          <Link href="/about">关于本站</Link>
          <a href="/feed.xml">RSS</a>
        </div>
        <p className="footer-note">© {new Date().getFullYear()} · Built for slow reading</p>
      </div>
    </footer>
  );
}

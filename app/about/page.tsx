import type { Metadata } from "next";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { getSiteSettings } from "@/db/blog";

export const metadata: Metadata = { title: "关于", description: "关于留白，以及这份个人刊物为什么存在。" };
export const dynamic = "force-dynamic";

export default async function AboutPage() {
  const settings = await getSiteSettings();
  return (
    <main>
      <SiteHeader title={settings.siteTitle} />
      <section className="about-page site-shell">
        <div className="about-title">
          <p className="eyebrow"><span /> About</p>
          <h1>给复杂的世界，<br />留一块安静的纸。</h1>
        </div>
        <div className="about-copy">
          {settings.about.split(/\n\s*\n/).map((paragraph, index) => <p key={index}>{paragraph}</p>)}
          <div className="about-contact">
            <span>保持联系</span>
            <a href={`mailto:${settings.contactEmail}`}>{settings.contactEmail}</a>
          </div>
        </div>
        <div className="about-stamp" aria-hidden="true"><span>留</span><small>FIELD<br />NOTES</small></div>
      </section>
      <section className="about-values">
        <div className="site-shell values-grid">
          <div><span>01</span><h2>具体</h2><p>从真实的动作和感受出发，不用空洞的正确代替观察。</p></div>
          <div><span>02</span><h2>缓慢</h2><p>允许观点经过时间，也允许文章在发布之后继续生长。</p></div>
          <div><span>03</span><h2>开放</h2><p>把结论写成邀请，而不是边界。给不同经验留下入口。</p></div>
        </div>
      </section>
      <SiteFooter title={settings.siteTitle} />
    </main>
  );
}

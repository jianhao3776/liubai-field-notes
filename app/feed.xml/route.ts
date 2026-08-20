import { getSiteSettings, listPublicPosts } from "@/db/blog";

export const dynamic = "force-dynamic";

function xml(value: string): string {
  return value.replace(/[<>&'"]/g, (character) => ({
    "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;",
  })[character] as string);
}

export async function GET(request: Request) {
  const [settings, posts] = await Promise.all([getSiteSettings(), listPublicPosts()]);
  const origin = new URL(request.url).origin;
  const items = posts.map((post) => `
    <item>
      <title>${xml(post.title)}</title>
      <link>${origin}/writing/${encodeURIComponent(post.slug)}</link>
      <guid>${origin}/writing/${encodeURIComponent(post.slug)}</guid>
      <description>${xml(post.excerpt)}</description>
      <pubDate>${new Date(post.publishedAt ?? post.createdAt).toUTCString()}</pubDate>
    </item>`).join("");
  const body = `<?xml version="1.0" encoding="UTF-8" ?>
    <rss version="2.0"><channel>
      <title>${xml(settings.siteTitle)} · ${xml(settings.englishTitle)}</title>
      <link>${origin}</link>
      <description>${xml(settings.description)}</description>
      <language>zh-CN</language>${items}
    </channel></rss>`;
  return new Response(body, { headers: { "content-type": "application/rss+xml; charset=utf-8" } });
}

import type { CoverTone, PostInput, PostStatus } from "./types";

const statuses: PostStatus[] = ["draft", "scheduled", "published", "archived"];
const tones: CoverTone[] = ["cobalt", "saffron", "sage", "ink"];
const slugPattern = /^[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*$/u;

function value(payload: Record<string, unknown>, key: string, max: number): string {
  const result = typeof payload[key] === "string" ? payload[key].trim() : "";
  return result.slice(0, max);
}

export function validatePostInput(payload: unknown): { input?: PostInput; error?: string } {
  if (!payload || typeof payload !== "object") return { error: "提交内容无效。" };
  const data = payload as Record<string, unknown>;
  const title = value(data, "title", 140);
  const slug = value(data, "slug", 160).toLowerCase();
  const excerpt = value(data, "excerpt", 320);
  const body = value(data, "body", 100_000);
  const topic = value(data, "topic", 40) || "随笔";
  const status = statuses.includes(data.status as PostStatus) ? (data.status as PostStatus) : "draft";
  const coverTone = tones.includes(data.coverTone as CoverTone) ? (data.coverTone as CoverTone) : "cobalt";
  if (!title) return { error: "请填写文章标题。" };
  if (!slug || !slugPattern.test(slug)) return { error: "Slug 只能包含文字、数字和连接线。" };
  if (!excerpt) return { error: "请填写文章摘要。" };
  if (!body) return { error: "正文还没有内容。" };
  let publishedAt = value(data, "publishedAt", 40) || null;
  if (publishedAt && Number.isNaN(Date.parse(publishedAt))) return { error: "发布时间无效。" };
  if (status === "published" && !publishedAt) publishedAt = new Date().toISOString();
  if (status === "scheduled" && !publishedAt) return { error: "定时发布需要选择时间。" };
  return {
    input: {
      title,
      slug,
      excerpt,
      body,
      topic,
      status,
      featured: Boolean(data.featured),
      coverTone,
      seoTitle: value(data, "seoTitle", 180),
      seoDescription: value(data, "seoDescription", 320),
      publishedAt: publishedAt ? new Date(publishedAt).toISOString() : null,
    },
  };
}

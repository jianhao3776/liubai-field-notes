import { createPost, getStudioStats, listStudioPosts } from "@/db/blog";
import { validatePostInput } from "@/lib/post-validation";
import { getStudioAccess } from "@/lib/studio-auth";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const access = await getStudioAccess();
    if (!access.ok) return Response.json({ error: access.error }, { status: access.status });
    const [posts, stats] = await Promise.all([listStudioPosts(), getStudioStats()]);
    return Response.json({ posts, stats });
  } catch {
    return Response.json({ error: "暂时无法读取文章。" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const access = await getStudioAccess();
    if (!access.ok) return Response.json({ error: access.error }, { status: access.status });
    const validation = validatePostInput(await request.json());
    if (!validation.input) return Response.json({ error: validation.error }, { status: 400 });
    const post = await createPost(validation.input);
    return Response.json({ post }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error && error.message.includes("UNIQUE")
      ? "这个 Slug 已经被另一篇文章使用。"
      : "保存失败，请稍后再试。";
    return Response.json({ error: message }, { status: 500 });
  }
}

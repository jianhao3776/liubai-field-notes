import { deletePost, updatePost } from "@/db/blog";
import { validatePostInput } from "@/lib/post-validation";
import { getStudioAccess } from "@/lib/studio-auth";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await getStudioAccess();
    if (!access.ok) return Response.json({ error: access.error }, { status: access.status });
    const validation = validatePostInput(await request.json());
    if (!validation.input) return Response.json({ error: validation.error }, { status: 400 });
    const { id } = await params;
    const post = await updatePost(id, validation.input);
    if (!post) return Response.json({ error: "文章不存在。" }, { status: 404 });
    return Response.json({ post });
  } catch (error) {
    const message = error instanceof Error && error.message.includes("UNIQUE")
      ? "这个 Slug 已经被另一篇文章使用。"
      : "保存失败，请稍后再试。";
    return Response.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await getStudioAccess();
    if (!access.ok) return Response.json({ error: access.error }, { status: access.status });
    const { id } = await params;
    await deletePost(id);
    return new Response(null, { status: 204 });
  } catch {
    return Response.json({ error: "删除失败，请稍后再试。" }, { status: 500 });
  }
}

import { subscribe } from "@/db/blog";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: Request) {
  try {
    const payload = (await request.json()) as { email?: unknown };
    const email = typeof payload.email === "string" ? payload.email.trim() : "";
    if (!emailPattern.test(email) || email.length > 254) {
      return Response.json({ error: "请填写有效的邮箱地址。" }, { status: 400 });
    }
    const result = await subscribe(email);
    return Response.json({
      message: result === "created" ? "已记下。下一封来信见。" : "这个邮箱已经在来信名单里了。",
    });
  } catch {
    return Response.json({ error: "暂时无法保存，请稍后再试。" }, { status: 500 });
  }
}

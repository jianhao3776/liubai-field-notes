import { getChatGPTUser, type ChatGPTUser } from "@/app/chatgpt-auth";
import { authorizeConfiguredOwner } from "@/db/blog";

export type StudioAccess =
  | { ok: true; user: ChatGPTUser }
  | { ok: false; status: 401 | 403; error: string };

export async function getStudioAccess(): Promise<StudioAccess> {
  const user = await getChatGPTUser();
  if (!user) return { ok: false, status: 401, error: "请先登录后再进入写作台。" };
  const allowed = await authorizeConfiguredOwner(user.userId, user.email);
  if (!allowed) return { ok: false, status: 403, error: "这个写作台只对站点所有者开放。" };
  return { ok: true, user };
}

import { getSiteSettings, updateSiteSettings } from "@/db/blog";
import { getStudioAccess } from "@/lib/studio-auth";

export const dynamic = "force-dynamic";

function field(payload: Record<string, unknown>, key: string, max: number): string {
  return (typeof payload[key] === "string" ? payload[key].trim() : "").slice(0, max);
}

export async function GET() {
  try {
    const access = await getStudioAccess();
    if (!access.ok) return Response.json({ error: access.error }, { status: access.status });
    return Response.json({ settings: await getSiteSettings() });
  } catch {
    return Response.json({ error: "暂时无法读取站点设置。" }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const access = await getStudioAccess();
    if (!access.ok) return Response.json({ error: access.error }, { status: access.status });
    const payload = (await request.json()) as Record<string, unknown>;
    const settings = {
      siteTitle: field(payload, "siteTitle", 40),
      englishTitle: field(payload, "englishTitle", 60),
      tagline: field(payload, "tagline", 120),
      description: field(payload, "description", 400),
      about: field(payload, "about", 5000),
      contactEmail: field(payload, "contactEmail", 254),
    };
    if (!settings.siteTitle || !settings.tagline || !settings.description) {
      return Response.json({ error: "站名、主张与站点描述不能为空。" }, { status: 400 });
    }
    return Response.json({ settings: await updateSiteSettings(settings) });
  } catch {
    return Response.json({ error: "保存失败，请稍后再试。" }, { status: 500 });
  }
}

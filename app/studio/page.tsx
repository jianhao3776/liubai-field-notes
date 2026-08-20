import { requireChatGPTUser, chatGPTSignOutPath } from "@/app/chatgpt-auth";
import Link from "next/link";
import { authorizeConfiguredOwner, getSiteSettings, getStudioStats, listStudioPosts } from "@/db/blog";
import { StudioApp } from "./StudioApp";
import "./studio.css";

export const dynamic = "force-dynamic";

async function StudioGate() {
  const user = await requireChatGPTUser("/studio");
  const allowed = await authorizeConfiguredOwner(user.userId, user.email);
  if (!allowed) {
    return (
      <main className="studio-access-denied">
        <p>403</p>
        <h1>这个写作台已有主人。</h1>
        <Link href="/">返回博客</Link>
      </main>
    );
  }
  const [posts, stats, settings] = await Promise.all([listStudioPosts(), getStudioStats(), getSiteSettings()]);
  return (
    <StudioApp
      initialPosts={posts}
      initialStats={stats}
      initialSettings={settings}
      user={{ displayName: user.displayName, email: user.email }}
      signOutPath={chatGPTSignOutPath("/")}
    />
  );
}

export default function StudioPage() {
  return <StudioGate />;
}

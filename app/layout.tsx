import type { Metadata } from "next";
import { headers } from "next/headers";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const requestHeaders = await headers();
  const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host") ?? "localhost:3000";
  const forwardedProtocol = requestHeaders.get("x-forwarded-proto");
  const protocol = forwardedProtocol ?? (host.startsWith("localhost") ? "http" : "https");
  const metadataBase = new URL(`${protocol}://${host}`);
  const socialImage = new URL("/og.png", metadataBase).toString();
  return {
    metadataBase,
    title: { default: "留白 · Field Notes", template: "%s｜留白" },
    description: "一份关于产品、技术与日常观察的个人刊物。",
    icons: { icon: "/og.png", shortcut: "/og.png" },
    alternates: { types: { "application/rss+xml": "/feed.xml" } },
    openGraph: {
      type: "website",
      locale: "zh_CN",
      siteName: "留白 · Field Notes",
      title: "留白 · Field Notes",
      description: "在技术的速度里，保留思考的慢。",
      images: [{ url: socialImage, width: 1731, height: 908, alt: "留白 · Field Notes" }],
    },
    twitter: {
      card: "summary_large_image",
      title: "留白 · Field Notes",
      description: "在技术的速度里，保留思考的慢。",
      images: [socialImage],
    },
  };
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}

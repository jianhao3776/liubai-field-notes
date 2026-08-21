import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import test from "node:test";

const execFileAsync = promisify(execFile);
const repositoryRoot = path.resolve(import.meta.dirname, "..");

const fallbackPost = `---
id: "fallback"
slug: "fallback"
title: "不应出现的后备文章"
excerpt: "fallback"
topic: "测试"
status: "published"
featured: true
coverTone: "ink"
seoTitle: ""
seoDescription: ""
publishedAt: "2026-01-01T00:00:00.000Z"
readingMinutes: 1
---

fallback
`;

const feishuPost = `---
id: "feishu-test"
slug: "feishu-test"
title: "飞书成为唯一文章源"
excerpt: "包含图片、视频与外链播放器。"
topic: "测试"
status: "published"
featured: true
coverTone: "cobalt"
seoTitle: ""
seoDescription: ""
publishedAt: "2026-08-21T00:00:00.000Z"
readingMinutes: 2
---

## 图文测试

![现场](media/feishu/pixel.png "图片说明")

@[video](media/feishu/clip.mp4 "视频说明")

@[embed](https://player.bilibili.com/player.html?bvid=BV1abcdef "外部视频")
`;

test("Pages build switches exclusively to Feishu and carries media into the artifact", async () => {
  const workspace = await mkdtemp(path.join(os.tmpdir(), "liubai-pages-feishu-"));
  try {
    await mkdir(path.join(workspace, "scripts"), { recursive: true });
    await mkdir(path.join(workspace, "lib", "feishu"), { recursive: true });
    await mkdir(path.join(workspace, "app"), { recursive: true });
    await mkdir(path.join(workspace, "content", "posts"), { recursive: true });
    await mkdir(path.join(workspace, "content", "feishu"), { recursive: true });
    await mkdir(path.join(workspace, "public", "media", "feishu"), { recursive: true });
    await cp(path.join(repositoryRoot, "scripts", "build-pages.mjs"), path.join(workspace, "scripts", "build-pages.mjs"));
    await cp(path.join(repositoryRoot, "lib", "feishu", "embed.mjs"), path.join(workspace, "lib", "feishu", "embed.mjs"));
    await cp(path.join(repositoryRoot, "app", "globals.css"), path.join(workspace, "app", "globals.css"));
    await cp(path.join(repositoryRoot, "content", "site.json"), path.join(workspace, "content", "site.json"));
    await cp(path.join(repositoryRoot, "public", "og.png"), path.join(workspace, "public", "og.png"));
    await writeFile(path.join(workspace, "content", "posts", "fallback.md"), fallbackPost);
    await writeFile(path.join(workspace, "content", "feishu", "feishu-test.md"), feishuPost);
    await writeFile(path.join(workspace, "content", "feishu", ".manifest.json"), '{"schemaVersion":1,"records":{}}\n');
    await writeFile(path.join(workspace, "public", "media", "feishu", "pixel.png"), new Uint8Array([137, 80, 78, 71]));
    await writeFile(path.join(workspace, "public", "media", "feishu", "clip.mp4"), new Uint8Array([0, 0, 0, 24]));

    const { stdout } = await execFileAsync(process.execPath, ["scripts/build-pages.mjs"], {
      cwd: workspace,
      env: { ...process.env, BASE_PATH: "/test/", SITE_URL: "https://example.test/test" },
    });
    assert.match(stdout, /Built and validated 1 posts/);
    assert.match(stdout, /Content source: Feishu CMS/);
    const home = await readFile(path.join(workspace, "site-dist", "index.html"), "utf8");
    assert.match(home, /飞书成为唯一文章源/);
    assert.doesNotMatch(home, /不应出现的后备文章/);
    const article = await readFile(path.join(workspace, "site-dist", "writing", "feishu-test", "index.html"), "utf8");
    assert.match(article, /<img src="\/test\/media\/feishu\/pixel\.png"/);
    assert.match(article, /<video src="\/test\/media\/feishu\/clip\.mp4"/);
    assert.match(article, /<iframe src="https:\/\/player\.bilibili\.com/);
    await readFile(path.join(workspace, "site-dist", "media", "feishu", "pixel.png"));
    await readFile(path.join(workspace, "site-dist", "media", "feishu", "clip.mp4"));
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});

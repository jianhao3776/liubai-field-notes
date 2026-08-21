import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { createFeishuClient } from "../lib/feishu/client.mjs";
import { extractDocxToken, fieldText, normalizeRecord, postMarkdown } from "../lib/feishu/content-model.mjs";
import { docxBlocks, renderDocx } from "../lib/feishu/docx.mjs";
import { normalizeVideoEmbed } from "../lib/feishu/embed.mjs";
import { listRecords, missingEnvironment, syncFeishu } from "../scripts/sync-feishu.mjs";

test("normalizes Feishu Base field variants and keeps drafts private", () => {
  assert.equal(fieldText([{ text: "留白" }, { name: "博客" }]), "留白 博客");
  assert.equal(extractDocxToken({ text: "正文", link: "https://example.feishu.cn/docx/docxABCDEFG" }), "docxABCDEFG");

  const published = normalizeRecord({
    record_id: "rec001",
    last_modified_time: 1_788_000_000_000,
    fields: {
      状态: "已发布",
      Slug: [{ text: "from-feishu" }],
      标题: "来自飞书",
      正文文档: { text: "正文", link: "https://example.feishu.cn/docx/docxABCDEFG" },
      精选: true,
      封面色: "sage",
    },
  });
  assert.equal(published.slug, "from-feishu");
  assert.equal(published.documentToken, "docxABCDEFG");
  assert.equal(published.featured, true);

  assert.equal(normalizeRecord({ record_id: "draft", fields: { 状态: "草稿" } }), null);
  assert.throws(() => normalizeRecord({
    record_id: "missing-date",
    fields: {
      状态: "已发布",
      Slug: "missing-date",
      标题: "缺少日期",
      正文文档: { link: "https://example.feishu.cn/docx/docxABCDEFG" },
    },
  }), /publishedAt/);
});

test("creates deterministic front matter and calculated reading time", () => {
  const markdown = postMarkdown({
    id: "feishu-rec001",
    slug: "from-feishu",
    title: "来自飞书",
    excerpt: "",
    topic: "创作",
    featured: false,
    coverTone: "cobalt",
    publishedAt: "2026-08-21T00:00:00.000Z",
    seoTitle: "",
    seoDescription: "",
  }, "一段来自飞书的正文。\n\n## 小标题");
  assert.match(markdown, /^---\nid: "feishu-rec001"/);
  assert.match(markdown, /readingMinutes: 1/);
  assert.match(markdown, /## 小标题/);
  assert.doesNotMatch(markdown, /undefined/);
});

test("reports secret names without exposing values", () => {
  assert.deepEqual(missingEnvironment({ FEISHU_APP_ID: "id" }), [
    "FEISHU_APP_SECRET",
    "FEISHU_BITABLE_APP_TOKEN",
    "FEISHU_BITABLE_TABLE_ID",
  ]);
});

test("retries Feishu application rate limits and supplies Docx context after a 403", async () => {
  let jsonAttempts = 0;
  const mediaQueries = [];
  const client = createFeishuClient({
    appId: "app-id",
    appSecret: "app-secret",
    apiRoot: "https://open.feishu.test/open-apis",
    fetchImpl: async (input) => {
      const url = new URL(input);
      if (url.pathname.endsWith("/tenant_access_token/internal")) {
        return Response.json({ code: 0, tenant_access_token: "token" });
      }
      if (url.pathname.endsWith("/rate-limited")) {
        jsonAttempts += 1;
        return jsonAttempts === 1
          ? Response.json({ code: 99991400, msg: "rate limited" }, { status: 400 })
          : Response.json({ code: 0, data: { ok: true } });
      }
      if (url.pathname.includes("/medias/media-token/download")) {
        mediaQueries.push(url.searchParams.get("extra"));
        return mediaQueries.length === 1
          ? new Response("forbidden", { status: 403 })
          : new Response(new Uint8Array([0xff, 0xd8, 0xff]), { headers: { "content-type": "image/jpeg" } });
      }
      throw new Error(`Unexpected URL ${url.pathname}`);
    },
  });

  assert.deepEqual(await client.requestJson("rate-limited"), { ok: true });
  assert.equal(jsonAttempts, 2);
  const media = await client.downloadMedia("media-token", { documentId: "docxABCDEFG" });
  assert.equal(media.contentType, "image/jpeg");
  assert.equal(mediaQueries[0], null);
  assert.deepEqual(JSON.parse(mediaQueries[1]), { doc_id: "docxABCDEFG", doc_type: "docx" });
});

test("streams media with a hard byte limit", async () => {
  const client = createFeishuClient({
    appId: "app-id",
    appSecret: "app-secret",
    apiRoot: "https://open.feishu.test/open-apis",
    fetchImpl: async (input) => {
      const url = new URL(input);
      if (url.pathname.endsWith("/tenant_access_token/internal")) {
        return Response.json({ code: 0, tenant_access_token: "token" });
      }
      return new Response(new Uint8Array([1, 2, 3, 4]));
    },
  });
  await assert.rejects(client.downloadMedia("large-token", { maxBytes: 3 }), /超过 3 bytes 上限/);
});

test("retries JSON media errors and never publishes an API error as an attachment", async () => {
  let limitedAttempts = 0;
  const client = createFeishuClient({
    appId: "app-id",
    appSecret: "app-secret",
    apiRoot: "https://open.feishu.test/open-apis",
    maxAttempts: 2,
    fetchImpl: async (input) => {
      const url = new URL(input);
      if (url.pathname.endsWith("/tenant_access_token/internal")) {
        return Response.json({ code: 0, tenant_access_token: "token" });
      }
      if (url.pathname.includes("/medias/limited-token/download")) {
        limitedAttempts += 1;
        return limitedAttempts === 1
          ? Response.json({ code: 99991400, msg: "rate limited" })
          : new Response(new Uint8Array([0xff, 0xd8, 0xff]), { headers: { "content-type": "image/jpeg" } });
      }
      return Response.json({ code: 12345, msg: "download failed for secret-file-token" });
    },
  });

  assert.equal((await client.downloadMedia("limited-token")).contentType, "image/jpeg");
  assert.equal(limitedAttempts, 2);
  await assert.rejects(client.downloadMedia("secret-file-token"), (error) => {
    assert.equal(error.name, "FeishuApiError");
    assert.equal(error.code, 12345);
    assert.doesNotMatch(`${error.message} ${JSON.stringify(error.details)}`, /secret-file-token/);
    return true;
  });
});

test("rejects broken pagination invariants", async () => {
  const brokenClient = {
    requestJson: async () => ({ has_more: true, items: [] }),
  };
  await assert.rejects(listRecords(brokenClient, "app", "table"), /缺少 page_token/);
  await assert.rejects(docxBlocks(brokenClient, "docxABCDEFG"), /缺少 page_token/);

  let calls = 0;
  const repeatingClient = {
    requestJson: async () => {
      calls += 1;
      return { has_more: true, page_token: "same-token", items: [] };
    },
  };
  await assert.rejects(listRecords(repeatingClient, "app", "table"), /重复 page_token/);
  assert.equal(calls, 2);
});

test("normalizes trusted video pages and downgrades unknown hosts", () => {
  assert.equal(normalizeVideoEmbed("https://www.bilibili.com/video/BV1abcdef").url, "https://player.bilibili.com/player.html?bvid=BV1abcdef");
  assert.equal(normalizeVideoEmbed("https://youtu.be/abcdefghijk").kind, "embed");
  assert.equal(normalizeVideoEmbed("https://example.com/watch/1").kind, "link");
  assert.equal(normalizeVideoEmbed("javascript:alert(1)").kind, "invalid");
});

test("never publishes active HTML or SVG attachments", async () => {
  const mediaDirectory = await mkdtemp(path.join(os.tmpdir(), "liubai-unsafe-media-"));
  try {
    await assert.rejects(renderDocx([
      { block_id: "root", block_type: 1, children: ["file"] },
      { block_id: "file", parent_id: "root", block_type: 23, file: { token: "unsafe-token", name: "payload.html" } },
    ], {
      client: {
        downloadMedia: async () => ({
          bytes: new TextEncoder().encode("<script>alert(1)</script>"),
          contentType: "text/html",
          contentDisposition: "",
        }),
      },
      documentId: "docxABCDEFG",
      mediaDirectory,
    }), /cannot safely publish|不能安全发布/);
    assert.deepEqual(await readdir(mediaDirectory), []);
  } finally {
    await rm(mediaDirectory, { recursive: true, force: true });
  }
});

test("fails closed when Feishu unexpectedly returns no published posts", async () => {
  const workspaceRoot = await mkdtemp(path.join(os.tmpdir(), "liubai-empty-feishu-"));
  let searchBody;
  const fetchImpl = async (input, init = {}) => {
    const url = new URL(input);
    if (url.pathname.endsWith("/tenant_access_token/internal")) {
      return Response.json({ code: 0, tenant_access_token: "token" });
    }
    searchBody = JSON.parse(init.body);
    return Response.json({ code: 0, data: { has_more: false, items: [] } });
  };
  try {
    await assert.rejects(syncFeishu({
      workspaceRoot,
      fetchImpl,
      environment: {
        FEISHU_APP_ID: "app-id",
        FEISHU_APP_SECRET: "app-secret",
        FEISHU_BITABLE_APP_TOKEN: "app-token",
        FEISHU_BITABLE_TABLE_ID: "table-id",
        FEISHU_API_ROOT: "https://open.feishu.test/open-apis",
      },
    }), /0 篇已发布文章/);
    assert.deepEqual(searchBody, { automatic_fields: true });
  } finally {
    await rm(workspaceRoot, { recursive: true, force: true });
  }
});

test("syncs only published records, downloads media, and reconciles output", async () => {
  const workspaceRoot = await mkdtemp(path.join(os.tmpdir(), "liubai-feishu-test-"));
  await mkdir(path.join(workspaceRoot, "content"), { recursive: true });
  await mkdir(path.join(workspaceRoot, "public", "media"), { recursive: true });

  const calls = [];
  const fetchImpl = async (input, init = {}) => {
    const url = new URL(input);
    calls.push(`${init.method || "GET"} ${url.pathname}`);
    if (url.pathname.endsWith("/auth/v3/tenant_access_token/internal")) {
      return Response.json({ code: 0, tenant_access_token: "tenant-token", expire: 7200 });
    }
    if (url.pathname.endsWith("/records/search")) {
      return Response.json({
        code: 0,
        data: {
          has_more: false,
          items: [
            {
              record_id: "rec-published",
              last_modified_time: 1_788_000_000_000,
              fields: {
                状态: "已发布",
                Slug: "hello-feishu",
                标题: "飞书里的文章",
                摘要: "图文与视频由飞书同步。",
                主题: "创作",
                正文文档: { link: "https://tenant.feishu.cn/docx/docxABCDEFG" },
                封面色: "saffron",
              },
            },
            { record_id: "rec-draft", fields: { 状态: "草稿" } },
          ],
        },
      });
    }
    if (url.pathname.endsWith("/docx/v1/documents/docxABCDEFG/blocks")) {
      return Response.json({
        code: 0,
        data: {
          has_more: false,
          items: [
            { block_id: "root", block_type: 1, children: ["heading", "paragraph", "picture", "movie", "embed"] },
            { block_id: "heading", parent_id: "root", block_type: 3, heading1: { elements: [{ text_run: { content: "从飞书开始" } }] } },
            { block_id: "paragraph", parent_id: "root", block_type: 2, text: { elements: [{ text_run: { content: "正文内容" } }] } },
            { block_id: "picture", parent_id: "root", block_type: 27, image: { token: "image-token", caption: { content: "现场照片" } } },
            { block_id: "movie", parent_id: "root", block_type: 23, file: { token: "video-token", name: "clip.mp4" } },
            { block_id: "embed", parent_id: "root", block_type: 26, iframe: { component: { url: "https://player.bilibili.com/player.html?bvid=BV1test" } } },
          ],
        },
      });
    }
    if (url.pathname.endsWith("/drive/v1/medias/image-token/download")) {
      return new Response(new Uint8Array([137, 80, 78, 71]), { headers: { "content-type": "image/png" } });
    }
    if (url.pathname.endsWith("/drive/v1/medias/video-token/download")) {
      return new Response(new Uint8Array([0, 0, 0, 24]), { headers: { "content-type": "video/mp4" } });
    }
    return Response.json({ code: 404, msg: `unexpected ${url.pathname}` }, { status: 404 });
  };

  try {
    const environment = {
      FEISHU_APP_ID: "app-id",
      FEISHU_APP_SECRET: "app-secret",
      FEISHU_BITABLE_APP_TOKEN: "app-token",
      FEISHU_BITABLE_TABLE_ID: "table-id",
      FEISHU_API_ROOT: "https://open.feishu.test/open-apis",
    };
    const result = await syncFeishu({
      workspaceRoot,
      fetchImpl,
      environment,
    });
    assert.deepEqual({ published: result.published, ignored: result.ignored, media: result.media }, { published: 1, ignored: 1, media: 2 });
    const post = await readFile(path.join(workspaceRoot, "content", "feishu", "hello-feishu.md"), "utf8");
    assert.match(post, /## 从飞书开始/);
    assert.match(post, /!\[现场照片\]\(media\/feishu\/[a-f0-9]{64}\.png/);
    assert.match(post, /@\[video\]\(media\/feishu\/[a-f0-9]{64}\.mp4/);
    assert.match(post, /@\[embed\]\(https:\/\/player\.bilibili\.com/);
    assert.doesNotMatch(post, /rec-draft|tenant-token|app-secret/);
    assert.equal((await readdir(path.join(workspaceRoot, "public", "media", "feishu"))).length, 2);
    assert.equal(calls.filter((call) => call.includes("/documents/")).length, 1, "draft document must never be fetched");

    const mediaCallsAfterFirstSync = calls.filter((call) => call.includes("/medias/")).length;
    await assert.rejects(syncFeishu({
      workspaceRoot,
      fetchImpl,
      environment: { ...environment, FEISHU_MAX_MEDIA_MB: "0.000003" },
    }), /历史飞书素材超过当前/);
    assert.equal(calls.filter((call) => call.includes("/medias/")).length, mediaCallsAfterFirstSync, "a lower file limit must reject cached media without downloading it again");

    await assert.rejects(syncFeishu({
      workspaceRoot,
      fetchImpl,
      environment: { ...environment, FEISHU_MAX_TOTAL_MEDIA_MB: "0.000005" },
    }), /媒体总量超过/);
    assert.equal(calls.filter((call) => call.includes("/medias/")).length, mediaCallsAfterFirstSync, "cached media should be reused before enforcing the total limit");

    const repeated = await syncFeishu({ workspaceRoot, fetchImpl, environment });
    assert.equal(repeated.media, 2);
    assert.equal(calls.filter((call) => call.includes("/medias/")).length, mediaCallsAfterFirstSync, "unchanged media must not be downloaded twice");
  } finally {
    await rm(workspaceRoot, { recursive: true, force: true });
  }
});

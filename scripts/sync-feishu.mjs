import { createHash, randomBytes } from "node:crypto";
import { access, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { createFeishuClient } from "../lib/feishu/client.mjs";
import { assertUniquePosts, mergeConfig, normalizeRecord, postMarkdown } from "../lib/feishu/content-model.mjs";
import { docxBlocks, renderDocx } from "../lib/feishu/docx.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function exists(file) {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

async function readConfig(configPath) {
  if (!(await exists(configPath))) return mergeConfig();
  const source = await readFile(configPath, "utf8");
  return mergeConfig(JSON.parse(source));
}

async function loadMediaCache(manifestPath, mediaDirectory) {
  try {
    const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
    const cache = new Map();
    for (const record of Object.values(manifest.records || {})) {
      for (const item of record.media || []) {
        if (!/^[a-f0-9]{64}$/.test(item.sourceTokenSha256 || "") || !/^[a-f0-9]{64}$/.test(item.sha256 || "")) continue;
        if (!Number.isSafeInteger(item.bytes) || item.bytes < 0 || path.basename(item.file || "") !== item.file) continue;
        cache.set(item.sourceTokenSha256, { ...item, sourcePath: path.join(mediaDirectory, item.file) });
      }
    }
    return cache;
  } catch {
    return new Map();
  }
}

function megabytes(environment, name, fallback, maximum) {
  const value = Number(environment[name] || fallback);
  if (!Number.isFinite(value) || value <= 0 || value >= maximum) {
    throw new Error(`${name} 必须是大于 0 且小于 ${maximum} 的数字`);
  }
  return value;
}

export async function listRecords(client, appToken, tableId) {
  const records = [];
  let pageToken = "";
  const seenPageTokens = new Set();
  do {
    const data = await client.requestJson(
      `bitable/v1/apps/${encodeURIComponent(appToken)}/tables/${encodeURIComponent(tableId)}/records/search`,
      {
        method: "POST",
        query: { page_size: 500, page_token: pageToken },
        body: { automatic_fields: true },
      },
    );
    records.push(...(data.items || []));
    if (!data.has_more) {
      pageToken = "";
      continue;
    }
    const nextPageToken = data.page_token || data.next_page_token || "";
    if (!nextPageToken) throw new Error("飞书多维表格分页响应缺少 page_token，已停止发布以防文章被误删");
    if (seenPageTokens.has(nextPageToken)) throw new Error("飞书多维表格返回了重复 page_token，已停止发布");
    seenPageTokens.add(nextPageToken);
    pageToken = nextPageToken;
  } while (pageToken);
  return records;
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

async function swapGeneratedDirectories({ stageContent, stageMedia, targetContent, targetMedia, workRoot }) {
  const backupContent = path.join(workRoot, "content-backup");
  const backupMedia = path.join(workRoot, "media-backup");
  const hadContent = await exists(targetContent);
  const hadMedia = await exists(targetMedia);
  let backedUpContent = false;
  let backedUpMedia = false;
  let installedContent = false;
  let installedMedia = false;

  try {
    if (hadContent) {
      await rename(targetContent, backupContent);
      backedUpContent = true;
    }
    if (hadMedia) {
      await rename(targetMedia, backupMedia);
      backedUpMedia = true;
    }
    await mkdir(path.dirname(targetContent), { recursive: true });
    await mkdir(path.dirname(targetMedia), { recursive: true });
    await rename(stageContent, targetContent);
    installedContent = true;
    await rename(stageMedia, targetMedia);
    installedMedia = true;
  } catch (error) {
    const rollbackErrors = [];
    const attempt = async (operation) => {
      try {
        await operation();
      } catch (rollbackError) {
        rollbackErrors.push(rollbackError);
      }
    };
    if (installedContent) await attempt(() => rm(targetContent, { recursive: true, force: true }));
    if (installedMedia) await attempt(() => rm(targetMedia, { recursive: true, force: true }));
    if (backedUpContent && await exists(backupContent)) await attempt(() => rename(backupContent, targetContent));
    if (backedUpMedia && await exists(backupMedia)) await attempt(() => rename(backupMedia, targetMedia));
    if (rollbackErrors.length) {
      error.preserveFeishuWorkRoot = true;
      error.message = `${error.message}；自动回滚也失败，临时备份已保留`;
    }
    throw error;
  }
}

function requiredEnvironment(environment) {
  return {
    appId: environment.FEISHU_APP_ID,
    appSecret: environment.FEISHU_APP_SECRET,
    appToken: environment.FEISHU_BITABLE_APP_TOKEN || environment.FEISHU_BASE_APP_TOKEN,
    tableId: environment.FEISHU_BITABLE_TABLE_ID || environment.FEISHU_TABLE_ID,
  };
}

export function missingEnvironment(environment = process.env) {
  const values = requiredEnvironment(environment);
  return [
    ["FEISHU_APP_ID", values.appId],
    ["FEISHU_APP_SECRET", values.appSecret],
    ["FEISHU_BITABLE_APP_TOKEN", values.appToken],
    ["FEISHU_BITABLE_TABLE_ID", values.tableId],
  ].filter(([, value]) => !String(value || "").trim()).map(([name]) => name);
}

export async function syncFeishu({
  environment = process.env,
  workspaceRoot = root,
  fetchImpl = globalThis.fetch,
} = {}) {
  const missing = missingEnvironment(environment);
  if (missing.length) throw new Error(`飞书同步缺少配置：${missing.join(", ")}`);

  const { appId, appSecret, appToken, tableId } = requiredEnvironment(environment);
  const client = createFeishuClient({
    appId,
    appSecret,
    apiRoot: environment.FEISHU_API_ROOT,
    fetchImpl,
  });
  const config = await readConfig(path.join(workspaceRoot, "content", "feishu.config.json"));
  const records = await listRecords(client, appToken, tableId);
  const posts = records.map((record) => normalizeRecord(record, config)).filter(Boolean);
  assertUniquePosts(posts);
  if (posts.length === 0 && String(environment.FEISHU_ALLOW_EMPTY || "").toLowerCase() !== "true") {
    throw new Error("飞书返回 0 篇已发布文章。为防高级权限配置错误导致整站撤稿，已停止发布；确认确需清空时设置 FEISHU_ALLOW_EMPTY=true");
  }
  if (posts.filter((post) => post.featured).length > 1) {
    throw new Error("飞书多维表格中最多只能有一篇“精选”文章");
  }

  const maximumMegabytes = megabytes(environment, "FEISHU_MAX_MEDIA_MB", 75, 100);
  const maximumTotalMegabytes = megabytes(environment, "FEISHU_MAX_TOTAL_MEDIA_MB", 700, 900);
  const maximumTotalBytes = maximumTotalMegabytes * 1024 * 1024;

  const workRoot = path.join(workspaceRoot, `.feishu-sync-${process.pid}-${randomBytes(4).toString("hex")}`);
  const stageContent = path.join(workRoot, "content");
  const stageMedia = path.join(workRoot, "media");
  const targetContent = path.join(workspaceRoot, "content", "feishu");
  const targetMedia = path.join(workspaceRoot, "public", "media", "feishu");
  const mediaCache = await loadMediaCache(path.join(targetContent, ".manifest.json"), targetMedia);
  await mkdir(stageContent, { recursive: true });
  await mkdir(stageMedia, { recursive: true });

  const manifest = { schemaVersion: 1, records: {} };
  const uniqueMedia = new Map();
  const warnings = [];
  let preserveWorkRoot = false;
  try {
    for (const post of posts.sort((a, b) => a.slug.localeCompare(b.slug))) {
      const blocks = await docxBlocks(client, post.documentToken);
      const rendered = await renderDocx(blocks, {
        client,
        documentId: post.documentToken,
        mediaDirectory: stageMedia,
        mediaCache,
        mediaUrlPrefix: "media/feishu",
        maxMediaBytes: maximumMegabytes * 1024 * 1024,
      });
      if (!rendered.markdown) throw new Error(`飞书文章“${post.title}”正文为空`);
      const markdown = postMarkdown(post, rendered.markdown);
      await writeFile(path.join(stageContent, `${post.slug}.md`), markdown, "utf8");
      manifest.records[post.recordId] = {
        slug: post.slug,
        documentTokenSha256: sha256(post.documentToken),
        outputSha256: sha256(markdown),
        media: rendered.media.map(({ tokenHash, sha256: mediaHash, file, mime, bytes }) => ({
          sourceTokenSha256: tokenHash,
          sha256: mediaHash,
          file,
          mime,
          bytes,
        })),
      };
      for (const item of rendered.media) uniqueMedia.set(item.sha256, item.bytes);
      const totalMediaBytes = [...uniqueMedia.values()].reduce((sum, bytes) => sum + bytes, 0);
      if (totalMediaBytes > maximumTotalBytes) {
        throw new Error(`飞书媒体总量超过 ${maximumTotalMegabytes} MB 上限，已停止发布以避免超过 GitHub Pages 容量`);
      }
      warnings.push(...rendered.warnings.map((warning) => `${post.slug}: ${warning}`));
    }
    const mediaCacheMaterial = Object.values(manifest.records)
      .flatMap((record) => record.media)
      .map((item) => `${item.sourceTokenSha256}:${item.sha256}:${item.file}:${item.mime}:${item.bytes}`)
      .sort()
      .join("\n");
    await writeFile(path.join(stageContent, ".manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
    await writeFile(path.join(stageContent, ".media-cache-key"), `${sha256(mediaCacheMaterial)}\n`, "utf8");
    await swapGeneratedDirectories({ stageContent, stageMedia, targetContent, targetMedia, workRoot });
  } catch (error) {
    preserveWorkRoot = Boolean(error.preserveFeishuWorkRoot);
    throw error;
  } finally {
    if (!preserveWorkRoot) await rm(workRoot, { recursive: true, force: true });
  }

  return {
    published: posts.length,
    ignored: records.length - posts.length,
    media: uniqueMedia.size,
    warnings,
  };
}

async function main() {
  const optional = process.argv.includes("--optional");
  const missing = missingEnvironment(process.env);
  if (missing.length && optional) {
    console.log(`Feishu sync skipped; missing ${missing.join(", ")}`);
    return;
  }
  const result = await syncFeishu();
  console.log(`Synced ${result.published} published Feishu posts (${result.ignored} non-public records ignored, ${result.media} media files).`);
  for (const warning of result.warnings) console.warn(`Warning: ${warning}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await main();
}

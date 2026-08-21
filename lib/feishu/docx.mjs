import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { normalizeVideoEmbed, safeHttpsUrl } from "./embed.mjs";

const TEXT_BLOCKS = new Map([
  [2, "text"],
  [3, "heading1"],
  [4, "heading2"],
  [5, "heading3"],
  [6, "heading4"],
  [7, "heading5"],
  [8, "heading6"],
  [9, "heading7"],
  [10, "heading8"],
  [11, "heading9"],
  [12, "bullet"],
  [13, "ordered"],
  [14, "code"],
  [15, "quote"],
  [17, "todo"],
]);

const EXTENSIONS = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
  ["image/gif", "gif"],
  ["video/mp4", "mp4"],
  ["video/webm", "webm"],
  ["video/quicktime", "mov"],
  ["application/pdf", "pdf"],
  ["text/plain", "txt"],
  ["application/zip", "zip"],
]);

const ACTIVE_CONTENT_TYPES = new Set([
  "text/html",
  "application/xhtml+xml",
  "image/svg+xml",
  "application/xml",
  "text/xml",
  "application/javascript",
  "text/javascript",
]);

function escapeMarkdown(value) {
  return String(value ?? "")
    .replaceAll("\\", "\\\\")
    .replaceAll("[", "\\[")
    .replaceAll("]", "\\]");
}

function escapeInlineCode(value) {
  return String(value ?? "").replaceAll("`", "ˋ");
}

function renderElement(element) {
  const run = element?.text_run;
  if (run) {
    const style = run.text_element_style || {};
    let content = escapeMarkdown(run.content || "");
    if (style.inline_code) content = `\`${escapeInlineCode(run.content || "")}\``;
    else {
      if (style.bold) content = `**${content}**`;
      if (style.italic) content = `*${content}*`;
      if (style.strikethrough) content = `~~${content}~~`;
    }
    const link = safeHttpsUrl(style.link?.url);
    if (link) content = `[${content}](${link})`;
    return content;
  }
  if (element?.mention_doc) {
    const title = escapeMarkdown(element.mention_doc.title || "飞书文档");
    const url = safeHttpsUrl(element.mention_doc.url);
    return url ? `[${title}](${url})` : title;
  }
  if (element?.mention_user) return "@成员";
  if (element?.equation?.content) return `\`${escapeInlineCode(element.equation.content)}\``;
  if (element?.link_preview) {
    const url = safeHttpsUrl(element.link_preview.url);
    const title = escapeMarkdown(element.link_preview.title || url || "链接");
    return url ? `[${title}](${url})` : title;
  }
  if (element?.file?.file_token) return "[文档内附件]";
  return "";
}

function blockText(block) {
  const key = TEXT_BLOCKS.get(block?.block_type);
  const elements = key ? block?.[key]?.elements : null;
  return Array.isArray(elements) ? elements.map(renderElement).join("").trim() : "";
}

function cleanCaption(value) {
  return String(value || "").replace(/[\r\n]+/g, " ").replaceAll('"', "'").trim();
}

function dispositionName(value) {
  const encoded = String(value || "").match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  if (encoded) {
    try {
      return decodeURIComponent(encoded);
    } catch {
      return encoded;
    }
  }
  return String(value || "").match(/filename="?([^";]+)"?/i)?.[1] || "";
}

function magicExtension(bytes) {
  if (bytes.length >= 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpg";
  if (bytes.length >= 4 && String.fromCharCode(...bytes.slice(0, 4)) === "GIF8") return "gif";
  if (bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") return "webp";
  if (bytes.length >= 8 && String.fromCharCode(...bytes.slice(4, 8)) === "ftyp") return "mp4";
  if (bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return "webm";
  return "";
}

function assetExtension(contentType, bytes) {
  return EXTENSIONS.get(contentType) || magicExtension(bytes) || "bin";
}

function assetKind(contentType, extension) {
  if (["image/jpeg", "image/png", "image/webp", "image/gif"].includes(contentType) || ["jpg", "jpeg", "png", "webp", "gif"].includes(extension)) return "image";
  if (["video/mp4", "video/webm", "video/quicktime"].includes(contentType) || ["mp4", "webm", "mov"].includes(extension)) return "video";
  return "file";
}

function mediaMarkdown(kind, url, caption) {
  const title = cleanCaption(caption);
  if (kind === "image") return `![${escapeMarkdown(title)}](${url}${title ? ` "${title}"` : ""})`;
  if (kind === "video") return `@[video](${url}${title ? ` "${title}"` : ""})`;
  return `[下载附件：${escapeMarkdown(title || "文件")}](${url})`;
}

function iframeMarkdown(block, warnings) {
  const rawUrl = block?.iframe?.component?.url;
  const normalized = normalizeVideoEmbed(rawUrl);
  if (normalized.kind === "invalid") {
    warnings.push("忽略了一个不安全或无效的外链媒体地址");
    return "";
  }
  if (normalized.kind !== "embed") {
    warnings.push(`外链媒体 ${normalized.host} 不在播放器白名单中，已降级为普通链接`);
    return `[观看外部视频](${normalized.url})`;
  }
  return `@[embed](${normalized.url} "外部视频")`;
}

export async function docxBlocks(client, documentId) {
  const items = [];
  let pageToken = "";
  const seenPageTokens = new Set();
  do {
    const data = await client.requestJson(`docx/v1/documents/${encodeURIComponent(documentId)}/blocks`, {
      query: {
        page_size: 500,
        page_token: pageToken,
        document_revision_id: -1,
      },
    });
    items.push(...(data.items || []));
    if (!data.has_more) {
      pageToken = "";
      continue;
    }
    const nextPageToken = data.page_token || data.next_page_token || "";
    if (!nextPageToken) throw new Error("飞书文档分页响应缺少 page_token，已停止发布以防正文被截断");
    if (seenPageTokens.has(nextPageToken)) throw new Error("飞书文档返回了重复 page_token，已停止发布");
    seenPageTokens.add(nextPageToken);
    pageToken = nextPageToken;
  } while (pageToken);
  return items;
}

export async function renderDocx(blocks, {
  client,
  documentId,
  mediaDirectory,
  mediaCache = new Map(),
  mediaUrlPrefix = "media/feishu",
  maxMediaBytes = 75 * 1024 * 1024,
} = {}) {
  const byId = new Map(blocks.map((block) => [block.block_id, block]));
  const rendered = new Set();
  const downloaded = new Map();
  const warnings = [];
  const media = [];

  async function download(token, preferredName, caption, expectedKind = "") {
    if (downloaded.has(token)) return downloaded.get(token);
    const promise = (async () => {
      const tokenHash = createHash("sha256").update(token).digest("hex");
      const cached = mediaCache.get(tokenHash);
      let result;
      if (cached) {
        try {
          if (!/^[a-f0-9]{64}\.(?:jpg|png|webp|gif|mp4|webm|mov|pdf|txt|zip|bin)$/.test(cached.file || "")) {
            throw new Error("invalid cached filename");
          }
          const bytes = new Uint8Array(await readFile(cached.sourcePath));
          if (bytes.byteLength > maxMediaBytes) {
            const limitError = new Error(`历史飞书素材超过当前 ${Math.round(maxMediaBytes / 1024 / 1024 * 10) / 10} MB 单文件上限`);
            limitError.name = "MediaSizeLimitError";
            throw limitError;
          }
          const digest = createHash("sha256").update(bytes).digest("hex");
          if (digest !== cached.sha256 || bytes.byteLength !== cached.bytes || !String(cached.file).startsWith(`${digest}.`)) {
            throw new Error("cached media checksum mismatch");
          }
          result = { bytes, contentType: cached.mime, contentDisposition: "" };
        } catch (error) {
          if (error?.name === "MediaSizeLimitError") throw error;
          warnings.push("一个历史媒体缓存校验失败，已重新从飞书下载");
        }
      }
      if (!result) result = await client.downloadMedia(token, { documentId, maxBytes: maxMediaBytes });
      const suppliedName = preferredName || dispositionName(result.contentDisposition);
      if (ACTIVE_CONTENT_TYPES.has(result.contentType)) {
        throw new Error(`飞书附件类型 ${result.contentType} 不能安全发布`);
      }
      const extension = assetExtension(result.contentType, result.bytes);
      const kind = assetKind(result.contentType, extension);
      if (expectedKind && kind !== expectedKind) {
        throw new Error(`飞书素材预期为${expectedKind === "image" ? "图片" : "视频"}，实际类型为 ${result.contentType}`);
      }
      const digest = createHash("sha256").update(result.bytes).digest("hex");
      const fileName = `${digest}.${extension}`;
      const destination = path.join(mediaDirectory, fileName);
      await mkdir(mediaDirectory, { recursive: true });
      await writeFile(destination, result.bytes);
      const item = {
        tokenHash,
        sha256: digest,
        file: fileName,
        mime: result.contentType,
        bytes: result.bytes.byteLength,
      };
      media.push(item);
      mediaCache.set(tokenHash, { ...item, sourcePath: destination });
      return mediaMarkdown(kind, `${mediaUrlPrefix}/${fileName}`, caption || suppliedName);
    })();
    downloaded.set(token, promise);
    return promise;
  }

  async function renderSequence(ids, depth = 0) {
    const parts = [];
    for (const id of ids || []) {
      const block = byId.get(id);
      if (!block || rendered.has(id)) continue;
      rendered.add(id);
      const own = await renderOwn(block, depth);
      if (own) parts.push(own);
      if (block.children?.length && ![19, 31].includes(block.block_type)) {
        const children = await renderSequence(block.children, depth + 1);
        if (children) parts.push(children);
      }
    }
    return parts.filter(Boolean).join("\n\n");
  }

  async function renderOwn(block, depth) {
    const type = block.block_type;
    const text = blockText(block);
    if (type === 2) return text;
    if (type >= 3 && type <= 11) return `${type === 3 ? "##" : "###"} ${text}`;
    if (type === 12) return `${"  ".repeat(Math.min(depth, 3))}- ${text}`;
    if (type === 13) return `${"  ".repeat(Math.min(depth, 3))}1. ${text}`;
    if (type === 14) {
      const fence = text.includes("```") ? "````" : "```";
      return `${fence}\n${text}\n${fence}`;
    }
    if (type === 15) return text.split("\n").map((line) => `> ${line}`).join("\n");
    if (type === 17) return `- ${block.todo?.style?.done ? "☑" : "☐"} ${text}`;
    if (type === 19) {
      const child = await renderSequence(block.children || [], depth + 1);
      return child ? child.split("\n").map((line) => `> ${line}`).join("\n") : "";
    }
    if (type === 22) return "---";
    if (type === 23 && block.file?.token) return download(block.file.token, block.file.name, block.file.name || "附件");
    if (type === 26) return iframeMarkdown(block, warnings);
    if (type === 27 && block.image?.token) {
      return download(block.image.token, "", block.image.caption?.content || "文章图片", "image");
    }
    if (type === 31) {
      const cells = [];
      for (const cellId of block.table?.cells || block.children || []) {
        const cell = byId.get(cellId);
        if (!cell) continue;
        rendered.add(cellId);
        const content = await renderSequence(cell.children || [], depth + 1);
        cells.push(content.replace(/\s+/g, " ").trim());
      }
      const columns = block.table?.property?.column_size || cells.length || 1;
      const rows = [];
      for (let index = 0; index < cells.length; index += columns) {
        rows.push(`- ${cells.slice(index, index + columns).filter(Boolean).join(" · ")}`);
      }
      return rows.join("\n");
    }
    if (![1, 24, 25, 32].includes(type)) warnings.push(`暂未完整支持飞书 block_type=${type}，已保留其中可读取的子内容`);
    return "";
  }

  const rootBlock = blocks.find((block) => block.block_type === 1);
  const roots = rootBlock?.children?.length
    ? rootBlock.children
    : blocks.filter((block) => !block.parent_id || block.parent_id === rootBlock?.block_id).map((block) => block.block_id);
  if (rootBlock?.block_id) rendered.add(rootBlock.block_id);
  const main = await renderSequence(roots);

  // A malformed or very old document can omit children arrays. Preserve its
  // top-level blocks in API order instead of silently dropping the article.
  const remainder = await renderSequence(blocks.map((block) => block.block_id));
  return {
    markdown: [main, remainder].filter(Boolean).join("\n\n").trim(),
    media: [...new Map(media.map((item) => [item.file, item])).values()],
    warnings: [...new Set(warnings)],
  };
}

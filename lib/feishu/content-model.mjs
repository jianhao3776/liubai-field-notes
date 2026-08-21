const DEFAULT_FIELDS = {
  id: ["文章标识", "Post ID", "ID"],
  slug: ["Slug", "slug"],
  title: ["标题", "Title"],
  excerpt: ["摘要", "Excerpt"],
  topic: ["主题", "分类", "Topic"],
  status: ["状态", "Status"],
  document: ["正文文档", "飞书文档", "文档链接", "Content Doc"],
  featured: ["精选", "置顶", "Featured"],
  coverTone: ["封面色", "Cover Tone"],
  publishedAt: ["发布时间", "Published At"],
  readingMinutes: ["阅读分钟", "阅读时长", "Reading Minutes"],
  seoTitle: ["SEO 标题", "SEO标题", "SEO Title"],
  seoDescription: ["SEO 描述", "SEO描述", "SEO Description"],
};

export const DEFAULT_FEISHU_CONFIG = {
  publishedStatuses: ["已发布", "发布", "published"],
  fields: DEFAULT_FIELDS,
};

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function mergeConfig(value = {}) {
  const suppliedFields = isObject(value.fields) ? value.fields : {};
  const fields = {};
  for (const [key, aliases] of Object.entries(DEFAULT_FIELDS)) {
    const supplied = suppliedFields[key];
    fields[key] = Array.isArray(supplied)
      ? supplied.map(String).filter(Boolean)
      : typeof supplied === "string" && supplied
        ? [supplied]
        : aliases;
  }
  const publishedStatuses = Array.isArray(value.publishedStatuses) && value.publishedStatuses.length
    ? value.publishedStatuses.map((item) => String(item).trim()).filter(Boolean)
    : DEFAULT_FEISHU_CONFIG.publishedStatuses;
  return { fields, publishedStatuses };
}

function flattenText(value) {
  if (value === null || value === undefined) return [];
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return [String(value)];
  if (Array.isArray(value)) return value.flatMap(flattenText);
  if (!isObject(value)) return [];
  for (const key of ["text", "name", "value", "label"]) {
    if (value[key] !== undefined) return flattenText(value[key]);
  }
  return [];
}

export function fieldText(value) {
  return flattenText(value).join(" ").replace(/\s+/g, " ").trim();
}

function findField(fields, aliases = []) {
  for (const alias of aliases) {
    if (Object.hasOwn(fields, alias)) return fields[alias];
  }
  return undefined;
}

function fieldBoolean(value) {
  if (typeof value === "boolean") return value;
  const text = fieldText(value).toLowerCase();
  return ["true", "1", "yes", "是", "已置顶", "精选"].includes(text);
}

function fieldNumber(value) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const parsed = Number(fieldText(value));
  return Number.isFinite(parsed) ? parsed : undefined;
}

function fieldUrl(value) {
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = fieldUrl(item);
      if (found) return found;
    }
    return "";
  }
  if (isObject(value)) {
    for (const key of ["link", "url", "text"]) {
      if (typeof value[key] === "string" && value[key].trim()) return value[key].trim();
    }
  }
  return "";
}

export function extractDocxToken(value) {
  const raw = fieldUrl(value) || fieldText(value);
  if (!raw) return "";
  const match = raw.match(/(?:\/docx\/|^)([A-Za-z0-9_-]{8,})(?:[/?#]|$)/);
  return match?.[1] || "";
}

function isoDate(value, fallbackTimestamp) {
  let candidate = value;
  if (typeof candidate !== "number") {
    const text = fieldText(candidate);
    candidate = /^\d+$/.test(text) ? Number(text) : text;
  }
  if (!candidate && fallbackTimestamp) candidate = Number(fallbackTimestamp);
  if (candidate === null || candidate === undefined || candidate === "" || candidate === 0) return "";
  if (typeof candidate === "number" && candidate < 10_000_000_000) candidate *= 1_000;
  const date = new Date(candidate);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

export function normalizeRecord(record, rawConfig = DEFAULT_FEISHU_CONFIG) {
  const config = mergeConfig(rawConfig);
  const fields = isObject(record?.fields) ? record.fields : {};
  const read = (name) => findField(fields, config.fields[name]);
  const status = fieldText(read("status"));
  const published = config.publishedStatuses.some((candidate) => candidate.toLowerCase() === status.toLowerCase());
  if (!published) return null;

  const recordId = String(record.record_id || "").trim();
  const post = {
    id: fieldText(read("id")) || `feishu-${recordId}`,
    recordId,
    slug: fieldText(read("slug")).toLowerCase(),
    title: fieldText(read("title")),
    excerpt: fieldText(read("excerpt")),
    topic: fieldText(read("topic")) || "随笔",
    featured: fieldBoolean(read("featured")),
    coverTone: fieldText(read("coverTone")) || "cobalt",
    publishedAt: isoDate(read("publishedAt"), record.last_modified_time || record.created_time),
    readingMinutes: fieldNumber(read("readingMinutes")),
    seoTitle: fieldText(read("seoTitle")),
    seoDescription: fieldText(read("seoDescription")),
    documentToken: extractDocxToken(read("document")),
  };

  const missing = ["recordId", "slug", "title", "publishedAt", "documentToken"].filter((field) => !post[field]);
  if (missing.length) throw new Error(`飞书已发布记录 ${recordId || "（无 record_id）"} 缺少：${missing.join(", ")}`);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(post.slug)) {
    throw new Error(`飞书记录 ${recordId} 的 Slug“${post.slug}”无效，只能使用小写字母、数字和连字符`);
  }
  if (!["cobalt", "saffron", "sage", "ink"].includes(post.coverTone)) {
    throw new Error(`飞书记录 ${recordId} 的封面色“${post.coverTone}”无效`);
  }
  return post;
}

export function assertUniquePosts(posts) {
  for (const key of ["id", "slug"]) {
    const seen = new Map();
    for (const post of posts) {
      if (seen.has(post[key])) {
        throw new Error(`飞书记录 ${post.recordId} 与 ${seen.get(post[key])} 的 ${key} 重复：${post[key]}`);
      }
      seen.set(post[key], post.recordId);
    }
  }
}

export function yamlString(value) {
  return JSON.stringify(String(value ?? "").replace(/\s+/g, " ").trim());
}

export function postMarkdown(post, body) {
  const normalizedBody = String(body || "").trim();
  const fallbackExcerpt = normalizedBody
    .replace(/!\[[^\n]*\]\([^)]*\)|@\[(?:video|embed)\]\([^)]*\)/g, " ")
    .replace(/[#>*_`~[\]()-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 110);
  const excerpt = post.excerpt || fallbackExcerpt || "一篇来自飞书写作台的文章。";
  const readingMinutes = Math.max(1, Math.round(post.readingMinutes || normalizedBody.replace(/\s+/g, "").length / 450));
  return `---
id: ${yamlString(post.id)}
slug: ${yamlString(post.slug)}
title: ${yamlString(post.title)}
excerpt: ${yamlString(excerpt)}
topic: ${yamlString(post.topic)}
status: "published"
featured: ${post.featured ? "true" : "false"}
coverTone: ${yamlString(post.coverTone)}
seoTitle: ${yamlString(post.seoTitle)}
seoDescription: ${yamlString(post.seoDescription)}
publishedAt: ${yamlString(post.publishedAt)}
readingMinutes: ${readingMinutes}
---

${normalizedBody}
`;
}

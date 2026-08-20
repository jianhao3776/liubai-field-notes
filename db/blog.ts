import { defaultSettings, fallbackPosts } from "@/lib/fallback-content";
import {
  getConfiguredStudioOwner,
  isConfiguredStudioOwner,
  type StudioOwnerEnvironment,
} from "@/lib/studio-owner";
import type {
  BlogPost,
  CoverTone,
  PostInput,
  PostStatus,
  SiteSettings,
  StudioStats,
} from "@/lib/types";

type Row = Record<string, unknown>;
type BlogRuntimeEnvironment = StudioOwnerEnvironment & {
  DB?: D1Database;
};

const postColumns = `
  id, slug, title, excerpt, body, topic, status, featured, cover_tone,
  seo_title, seo_description, published_at, created_at, updated_at
`;

let initialization: Promise<D1Database | null> | null = null;

async function runtimeEnvironmentOrNull(): Promise<BlogRuntimeEnvironment | null> {
  try {
    const { env } = await import("cloudflare:workers");
    return env as BlogRuntimeEnvironment;
  } catch {
    return null;
  }
}

async function databaseOrNull(): Promise<D1Database | null> {
  return (await runtimeEnvironmentOrNull())?.DB ?? null;
}

async function initializeDatabase(): Promise<D1Database | null> {
  if (initialization) return initialization;

  initialization = (async () => {
    const db = await databaseOrNull();
    if (!db) return null;

    await db.batch([
      db.prepare(`CREATE TABLE IF NOT EXISTS posts (
        id TEXT PRIMARY KEY NOT NULL,
        slug TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        excerpt TEXT NOT NULL DEFAULT '',
        body TEXT NOT NULL DEFAULT '',
        topic TEXT NOT NULL DEFAULT '随笔',
        status TEXT NOT NULL DEFAULT 'draft',
        featured INTEGER NOT NULL DEFAULT 0,
        cover_tone TEXT NOT NULL DEFAULT 'cobalt',
        seo_title TEXT NOT NULL DEFAULT '',
        seo_description TEXT NOT NULL DEFAULT '',
        published_at TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`),
      db.prepare(`CREATE UNIQUE INDEX IF NOT EXISTS idx_posts_slug ON posts(slug)`),
      db.prepare(`CREATE INDEX IF NOT EXISTS idx_posts_status_published_at ON posts(status, published_at)`),
      db.prepare(`CREATE TABLE IF NOT EXISTS site_settings (
        id INTEGER PRIMARY KEY NOT NULL,
        site_title TEXT NOT NULL,
        english_title TEXT NOT NULL,
        tagline TEXT NOT NULL,
        description TEXT NOT NULL,
        about TEXT NOT NULL,
        contact_email TEXT NOT NULL,
        owner_user_id TEXT,
        owner_email TEXT,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`),
      db.prepare(`CREATE TABLE IF NOT EXISTS subscribers (
        id TEXT PRIMARY KEY NOT NULL,
        email TEXT NOT NULL UNIQUE,
        status TEXT NOT NULL DEFAULT 'active',
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`),
      db.prepare(`CREATE UNIQUE INDEX IF NOT EXISTS idx_subscribers_email ON subscribers(email)`),
    ]);

    await db
      .prepare(`INSERT OR IGNORE INTO site_settings (
        id, site_title, english_title, tagline, description, about, contact_email, updated_at
      ) VALUES (1, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(
        defaultSettings.siteTitle,
        defaultSettings.englishTitle,
        defaultSettings.tagline,
        defaultSettings.description,
        defaultSettings.about,
        defaultSettings.contactEmail,
        defaultSettings.updatedAt,
      )
      .run();

    const count = await db.prepare("SELECT COUNT(*) AS count FROM posts").first<{ count: number }>();
    if (!count?.count) {
      await db.batch(
        fallbackPosts.map((post) =>
          db
            .prepare(`INSERT OR IGNORE INTO posts (
              id, slug, title, excerpt, body, topic, status, featured, cover_tone,
              seo_title, seo_description, published_at, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
            .bind(
              post.id,
              post.slug,
              post.title,
              post.excerpt,
              post.body,
              post.topic,
              post.status,
              post.featured ? 1 : 0,
              post.coverTone,
              post.seoTitle,
              post.seoDescription,
              post.publishedAt,
              post.createdAt,
              post.updatedAt,
            ),
        ),
      );
    }

    await db.prepare("PRAGMA optimize").run();
    return db;
  })();

  try {
    return await initialization;
  } catch (error) {
    initialization = null;
    throw error;
  }
}

async function requireDatabase(): Promise<D1Database> {
  const db = await initializeDatabase();
  if (!db) throw new Error("The blog database is unavailable in this environment.");
  return db;
}

function text(row: Row, key: string): string {
  return typeof row[key] === "string" ? (row[key] as string) : "";
}

function toPost(row: Row): BlogPost {
  const body = text(row, "body");
  return {
    id: text(row, "id"),
    slug: text(row, "slug"),
    title: text(row, "title"),
    excerpt: text(row, "excerpt"),
    body,
    topic: text(row, "topic"),
    status: text(row, "status") as PostStatus,
    featured: Boolean(row.featured),
    coverTone: text(row, "cover_tone") as CoverTone,
    seoTitle: text(row, "seo_title"),
    seoDescription: text(row, "seo_description"),
    publishedAt: text(row, "published_at") || null,
    createdAt: text(row, "created_at"),
    updatedAt: text(row, "updated_at"),
    readingMinutes: readingTime(body),
  };
}

export function readingTime(body: string): number {
  const hanCharacters = (body.match(/[\u3400-\u9fff]/g) ?? []).length;
  const latinWords = (body.replace(/[\u3400-\u9fff]/g, " ").match(/[\p{L}\p{N}]+/gu) ?? []).length;
  return Math.max(1, Math.ceil(hanCharacters / 350 + latinWords / 220));
}

export async function listPublicPosts(topic?: string, limit?: number): Promise<BlogPost[]> {
  try {
    const db = await initializeDatabase();
    if (!db) return filterFallback(topic, limit);
    const now = new Date().toISOString();
    const topicClause = topic ? " AND topic = ?" : "";
    const limitClause = limit ? ` LIMIT ${Math.max(1, Math.floor(limit))}` : "";
    const query = `SELECT ${postColumns} FROM posts
      WHERE ((status = 'published') OR (status = 'scheduled' AND published_at <= ?))
      ${topicClause}
      ORDER BY featured DESC, published_at DESC${limitClause}`;
    const statement = topic ? db.prepare(query).bind(now, topic) : db.prepare(query).bind(now);
    const result = await statement.all<Row>();
    return result.results.map(toPost);
  } catch {
    return filterFallback(topic, limit);
  }
}

function filterFallback(topic?: string, limit?: number): BlogPost[] {
  const posts = topic ? fallbackPosts.filter((post) => post.topic === topic) : fallbackPosts;
  return typeof limit === "number" ? posts.slice(0, limit) : posts;
}

export async function getPublicPost(slug: string): Promise<BlogPost | null> {
  try {
    const db = await initializeDatabase();
    if (!db) return fallbackPosts.find((post) => post.slug === slug) ?? null;
    const now = new Date().toISOString();
    const row = await db
      .prepare(`SELECT ${postColumns} FROM posts
        WHERE slug = ? AND ((status = 'published') OR (status = 'scheduled' AND published_at <= ?))`)
      .bind(slug, now)
      .first<Row>();
    return row ? toPost(row) : null;
  } catch {
    return fallbackPosts.find((post) => post.slug === slug) ?? null;
  }
}

export async function getSiteSettings(): Promise<SiteSettings> {
  try {
    const db = await initializeDatabase();
    if (!db) return defaultSettings;
    const row = await db.prepare("SELECT * FROM site_settings WHERE id = 1").first<Row>();
    if (!row) return defaultSettings;
    return {
      siteTitle: text(row, "site_title"),
      englishTitle: text(row, "english_title"),
      tagline: text(row, "tagline"),
      description: text(row, "description"),
      about: text(row, "about"),
      contactEmail: text(row, "contact_email"),
      ownerUserId: text(row, "owner_user_id") || null,
      ownerEmail: text(row, "owner_email") || null,
      updatedAt: text(row, "updated_at"),
    };
  } catch {
    return defaultSettings;
  }
}

export async function authorizeConfiguredOwner(userId: string, email: string): Promise<boolean> {
  const configuredOwner = getConfiguredStudioOwner(await runtimeEnvironmentOrNull());
  if (!configuredOwner || !isConfiguredStudioOwner({ userId, email }, configuredOwner)) {
    return false;
  }

  const db = await requireDatabase();
  await db
    .prepare(`UPDATE site_settings
      SET owner_user_id = ?, owner_email = ?, updated_at = ?
      WHERE id = 1`)
    .bind(configuredOwner.userId, configuredOwner.email ?? email, new Date().toISOString())
    .run();
  const owner = await db
    .prepare("SELECT owner_user_id FROM site_settings WHERE id = 1")
    .first<{ owner_user_id: string | null }>();
  return owner?.owner_user_id === configuredOwner.userId;
}

export async function listStudioPosts(): Promise<BlogPost[]> {
  const db = await requireDatabase();
  const result = await db
    .prepare(`SELECT ${postColumns} FROM posts ORDER BY updated_at DESC`)
    .all<Row>();
  return result.results.map(toPost);
}

export async function getStudioStats(): Promise<StudioStats> {
  const db = await requireDatabase();
  const [postCounts, subscriberCounts, bodies] = await Promise.all([
    db.prepare(`SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END) AS published,
      SUM(CASE WHEN status = 'draft' THEN 1 ELSE 0 END) AS drafts,
      SUM(CASE WHEN status = 'scheduled' THEN 1 ELSE 0 END) AS scheduled
      FROM posts`).first<Row>(),
    db.prepare("SELECT COUNT(*) AS count FROM subscribers WHERE status = 'active'").first<Row>(),
    db.prepare("SELECT body FROM posts").all<{ body: string }>(),
  ]);
  return {
    total: Number(postCounts?.total ?? 0),
    published: Number(postCounts?.published ?? 0),
    drafts: Number(postCounts?.drafts ?? 0),
    scheduled: Number(postCounts?.scheduled ?? 0),
    subscribers: Number(subscriberCounts?.count ?? 0),
    words: bodies.results.reduce((sum, row) => sum + row.body.length, 0),
  };
}

export async function createPost(input: PostInput): Promise<BlogPost> {
  const db = await requireDatabase();
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  await db
    .prepare(`INSERT INTO posts (
      id, slug, title, excerpt, body, topic, status, featured, cover_tone,
      seo_title, seo_description, published_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(
      id,
      input.slug,
      input.title,
      input.excerpt,
      input.body,
      input.topic,
      input.status,
      input.featured ? 1 : 0,
      input.coverTone,
      input.seoTitle,
      input.seoDescription,
      input.publishedAt,
      now,
      now,
    )
    .run();
  return (await getStudioPost(id)) as BlogPost;
}

export async function updatePost(id: string, input: PostInput): Promise<BlogPost | null> {
  const db = await requireDatabase();
  await db
    .prepare(`UPDATE posts SET
      slug = ?, title = ?, excerpt = ?, body = ?, topic = ?, status = ?, featured = ?,
      cover_tone = ?, seo_title = ?, seo_description = ?, published_at = ?, updated_at = ?
      WHERE id = ?`)
    .bind(
      input.slug,
      input.title,
      input.excerpt,
      input.body,
      input.topic,
      input.status,
      input.featured ? 1 : 0,
      input.coverTone,
      input.seoTitle,
      input.seoDescription,
      input.publishedAt,
      new Date().toISOString(),
      id,
    )
    .run();
  return getStudioPost(id);
}

async function getStudioPost(id: string): Promise<BlogPost | null> {
  const db = await requireDatabase();
  const row = await db
    .prepare(`SELECT ${postColumns} FROM posts WHERE id = ?`)
    .bind(id)
    .first<Row>();
  return row ? toPost(row) : null;
}

export async function deletePost(id: string): Promise<void> {
  const db = await requireDatabase();
  await db.prepare("DELETE FROM posts WHERE id = ?").bind(id).run();
}

export async function updateSiteSettings(
  patch: Pick<SiteSettings, "siteTitle" | "englishTitle" | "tagline" | "description" | "about" | "contactEmail">,
): Promise<SiteSettings> {
  const db = await requireDatabase();
  await db
    .prepare(`UPDATE site_settings SET
      site_title = ?, english_title = ?, tagline = ?, description = ?, about = ?,
      contact_email = ?, updated_at = ? WHERE id = 1`)
    .bind(
      patch.siteTitle,
      patch.englishTitle,
      patch.tagline,
      patch.description,
      patch.about,
      patch.contactEmail,
      new Date().toISOString(),
    )
    .run();
  return getSiteSettings();
}

export async function subscribe(email: string): Promise<"created" | "exists"> {
  const db = await requireDatabase();
  const normalized = email.trim().toLowerCase();
  const existing = await db
    .prepare("SELECT id FROM subscribers WHERE email = ?")
    .bind(normalized)
    .first<{ id: string }>();
  if (existing) return "exists";
  await db
    .prepare("INSERT INTO subscribers (id, email, status, created_at) VALUES (?, ?, 'active', ?)")
    .bind(crypto.randomUUID(), normalized, new Date().toISOString())
    .run();
  return "created";
}

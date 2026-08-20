export type PostStatus = "draft" | "scheduled" | "published" | "archived";

export type CoverTone = "cobalt" | "saffron" | "sage" | "ink";

export interface BlogPost {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  body: string;
  topic: string;
  status: PostStatus;
  featured: boolean;
  coverTone: CoverTone;
  seoTitle: string;
  seoDescription: string;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  readingMinutes: number;
}

export interface SiteSettings {
  siteTitle: string;
  englishTitle: string;
  tagline: string;
  description: string;
  about: string;
  contactEmail: string;
  ownerUserId: string | null;
  ownerEmail: string | null;
  updatedAt: string;
}

export interface StudioStats {
  total: number;
  published: number;
  drafts: number;
  scheduled: number;
  subscribers: number;
  words: number;
}

export interface PostInput {
  slug: string;
  title: string;
  excerpt: string;
  body: string;
  topic: string;
  status: PostStatus;
  featured: boolean;
  coverTone: CoverTone;
  seoTitle: string;
  seoDescription: string;
  publishedAt: string | null;
}

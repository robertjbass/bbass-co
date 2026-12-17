import fs from 'node:fs'
import path from 'node:path'
import matter from 'gray-matter'
import { BlogType } from '@/collections/Blog/constants'
import type { Blog, Media, Tag } from '@/payload-types'

// Frontmatter mirrors the Blog collection 1:1 so both sources produce
// identically-shaped Blog objects downstream consumers can render without
// source-specific branching.
type FrontmatterImage =
  | string
  | { url: string; alt?: string; width?: number; height?: number }

type FrontmatterSeo = {
  metaTitle?: string
  metaDescription?: string
  ogImage?: FrontmatterImage
  noIndex?: boolean
}

type Frontmatter = {
  title: string
  slug: string
  excerpt?: string
  published?: boolean
  publishedAt?: string
  author?: string
  type?: BlogType
  featuredImage?: FrontmatterImage
  tags?: { name: string; slug: string }[]
  seo?: FrontmatterSeo
}

export type MarkdownPost = Blog & {
  markdownBody: string
  author?: string
  tags: Tag[]
}

function getContentDir() {
  return path.join(process.cwd(), 'content/blog')
}

function deterministicId(slug: string): number {
  let hash = 0
  for (let i = 0; i < slug.length; i++) {
    hash = (hash << 5) - hash + slug.charCodeAt(i)
    hash |= 0
  }
  return Math.abs(hash)
}

export function synthesizeTag(tag: { name: string; slug: string }): Tag {
  return {
    id: deterministicId(tag.slug),
    name: tag.name,
    slug: tag.slug,
    updatedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
  } as Tag
}

export function synthesizeMedia(
  slug: string,
  key: string,
  image: FrontmatterImage | undefined,
): Media | null {
  if (!image) return null
  const now = new Date().toISOString()
  if (typeof image === 'string') {
    return {
      id: deterministicId(`${slug}-${key}`),
      alt: '',
      url: image,
      updatedAt: now,
      createdAt: now,
    } as Media
  }
  return {
    id: deterministicId(`${slug}-${key}`),
    alt: image.alt ?? '',
    url: image.url,
    ...(image.width !== undefined && { width: image.width }),
    ...(image.height !== undefined && { height: image.height }),
    updatedAt: now,
    createdAt: now,
  } as Media
}

function synthesizeSeo(
  slug: string,
  seo: FrontmatterSeo | undefined,
): Blog['seo'] {
  return {
    metaTitle: seo?.metaTitle ?? null,
    metaDescription: seo?.metaDescription ?? null,
    ogImage: synthesizeMedia(slug, 'seo-ogImage', seo?.ogImage),
    noIndex: seo?.noIndex ?? false,
  }
}

function synthesizeBlog(frontmatter: Frontmatter): Blog {
  const id = deterministicId(frontmatter.slug)
  const timestamp = frontmatter.publishedAt ?? new Date().toISOString()
  return {
    id,
    title: frontmatter.title,
    slug: frontmatter.slug,
    type: frontmatter.type ?? BlogType.Other,
    excerpt: frontmatter.excerpt ?? null,
    published: frontmatter.published,
    publishedAt: frontmatter.publishedAt ?? null,
    featuredImage: synthesizeMedia(
      frontmatter.slug,
      'featuredImage',
      frontmatter.featuredImage,
    ),
    seo: synthesizeSeo(frontmatter.slug, frontmatter.seo),
    updatedAt: timestamp,
    createdAt: timestamp,
  }
}

function readMarkdownFiles() {
  const contentDir = getContentDir()
  if (!fs.existsSync(contentDir)) return []

  return fs
    .readdirSync(contentDir)
    .filter((f) => f.endsWith('.md'))
    .map((filename) => {
      const filePath = path.join(contentDir, filename)
      const raw = fs.readFileSync(filePath, 'utf-8')
      const { data, content } = matter(raw)
      for (const key of ['publishedAt', 'updatedAt']) {
        if (data[key] instanceof Date) data[key] = data[key].toISOString()
      }
      return {
        frontmatter: data as Frontmatter,
        body: content,
        filename,
      }
    })
}

function tagsFromFrontmatter(frontmatter: Frontmatter): Tag[] {
  return (frontmatter.tags ?? []).map(synthesizeTag)
}

export type MarkdownListing = {
  post: Blog
  tags: Tag[]
}

export function isPublicFile(post: Blog, now: string) {
  return (
    post.published !== false &&
    Boolean(post.publishedAt && Date.parse(post.publishedAt) <= Date.parse(now))
  )
}

export function getMarkdownPosts(): MarkdownListing[] {
  return readMarkdownFiles()
    .map(({ frontmatter }) => ({
      post: synthesizeBlog(frontmatter),
      tags: tagsFromFrontmatter(frontmatter),
    }))
    .sort((a, b) => {
      const ad = a.post.publishedAt ?? ''
      const bd = b.post.publishedAt ?? ''
      return bd.localeCompare(ad)
    })
}

function markdownPost(
  match: ReturnType<typeof readMarkdownFiles>[number],
): MarkdownPost {
  return {
    ...synthesizeBlog(match.frontmatter),
    markdownBody: match.body,
    author: match.frontmatter.author,
    tags: tagsFromFrontmatter(match.frontmatter),
  }
}

export function getMarkdownPostBySlug(slug: string): MarkdownPost | null {
  const match = readMarkdownFiles().find((f) => f.frontmatter.slug === slug)
  return match ? markdownPost(match) : null
}
export function readMarkdownPosts() {
  return readMarkdownFiles().map(markdownPost)
}

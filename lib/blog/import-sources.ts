import { readMarkdownPosts } from '@/lib/blog/markdown-source'
export async function readSources() {
  return readMarkdownPosts().map((post) => {
    const {
      title,
      slug,
      excerpt,
      markdownBody,
      author,
      tags,
      type,
      seo,
      featuredImage,
      published,
      publishedAt,
    } = post
    return {
      input: {
        title,
        slug,
        excerpt,
        markdownBody,
        author,
        type,
        publishedAt,
        postTags: tags.map(({ name, slug }) => ({ name, slug })),
        seo: {
          metaTitle: seo?.metaTitle,
          metaDescription: seo?.metaDescription,
          noIndex: seo?.noIndex ?? false,
        },
      },
      publicFile: published !== false && Boolean(publishedAt),
      additional: {
        importedCoverUrl:
          typeof featuredImage === 'object' ? featuredImage?.url : null,
        importedShareUrl:
          typeof seo?.ogImage === 'object' ? seo.ogImage?.url : null,
      },
    }
  })
}

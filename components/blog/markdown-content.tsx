import {
  markdownInlineCode,
  markdownTableComponents,
} from '@/components/blog/markdown-table'
import {
  extractTextContent,
  MarkdownCodeBlock,
  readCodeFence,
} from '@/components/blog/markdown-code-block'
import { MarkdownAsync } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { highlightMarkdownCode } from '@/components/blog/highlight-markdown-code'
import type { Components } from 'react-markdown'
import { blogLinkAttrs } from '@/lib/blog/link-policy'

// GitHub-style heading slug, matching the `#anchor` targets the posts' own
// "## Contents" tables of contents link to. Without an id on the heading those
// in-post anchors are dead, so we slug every heading the same way the links
// assume.
function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
}

const components: Components = {
  // Fenced blocks are handled HERE rather than in `code` below, because the
  // <pre> wrapper is the only reliable signal that a block is a fence at all:
  // markdown compiles both inline code and fenced code to a <code> element,
  // and a fence with no language tag carries no `language-*` class to tell
  // them apart. Handling it in `code` meant every bare ``` fence fell through
  // to the inline branch and rendered as wrapped prose instead of a code
  // block. An untagged fence renders as plain `text` instead.
  async pre({ children }) {
    const fence = readCodeFence(children)
    return (
      <MarkdownCodeBlock {...fence} html={await highlightMarkdownCode(fence)} />
    )
  },
  // `scroll-mt` keeps the anchored heading clear of the sticky nav on jump.
  h2({ children }) {
    return (
      <h2 id={slugify(extractTextContent(children))} className="scroll-mt-24">
        {children}
      </h2>
    )
  },
  h3({ children }) {
    return (
      <h3 id={slugify(extractTextContent(children))} className="scroll-mt-24">
        {children}
      </h3>
    )
  },
  h4({ children }) {
    return (
      <h4 id={slugify(extractTextContent(children))} className="scroll-mt-24">
        {children}
      </h4>
    )
  },
  // Inline code only: `pre` above intercepts every fenced block before its
  // child <code> is ever rendered.
  code: markdownInlineCode,
  ...markdownTableComponents,
  // `node` is react-markdown's mdast node. It is not a DOM attribute, so it has
  // to be destructured off before the rest is spread onto the anchor - it was
  // rendering `node="[object Object]"` into the markup of every blog link.
  //
  // href / title / target / rel are decided by lib/blog/link-policy.ts: internal
  // links stay plain, third-party links open in a new tab with nofollow, and a
  // link titled "follow" is the editorial opt-in for a dofollow outbound link.
  a({ href, title, children, node: _node, ...props }) {
    return (
      <a {...props} {...blogLinkAttrs({ href, title })}>
        {children}
      </a>
    )
  },
}

export function MarkdownContent({ content }: { content: string }) {
  return (
    <MarkdownAsync remarkPlugins={[remarkGfm]} components={components}>
      {content}
    </MarkdownAsync>
  )
}

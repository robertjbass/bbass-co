import { useEffect, useState } from 'react'
import {
  MarkdownCodeBlock,
  readCodeFence,
} from '@/components/blog/markdown-code-block'
import type { Components } from 'react-markdown'
import {
  markdownInlineCode,
  markdownTableComponents,
} from '@/components/blog/markdown-table'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { blogLinkAttrs } from '@/lib/blog/link-policy'

const PreviewFence: NonNullable<Components['pre']> = function PreviewFence({
  children,
}) {
  const { code, language } = readCodeFence(children)
  const [highlighted, setHighlighted] = useState<{
    code: string
    language: string
    html?: string
  }>()
  useEffect(() => {
    let active = true
    async function fetchAndSetHighlight() {
      const { highlightMarkdownCode } =
        await import('@/components/blog/highlight-markdown-code')
      const html = await highlightMarkdownCode({ code, language })
      if (active) setHighlighted({ code, language, html })
    }
    void fetchAndSetHighlight().catch(() => {})
    return () => {
      active = false
    }
  }, [code, language])
  const html =
    highlighted?.code === code && highlighted.language === language
      ? highlighted.html
      : undefined
  return <MarkdownCodeBlock code={code} language={language} html={html} />
}

export function MarkdownPreview({
  source,
  planning = false,
}: {
  source: string
  planning?: boolean
}) {
  return (
    <Markdown
      remarkPlugins={[remarkGfm]}
      components={{
        ...markdownTableComponents,
        // Keep private draft image URLs out of third-party request logs.
        ...(planning && {
          img: ({ alt }: { alt?: string }) => <span>[{alt || 'Image'}]</span>,
        }),
        code: markdownInlineCode,
        pre: PreviewFence,
        a: ({ href, title, children }) => (
          <a {...blogLinkAttrs({ href, title })}>{children}</a>
        ),
      }}
    >
      {source}
    </Markdown>
  )
}

import { isValidElement } from 'react'
import { CodeCopyButton } from '@/components/blog/code-copy-button'

export function extractTextContent(node: unknown): string {
  if (typeof node === 'string') return node
  if (Array.isArray(node)) return node.map(extractTextContent).join('')
  if (
    node &&
    typeof node === 'object' &&
    'props' in node &&
    typeof (node as { props: { children?: unknown } }).props === 'object'
  ) {
    return extractTextContent(
      (node as { props: { children?: unknown } }).props.children,
    )
  }
  return ''
}

// The language a fenced block declared, or 'text' when it declared none.
// react-markdown puts the fence's info string on the inner <code> element as
// `language-<lang>`; a bare ``` fence has no class at all.
function fenceLanguage(children: unknown): string {
  const child = Array.isArray(children) ? children[0] : children
  if (!isValidElement<{ className?: string }>(child)) return 'text'
  return child.props.className?.match(/language-([^\s]+)/)?.[1] ?? 'text'
}

export function readCodeFence(children: unknown) {
  return {
    code: extractTextContent(children).replace(/\n$/, ''),
    language: fenceLanguage(children),
  }
}

export function MarkdownCodeBlock({
  code,
  language,
  html,
}: ReturnType<typeof readCodeFence> & { html?: string }) {
  return (
    <div className="site-terminal not-prose my-8 overflow-hidden rounded-lg border border-border text-sm dark:border-white/10 dark:bg-neutral-900/95 [&_pre]:rounded-t-none [&_pre]:p-4">
      <div className="flex items-center justify-between border-b border-border bg-muted/60 px-4 py-2 text-xs text-muted-foreground dark:border-white/10 dark:bg-white/5">
        <span>{language}</span>
        <CodeCopyButton code={code} />
      </div>
      {html === undefined ? (
        <div className="overflow-x-auto">
          <pre>
            <code>{code}</code>
          </pre>
        </div>
      ) : (
        <div
          className="overflow-x-auto"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      )}
    </div>
  )
}

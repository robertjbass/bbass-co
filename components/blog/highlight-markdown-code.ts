import { codeToHtml } from 'shiki'

const THEMES = {
  light: 'github-light',
  dark: 'night-owl',
} as const

export async function highlightMarkdownCode({
  code,
  language,
}: {
  code: string
  language: string
}) {
  try {
    return await codeToHtml(code, {
      lang: language,
      themes: THEMES,
      defaultColor: false,
    })
  } catch {
    return undefined
  }
}

'use client'

import { useFormFields } from '@payloadcms/ui'

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

export default function ExcerptCharacterCount({ path }: { path: string }) {
  const excerpt = useFormFields(([fields]) => fields[path]?.value)
  const count =
    typeof excerpt === 'string'
      ? Array.from(segmenter.segment(excerpt)).length
      : 0

  return (
    <div
      className="field-description"
      style={{ textAlign: 'end', fontVariantNumeric: 'tabular-nums' }}
    >
      {count} {count === 1 ? 'character' : 'characters'}
    </div>
  )
}

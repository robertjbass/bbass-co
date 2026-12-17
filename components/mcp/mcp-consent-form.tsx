'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import {
  approveMcpAuthorization,
  denyMcpAuthorization,
  type ConsentResult,
} from '@/lib/mcp/oauth/consent-actions'
import type { AuthorizeParams } from '@/lib/mcp/oauth/authorize'

export function McpConsentForm({ params }: { params: AuthorizeParams }) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  function run(action: (params: AuthorizeParams) => Promise<ConsentResult>) {
    setError(null)
    startTransition(async () => {
      try {
        const result = await action(params)
        if (!result.ok) {
          setError(result.message)
          return
        }
        setDone(true)
        // A navigation, not a form post, so CSP form-action does not apply.
        window.location.assign(result.redirectTo)
      } catch {
        setError('Something went wrong. Try again.')
      }
    })
  }

  if (done) {
    return (
      <p className="text-muted-foreground text-sm">
        Returning you to the app. You can close this tab once it has connected.
      </p>
    )
  }

  return (
    <div className="space-y-3">
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      <div className="flex gap-3">
        <Button
          className="flex-1"
          disabled={pending}
          onClick={() => run(approveMcpAuthorization)}
        >
          Allow access
        </Button>
        <Button
          variant="outline"
          className="flex-1"
          disabled={pending}
          onClick={() => run(denyMcpAuthorization)}
        >
          Deny
        </Button>
      </div>
    </div>
  )
}

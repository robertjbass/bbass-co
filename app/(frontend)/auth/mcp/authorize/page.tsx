import { redirect } from 'next/navigation'
import { signInWithProvider } from '@/app/(payload)/admin/login/actions'
import { Button } from '@/components/ui/button'
import { getAuthenticatedUser } from '@/lib/auth/get-authenticated-user'
import { McpConsentForm } from '@/components/mcp/mcp-consent-form'
import {
  pickAuthorizeParams,
  validateAuthorizeRequest,
} from '@/lib/mcp/oauth/authorize'
import { MCP_OAUTH_AUTHORIZE_PATH } from '@/lib/mcp/oauth/endpoints'
import { mcpOAuthAccountAllowed } from '@/lib/mcp/oauth/grants'

export const metadata = {
  title: 'Connect a blog client',
  robots: { index: false, follow: false },
  referrer: 'no-referrer' as const,
}
export default async function Authorize({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const params = pickAuthorizeParams(await searchParams)
  const request = validateAuthorizeRequest(params)
  if (!request.ok) {
    if (request.kind === 'redirect') redirect(request.redirectTo)
    return <p className="mx-auto max-w-lg px-6 py-24">{request.message}</p>
  }
  const user = await getAuthenticatedUser()
  const callback =
    MCP_OAUTH_AUTHORIZE_PATH + '?' + new URLSearchParams(params).toString()
  const allowed = user && (await mcpOAuthAccountAllowed(user))
  return (
    <main className="mx-auto max-w-lg px-6 py-24">
      <div className="space-y-5 rounded-xl border p-6 shadow-sm">
        <p className="text-sm font-medium">bbass.co</p>
        <h1 className="text-2xl font-semibold tracking-tight">
          Connect a blog client
        </h1>
        <p className="wrap-break-word">
          <strong>
            <bdi>{request.client.name}</bdi>
          </strong>{' '}
          wants to read and edit posts, drafts and private brainstorming notes,
          and to create, publish or withdraw posts.
        </p>
        <p className="break-all text-sm">
          Only approve if you trust the app. Access will be sent to{' '}
          <strong>
            <bdi>{request.redirectTarget}</bdi>
          </strong>
          .
        </p>
        {user ? (
          <>
            <p className="break-all text-sm">Signed in as {user.email}</p>
            {allowed?.ok ? (
              <McpConsentForm params={params} />
            ) : (
              <p role="alert">{allowed?.message}</p>
            )}
          </>
        ) : process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET ? (
          <form action={signInWithProvider.bind(null, 'github', callback)}>
            <Button type="submit">Continue with GitHub</Button>
          </form>
        ) : (
          <p>GitHub sign-in is unavailable on this deployment.</p>
        )}
      </div>
    </main>
  )
}

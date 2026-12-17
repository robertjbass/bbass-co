'use server'

import { getAuthenticatedUser } from '@/lib/auth/get-authenticated-user'
import {
  redirectWithParams,
  validateAuthorizeRequest,
  type AuthorizeParams,
} from '@/lib/mcp/oauth/authorize'
import {
  createMcpAuthorizationCode,
  mcpOAuthAccountAllowed,
} from '@/lib/mcp/oauth/grants'
import { mcpOAuthIssuer } from '@/lib/mcp/oauth/endpoints'

// The two buttons on /auth/mcp/authorize. Browser-callable like every server
// action, so both re-validate the whole request and read the user from the
// session; nothing the page rendered is trusted. They RETURN the redirect URL
// instead of redirecting, and the page navigates there itself: a server-side
// redirect after a form post to another origin would be blocked by the CSP's
// form-action 'self'.

export type ConsentResult =
  | { ok: true; redirectTo: string }
  | { ok: false; message: string }

export async function approveMcpAuthorization(
  params: AuthorizeParams,
): Promise<ConsentResult> {
  const user = await getAuthenticatedUser()
  if (!user) return { ok: false, message: 'Your session ended. Sign in again.' }
  const request = validateAuthorizeRequest(params)
  if (!request.ok) {
    return request.kind === 'redirect'
      ? { ok: true, redirectTo: request.redirectTo }
      : { ok: false, message: request.message }
  }
  const allowed = await mcpOAuthAccountAllowed(user)
  if (!allowed.ok) return { ok: false, message: allowed.message }
  const code = await createMcpAuthorizationCode({
    user,
    clientId: request.clientId,
    clientName: request.client.name,
    redirectUri: request.redirectUri,
    codeChallenge: request.codeChallenge,
  })
  return {
    ok: true,
    redirectTo: redirectWithParams(request.redirectUri, {
      code,
      state: request.state,
      iss: mcpOAuthIssuer(),
    }),
  }
}

export async function denyMcpAuthorization(
  params: AuthorizeParams,
): Promise<ConsentResult> {
  const request = validateAuthorizeRequest(params)
  if (!request.ok) {
    return request.kind === 'redirect'
      ? { ok: true, redirectTo: request.redirectTo }
      : { ok: false, message: request.message }
  }
  return {
    ok: true,
    redirectTo: redirectWithParams(request.redirectUri, {
      error: 'access_denied',
      error_description: 'The bbass.co user declined the connection.',
      state: request.state,
      iss: mcpOAuthIssuer(),
    }),
  }
}

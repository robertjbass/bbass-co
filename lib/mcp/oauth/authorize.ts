import { mcpEndpointUrl } from '@/lib/mcp/endpoint'
import {
  decodeMcpOAuthClientId,
  describeRedirectTarget,
  matchesRegisteredRedirectUri,
  type McpOAuthClient,
} from '@/lib/mcp/oauth/clients'
import { isValidPkceChallenge } from '@/lib/mcp/oauth/pkce'
import { mcpOAuthIssuer } from '@/lib/mcp/oauth/endpoints'

// Validation of an MCP authorization request (the /auth/mcp/authorize page
// and its approve/deny server actions share it, and the actions re-run it:
// nothing the browser sends back is trusted).
//
// Two kinds of failure, per RFC 6749 section 4.1.2.1:
//   - 'show': the client or redirect URI is not trustworthy, so the error is
//     shown on our page and NEVER sent to the redirect URI;
//   - 'redirect': the client and redirect URI are fine, so the error goes back
//     to the client on its redirect URI with the state.

export type AuthorizeParams = {
  response_type?: string
  client_id?: string
  redirect_uri?: string
  code_challenge?: string
  code_challenge_method?: string
  state?: string
  scope?: string
  resource?: string
}

export const AUTHORIZE_PARAM_NAMES = [
  'response_type',
  'client_id',
  'redirect_uri',
  'code_challenge',
  'code_challenge_method',
  'state',
  'scope',
  'resource',
] as const

export type AuthorizeValidation =
  | {
      ok: true
      client: McpOAuthClient
      clientId: string
      redirectUri: string
      redirectTarget: string
      codeChallenge: string
      state: string | null
    }
  | { ok: false; kind: 'show'; message: string }
  | { ok: false; kind: 'redirect'; redirectTo: string }

/** Normalize to a plain string record (search params may repeat a key). */
export function pickAuthorizeParams(
  source: Record<string, string | string[] | undefined>,
): AuthorizeParams {
  const params: AuthorizeParams = {}
  for (const name of AUTHORIZE_PARAM_NAMES) {
    const value = source[name]
    // A repeated parameter is ambiguous; treat it as absent (RFC 6749 3.1).
    if (typeof value === 'string') params[name] = value
  }
  return params
}

/** The client's redirect URI with OAuth response parameters appended. */
export function redirectWithParams(
  redirectUri: string,
  values: Record<string, string | null | undefined>,
): string {
  const url = new URL(redirectUri)
  for (const [key, value] of Object.entries(values)) {
    if (value) url.searchParams.set(key, value)
  }
  return url.toString()
}

export function validateAuthorizeRequest(
  params: AuthorizeParams,
): AuthorizeValidation {
  const clientId = params.client_id ?? ''
  const client = clientId ? decodeMcpOAuthClientId(clientId) : null
  if (!client) {
    return {
      ok: false,
      kind: 'show',
      message:
        'This app did not identify itself with a valid bbass.co client registration. Start the connection again from the app.',
    }
  }
  const redirectUri = params.redirect_uri ?? ''
  if (!redirectUri || !matchesRegisteredRedirectUri(client, redirectUri)) {
    return {
      ok: false,
      kind: 'show',
      message:
        'The address this app asked to return to does not match what it registered, so bbass.co will not send it anything. Start the connection again from the app.',
    }
  }
  const state = params.state ?? null
  const fail = (error: string, description: string): AuthorizeValidation => ({
    ok: false,
    kind: 'redirect',
    redirectTo: redirectWithParams(redirectUri, {
      error,
      error_description: description,
      state,
      iss: mcpOAuthIssuer(),
    }),
  })
  if (params.response_type !== 'code') {
    return fail(
      'unsupported_response_type',
      'Only response_type=code is supported.',
    )
  }
  if (
    params.code_challenge_method !== 'S256' ||
    !params.code_challenge ||
    !isValidPkceChallenge(params.code_challenge)
  ) {
    return fail(
      'invalid_request',
      'PKCE is required: send code_challenge with code_challenge_method=S256.',
    )
  }
  if (
    params.resource &&
    params.resource.replace(/\/+$/, '') !== mcpEndpointUrl()
  ) {
    return fail('invalid_target', `The only resource is ${mcpEndpointUrl()}.`)
  }
  // The consent screen and token response always grant only the mcp scope.
  // The administrator check determines access regardless of requested scopes.
  return {
    ok: true,
    client,
    clientId,
    redirectUri,
    redirectTarget: describeRedirectTarget(redirectUri),
    codeChallenge: params.code_challenge,
    state,
  }
}

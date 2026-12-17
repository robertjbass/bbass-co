import { SITE_URL } from '@/lib/mcp/endpoint'
import { createHmac, timingSafeEqual } from 'node:crypto'

// OAuth clients for the MCP server (RFC 7591 dynamic client registration).
//
// Registration is STATELESS: the client_id is the client's own registration
// (name + redirect URIs), signed with a key derived from PAYLOAD_SECRET. So an
// anonymous registration endpoint, which the MCP spec expects, cannot be used
// to fill the database, and there is no client table to clean up. The
// signature is what makes the redirect URIs in a client_id trustworthy: the
// authorization endpoint only ever redirects to a URI the client registered.
//
// Every client is public (token_endpoint_auth_method "none"); PKCE (S256) is
// mandatory at the authorization endpoint instead of a client secret.

export const MCP_OAUTH_CLIENT_ID_PREFIX = 'mcpc_'
export const MCP_OAUTH_CLIENT_NAME_MAX_LENGTH = 100
export const MCP_OAUTH_MAX_REDIRECT_URIS = 10
const MAX_REDIRECT_URI_LENGTH = 2000

export type McpOAuthClient = {
  name: string
  redirectUris: string[]
  issuedAt: number
}

function signingKey(): Buffer {
  const secret = process.env.PAYLOAD_SECRET
  if (!secret) {
    throw new Error(
      'PAYLOAD_SECRET is not set, so MCP OAuth clients cannot be signed. Set it in the environment.',
    )
  }
  // Domain-separated from every other use of PAYLOAD_SECRET.
  return createHmac('sha256', secret)
    .update(SITE_URL + ':mcp-oauth-client:v1')
    .digest()
}

function sign(body: string): string {
  return createHmac('sha256', signingKey()).update(body).digest('base64url')
}

export function encodeMcpOAuthClientId(client: McpOAuthClient): string {
  const body = Buffer.from(
    JSON.stringify({
      n: client.name,
      r: client.redirectUris,
      i: client.issuedAt,
    }),
  ).toString('base64url')
  return `${MCP_OAUTH_CLIENT_ID_PREFIX}${body}.${sign(body)}`
}

/** The verified client, or null for anything forged, altered or malformed. */
export function decodeMcpOAuthClientId(
  clientId: string,
): McpOAuthClient | null {
  if (!clientId.startsWith(MCP_OAUTH_CLIENT_ID_PREFIX)) return null
  const [body, signature, extra] = clientId
    .slice(MCP_OAUTH_CLIENT_ID_PREFIX.length)
    .split('.')
  if (!body || !signature || extra !== undefined) return null
  const expected = Buffer.from(sign(body))
  const given = Buffer.from(signature)
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
    return null
  }
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'))
    if (
      typeof parsed?.n !== 'string' ||
      !Array.isArray(parsed?.r) ||
      !parsed.r.every((uri: unknown) => typeof uri === 'string') ||
      typeof parsed?.i !== 'number'
    ) {
      return null
    }
    return { name: parsed.n, redirectUris: parsed.r, issuedAt: parsed.i }
  } catch {
    return null
  }
}

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])
// Schemes that can never be a redirect target: they would run or read content
// in the browser instead of handing the code to an application.
const FORBIDDEN_SCHEMES = new Set([
  'javascript:',
  'data:',
  'file:',
  'vbscript:',
  'about:',
  'blob:',
  'ftp:',
  'ws:',
  'wss:',
])

export type RedirectUriKind = 'https' | 'loopback' | 'app'

/**
 * Whether a redirect URI may be registered, and what kind it is:
 *   https    - a web callback (Slack, a hosted agent);
 *   loopback - http on localhost / 127.0.0.1 / [::1] (a terminal or desktop
 *              client, RFC 8252 section 7.3);
 *   app      - a private-use URI scheme (a desktop or mobile app, RFC 8252
 *              section 7.1), e.g. cursor://...
 * Plain http on any other host is refused: the code would travel in clear.
 */
export function classifyRedirectUri(uri: string): RedirectUriKind | null {
  if (uri.length === 0 || uri.length > MAX_REDIRECT_URI_LENGTH) return null
  let url: URL
  try {
    url = new URL(uri)
  } catch {
    return null
  }
  if (url.hash) return null
  if (url.username || url.password) return null
  if (FORBIDDEN_SCHEMES.has(url.protocol)) return null
  if (url.protocol === 'https:') return url.hostname ? 'https' : null
  if (url.protocol === 'http:') {
    return LOOPBACK_HOSTS.has(url.hostname) ? 'loopback' : null
  }
  // A private-use scheme: letters, digits, + - . after a leading letter.
  return /^[a-z][a-z0-9+.-]*:$/i.test(url.protocol) ? 'app' : null
}

/**
 * Whether `requested` matches one of the client's registered redirect URIs:
 * an exact string match, except that a loopback URI may use any port (the
 * client picks a free one per run, RFC 8252 section 7.3).
 */
export function matchesRegisteredRedirectUri(
  client: McpOAuthClient,
  requested: string,
): boolean {
  if (client.redirectUris.includes(requested)) return true
  if (classifyRedirectUri(requested) !== 'loopback') return false
  let want: URL
  try {
    want = new URL(requested)
  } catch {
    return false
  }
  return client.redirectUris.some((registered) => {
    if (classifyRedirectUri(registered) !== 'loopback') return false
    const have = new URL(registered)
    return (
      have.protocol === want.protocol &&
      have.hostname === want.hostname &&
      have.pathname === want.pathname &&
      have.search === want.search
    )
  })
}

/** Where the code will go, in words a person can check on the consent page. */
export function describeRedirectTarget(uri: string): string {
  const kind = classifyRedirectUri(uri)
  if (kind === 'loopback') return 'an app on this computer (localhost)'
  const url = new URL(uri)
  if (kind === 'https') return url.host
  return `the app that opens ${url.protocol}// links`
}

export type RegistrationRequest = {
  redirect_uris?: unknown
  client_name?: unknown
  grant_types?: unknown
  response_types?: unknown
  token_endpoint_auth_method?: unknown
}

export type RegistrationResult =
  | { ok: true; client: McpOAuthClient; clientId: string }
  | {
      ok: false
      error: 'invalid_redirect_uri' | 'invalid_client_metadata'
      description: string
    }

/** Validate an RFC 7591 registration request and issue a signed client_id. */
export function registerMcpOAuthClient(
  request: RegistrationRequest,
  now: number = Date.now(),
): RegistrationResult {
  const uris = request.redirect_uris
  if (!Array.isArray(uris) || uris.length === 0) {
    return {
      ok: false,
      error: 'invalid_redirect_uri',
      description: 'redirect_uris must be a non-empty array.',
    }
  }
  if (uris.length > MCP_OAUTH_MAX_REDIRECT_URIS) {
    return {
      ok: false,
      error: 'invalid_redirect_uri',
      description: `At most ${MCP_OAUTH_MAX_REDIRECT_URIS} redirect_uris are allowed.`,
    }
  }
  for (const uri of uris) {
    if (typeof uri !== 'string' || !classifyRedirectUri(uri)) {
      return {
        ok: false,
        error: 'invalid_redirect_uri',
        description: `Redirect URI not allowed: ${String(uri).slice(0, 200)}. Use https, http on localhost / 127.0.0.1 / [::1], or an app's private URI scheme.`,
      }
    }
  }
  // Grant and response types are not refused (RFC 7591 section 3.2.1 lets a
  // server replace what it will not support, and the response states what
  // the client actually got). Some clients list extra grants they never use,
  // and refusing them blocked the whole connection.
  const rawName =
    typeof request.client_name === 'string' ? request.client_name.trim() : ''
  const name = (rawName || 'Unnamed MCP client').slice(
    0,
    MCP_OAUTH_CLIENT_NAME_MAX_LENGTH,
  )
  const client: McpOAuthClient = {
    name,
    redirectUris: uris as string[],
    issuedAt: Math.floor(now / 1000),
  }
  return { ok: true, client, clientId: encodeMcpOAuthClientId(client) }
}

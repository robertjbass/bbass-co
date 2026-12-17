import { UserRole } from '@/collections/User/constants'
import { createHash } from 'node:crypto'
import {
  bindMcpGrantSecret,
  parseMcpGrantSecret,
} from '@/lib/mcp/oauth/grant-secret'
import { sql } from '@payloadcms/db-postgres/drizzle'
import { verifyPkceS256 } from '@/lib/mcp/oauth/pkce'
import { getPayloadClient } from '@/lib/payload'
import {
  MCP_OAUTH_ACCESS_TOKEN_TTL_SECONDS,
  MCP_OAUTH_CODE_TTL_SECONDS,
  MCP_OAUTH_REFRESH_TOKEN_TTL_DAYS,
  MCP_OAUTH_SCOPE,
  MCP_TOKEN_LABEL_MAX_LENGTH,
} from '@/collections/McpToken/constants'
import {
  generateMcpTokenSecret,
  looksLikeMcpToken,
  hashMcpTokenSecret,
} from '@/lib/mcp/token-secret'
import {
  decodeMcpOAuthClientId,
  matchesRegisteredRedirectUri,
} from '@/lib/mcp/oauth/clients'
import type { User } from '@/payload-types'

// The authorization-code grant (with PKCE) and the refresh-token grant for the
// MCP server, on top of the existing `mcp_token` rows.
//
// One OAuth connection is ONE row: consent creates it as a pending
// authorization (oauthCodeHash set, tokenHash a placeholder nothing matches),
// the code exchange turns it into a live connection with a short-lived access
// token and a refresh token, and each refresh rotates both secrets on the same
// row. Revoking the row in Payload ends the connection.
//
// Codes and refresh tokens are BOUND secrets: `<prefix><rowId>_<random>_<mac>`,
// the MAC keyed off PAYLOAD_SECRET. The row id lets a replayed code or a reused
// refresh token be traced to its connection, which is then revoked (RFC 9700
// section 4.14.2: a reused refresh token means one of the two holders is an
// attacker, and the server cannot tell which). The MAC means only a secret we
// issued can trigger that, so nobody can revoke someone else's connection by
// guessing row ids. Consuming a code or refresh token and installing the next
// secrets is ONE conditional UPDATE, so two racing requests cannot both win.

const DAY_MS = 24 * 60 * 60 * 1000
const CODE_PREFIX = 'mcpcd_'
const REFRESH_TOKEN_PREFIX = 'mcpr_'

function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}

async function revokeConnection(rowId: number, reason: string): Promise<void> {
  const payload = await getPayloadClient()
  await payload.db.drizzle.execute(sql`
    UPDATE mcp_token
       SET revoked_at = now(), updated_at = now()
     WHERE id = ${rowId} AND revoked_at IS NULL`)
  payload.logger.warn({ tokenId: rowId, reason }, 'MCP connection revoked')
}

export async function mcpOAuthAccountAllowed(user: User) {
  const allowed = user.role === UserRole.Admin && !user.deletedAt
  return allowed
    ? { ok: true as const }
    : {
        ok: false as const,
        message: 'Only a site administrator can connect a blog client.',
      }
}

export async function resolveMcpUser(token: string) {
  if (!looksLikeMcpToken(token)) return null
  const payload = await getPayloadClient()
  const {
    docs: [row],
  } = await payload.find({
    collection: 'mcp_token',
    depth: 0,
    overrideAccess: true,
    limit: 1,
    where: {
      tokenHash: { equals: hashMcpTokenSecret(token) },
      revokedAt: { exists: false },
      expiresAt: { greater_than: new Date().toISOString() },
    },
  })
  if (!row) return null
  const user = await ownerOf(row.owner)
  return user && (await mcpOAuthAccountAllowed(user)).ok ? user : null
}

/**
 * Consent was given: create the pending authorization and return the code.
 * The caller has already validated the client, redirect URI and challenge.
 */
export async function createMcpAuthorizationCode(options: {
  user: User
  clientId: string
  clientName: string
  redirectUri: string
  codeChallenge: string
  now?: number
}): Promise<string> {
  const now = options.now ?? Date.now()
  const payload = await getPayloadClient()
  const expiresAt = new Date(
    now + MCP_OAUTH_CODE_TTL_SECONDS * 1000,
  ).toISOString()
  // Placeholders: hashes of secrets generated and thrown away, so the pending
  // row can never authenticate an MCP request or redeem a code until the
  // bound code (which needs the row id) is installed below.
  const row = await payload.create({
    collection: 'mcp_token',
    overrideAccess: true,
    data: {
      owner: options.user.id,
      label: `${options.clientName} (OAuth)`.slice(
        0,
        MCP_TOKEN_LABEL_MAX_LENGTH,
      ),
      tokenHash: hashMcpTokenSecret(generateMcpTokenSecret()),
      oauthClientId: sha256Hex(options.clientId),
      oauthRedirectUri: options.redirectUri,
      oauthCodeHash: sha256Hex(generateMcpTokenSecret()),
      oauthCodeChallenge: options.codeChallenge,
      oauthCodeExpiresAt: expiresAt,
      expiresAt,
    },
  })
  const code = bindMcpGrantSecret(CODE_PREFIX, row.id)
  await payload.update({
    collection: 'mcp_token',
    id: row.id,
    overrideAccess: true,
    data: { oauthCodeHash: sha256Hex(code) },
  })
  return code
}

export type McpTokenResponse = {
  access_token: string
  token_type: 'Bearer'
  expires_in: number
  refresh_token: string
  scope: string
}

export type GrantError = {
  error:
    | 'invalid_request'
    | 'invalid_client'
    | 'invalid_grant'
    | 'unsupported_grant_type'
  error_description: string
}

export type GrantResult =
  | { ok: true; body: McpTokenResponse }
  | { ok: false; status: 400 | 401; body: GrantError }

function grantError(
  error: GrantError['error'],
  description: string,
  status: 400 | 401 = 400,
): GrantResult {
  return { ok: false, status, body: { error, error_description: description } }
}

async function ownerOf(ownerRef: unknown): Promise<User | null> {
  const ownerId = typeof ownerRef === 'number' ? ownerRef : null
  if (ownerId === null) return null
  const payload = await getPayloadClient()
  try {
    return await payload.findByID({
      collection: 'user',
      id: ownerId,
      overrideAccess: true,
      depth: 0,
    })
  } catch {
    return null
  }
}

/**
 * Consume the current code or refresh token (`hashColumn` = `expectedHash`)
 * and install a fresh access + refresh pair in ONE conditional UPDATE.
 * Returns the token response, or null when another request got there first.
 */
async function rotateConnection(options: {
  rowId: number
  consume: 'code' | 'refresh'
  expectedHash: string
  now: number
}): Promise<McpTokenResponse | null> {
  const { rowId, now } = options
  const access = generateMcpTokenSecret()
  const refresh = bindMcpGrantSecret(REFRESH_TOKEN_PREFIX, rowId)
  const accessExpires = new Date(
    now + MCP_OAUTH_ACCESS_TOKEN_TTL_SECONDS * 1000,
  ).toISOString()
  const refreshExpires = new Date(
    now + MCP_OAUTH_REFRESH_TOKEN_TTL_DAYS * DAY_MS,
  ).toISOString()
  const guard =
    options.consume === 'code'
      ? sql`oauth_code_hash = ${options.expectedHash} AND oauth_code_expires_at > now()`
      : sql`refresh_token_hash = ${options.expectedHash} AND refresh_expires_at > now()`
  const payload = await getPayloadClient()
  const result = await payload.db.drizzle.execute(sql`
    UPDATE mcp_token
       SET token_hash = ${hashMcpTokenSecret(access)},
           expires_at = ${accessExpires}::timestamptz,
           refresh_token_hash = ${sha256Hex(refresh)},
           refresh_expires_at = ${refreshExpires}::timestamptz,
           oauth_code_hash = NULL,
           oauth_code_challenge = NULL,
           oauth_code_expires_at = NULL,
           updated_at = now()
     WHERE id = ${rowId} AND revoked_at IS NULL AND ${guard}
     RETURNING id`)
  if ((result.rows as unknown[]).length !== 1) return null
  return {
    access_token: access,
    token_type: 'Bearer',
    expires_in: MCP_OAUTH_ACCESS_TOKEN_TTL_SECONDS,
    refresh_token: refresh,
    scope: MCP_OAUTH_SCOPE,
  }
}

async function loadConnection(rowId: number) {
  const payload = await getPayloadClient()
  try {
    const row = await payload.findByID({
      collection: 'mcp_token',
      id: rowId,
      overrideAccess: true,
      depth: 0,
    })
    return row
  } catch {
    return null
  }
}

/** grant_type=authorization_code */
export async function exchangeMcpAuthorizationCode(options: {
  clientId: string
  code: string
  redirectUri: string
  codeVerifier: string
  now?: number
}): Promise<GrantResult> {
  const now = options.now ?? Date.now()
  const client = decodeMcpOAuthClientId(options.clientId)
  if (!client) return grantError('invalid_client', 'Unknown client_id.', 401)
  if (!options.code || !options.codeVerifier || !options.redirectUri) {
    return grantError(
      'invalid_request',
      'code, code_verifier and redirect_uri are required.',
    )
  }
  const invalid = grantError(
    'invalid_grant',
    'The authorization code is invalid, expired or already used. Start the sign-in again.',
  )
  const bound = parseMcpGrantSecret(CODE_PREFIX, options.code)
  if (!bound) return invalid
  const row = await loadConnection(bound.rowId)
  if (!row || row.revokedAt) return invalid
  const codeHash = sha256Hex(options.code)
  if (row.oauthCodeHash !== codeHash) {
    // A code we issued for this connection, presented again after it was
    // redeemed: RFC 6749 section 4.1.2 says revoke what it produced.
    await revokeConnection(row.id, 'authorization_code_replay')
    return invalid
  }
  if (row.oauthClientId !== sha256Hex(options.clientId)) return invalid
  if (!row.oauthCodeExpiresAt || Date.parse(row.oauthCodeExpiresAt) <= now) {
    return invalid
  }
  if (
    row.oauthRedirectUri !== options.redirectUri ||
    !matchesRegisteredRedirectUri(client, options.redirectUri)
  ) {
    return invalid
  }
  if (
    !row.oauthCodeChallenge ||
    !verifyPkceS256(options.codeVerifier, row.oauthCodeChallenge)
  ) {
    return invalid
  }
  const user = await ownerOf(row.owner)
  if (!user) return invalid
  const allowed = await mcpOAuthAccountAllowed(user)
  if (!allowed.ok) return grantError('invalid_grant', allowed.message)
  const body = await rotateConnection({
    rowId: row.id,
    consume: 'code',
    expectedHash: codeHash,
    now,
  })
  if (!body) {
    // Lost a race with another redemption of the same code: a replay.
    await revokeConnection(row.id, 'authorization_code_race')
    return invalid
  }
  return { ok: true, body }
}

/** grant_type=refresh_token. Rotates both secrets on every use. */
export async function refreshMcpAccessToken(options: {
  clientId: string
  refreshToken: string
  now?: number
}): Promise<GrantResult> {
  const now = options.now ?? Date.now()
  const client = decodeMcpOAuthClientId(options.clientId)
  if (!client) return grantError('invalid_client', 'Unknown client_id.', 401)
  if (!options.refreshToken) {
    return grantError('invalid_request', 'refresh_token is required.')
  }
  const invalid = grantError(
    'invalid_grant',
    'The refresh token is invalid, expired or revoked. Connect again.',
  )
  const bound = parseMcpGrantSecret(REFRESH_TOKEN_PREFIX, options.refreshToken)
  if (!bound) return invalid
  const row = await loadConnection(bound.rowId)
  if (!row || row.revokedAt) return invalid
  const hash = sha256Hex(options.refreshToken)
  if (row.refreshTokenHash !== hash) {
    // A refresh token we issued for this connection, already rotated away:
    // reuse. Revoke the whole connection (RFC 9700 section 4.14.2).
    await revokeConnection(row.id, 'refresh_token_reuse')
    return invalid
  }
  if (row.oauthClientId !== sha256Hex(options.clientId)) return invalid
  if (!row.refreshExpiresAt || Date.parse(row.refreshExpiresAt) <= now) {
    return invalid
  }
  const user = await ownerOf(row.owner)
  if (!user) return invalid
  const allowed = await mcpOAuthAccountAllowed(user)
  if (!allowed.ok) return grantError('invalid_grant', allowed.message)
  const body = await rotateConnection({
    rowId: row.id,
    consume: 'refresh',
    expectedHash: hash,
    now,
  })
  if (!body) {
    // Another request redeemed the same refresh token at the same moment.
    await revokeConnection(row.id, 'refresh_token_race')
    return invalid
  }
  return { ok: true, body }
}

/**
 * RFC 7009 revocation of an MCP credential: an access token (`mcp_`, MCP access token) or an OAuth refresh token (`mcpr_`). Presenting the
 * credential is the authority to end it. Returns whether it named a live row.
 */
export async function revokeMcpCredential(token: string): Promise<boolean> {
  const payload = await getPayloadClient()
  if (token.startsWith(REFRESH_TOKEN_PREFIX)) {
    const bound = parseMcpGrantSecret(REFRESH_TOKEN_PREFIX, token)
    if (!bound) return false
    const row = await loadConnection(bound.rowId)
    if (!row || row.revokedAt || row.refreshTokenHash !== sha256Hex(token)) {
      return false
    }
    await revokeConnection(row.id, 'rfc7009_refresh_token')
    return true
  }
  const { docs } = await payload.find({
    collection: 'mcp_token',
    where: { tokenHash: { equals: hashMcpTokenSecret(token) } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const row = docs[0]
  if (!row || row.revokedAt) return false
  await revokeConnection(row.id, 'rfc7009_access_token')
  return true
}

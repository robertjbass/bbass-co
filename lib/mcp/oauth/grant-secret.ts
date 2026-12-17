import { SITE_URL } from '@/lib/mcp/endpoint'
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

// Bound OAuth grant secrets for the MCP server: `<prefix><rowId>_<random>_<mac>`.
// See lib/mcp/oauth/grants.ts for why codes and refresh tokens name their
// connection, and why the MAC is what makes that safe.

function grantKey(): Buffer {
  const secret = process.env.PAYLOAD_SECRET
  if (!secret) {
    throw new Error(
      'PAYLOAD_SECRET is not set, so MCP OAuth grants cannot be signed. Set it in the environment.',
    )
  }
  return createHmac('sha256', secret)
    .update(SITE_URL + ':mcp-oauth-grant:v1')
    .digest()
}

function grantMac(prefix: string, rowId: number, random: string): string {
  return createHmac('sha256', grantKey())
    .update(`${prefix}${rowId}.${random}`)
    .digest('base64url')
    .slice(0, 32)
    .replace(/_/g, '-') // '_' separates the parts
}

/** A secret bound to connection `rowId`: `<prefix><rowId>_<random>_<mac>`. */
export function bindMcpGrantSecret(prefix: string, rowId: number): string {
  const random = randomBytes(32).toString('base64url').replace(/_/g, '-')
  return `${prefix}${rowId}_${random}_${grantMac(prefix, rowId, random)}`
}

/** The connection a bound secret names, or null unless WE issued it. */
export function parseMcpGrantSecret(
  prefix: string,
  value: string,
): { rowId: number } | null {
  if (!value.startsWith(prefix)) return null
  const parts = value.slice(prefix.length).split('_')
  if (parts.length !== 3) return null
  const [idText, random, mac] = parts
  // Canonical ids only: `07` would pass the MAC (Number() normalizes it)
  // while hashing differently from the issued secret.
  if (!/^(0|[1-9]\d{0,14})$/.test(idText) || !random || !mac) return null
  const rowId = Number(idText)
  const expected = Buffer.from(grantMac(prefix, rowId, random))
  const given = Buffer.from(mac)
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
    return null
  }
  return { rowId }
}

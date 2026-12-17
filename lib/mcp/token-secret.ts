import { SITE_URL } from '@/lib/mcp/endpoint'
import { createHash, randomBytes } from 'node:crypto'
import { MCP_TOKEN_PREFIX } from '@/collections/McpToken/constants'

export function generateMcpTokenSecret(): string {
  return `${MCP_TOKEN_PREFIX}${randomBytes(30).toString('base64url')}`
}

export function hashMcpTokenSecret(secret: string): string {
  return createHash('sha256')
    .update(SITE_URL + '\0' + secret)
    .digest('hex')
}

export function looksLikeMcpToken(value: string): boolean {
  return /^mcp_[A-Za-z0-9_-]{40}$/.test(value)
}

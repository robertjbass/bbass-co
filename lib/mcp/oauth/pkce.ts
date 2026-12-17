import { createHash, timingSafeEqual } from 'node:crypto'

// RFC 7636 PKCE, S256 only (the MCP authorization spec requires it).

/** RFC 7636 S256: BASE64URL(SHA256(verifier)) === challenge. */
export function verifyPkceS256(verifier: string, challenge: string): boolean {
  // RFC 7636 section 4.1: 43-128 unreserved characters.
  if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) return false
  const computed = Buffer.from(
    createHash('sha256').update(verifier).digest('base64url'),
  )
  const expected = Buffer.from(challenge)
  return (
    computed.length === expected.length && timingSafeEqual(computed, expected)
  )
}

export function isValidPkceChallenge(challenge: string): boolean {
  // A base64url SHA-256 digest is 43 characters.
  return /^[A-Za-z0-9_-]{43}$/.test(challenge)
}

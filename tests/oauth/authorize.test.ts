import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'

before(() => {
  process.env.PAYLOAD_SECRET ??= 'test-secret-for-mcp-oauth-clients'
})

const { encodeMcpOAuthClientId } = await import('@/lib/mcp/oauth/clients')
const { validateAuthorizeRequest, pickAuthorizeParams } =
  await import('@/lib/mcp/oauth/authorize')
const { verifyPkceS256, isValidPkceChallenge } =
  await import('@/lib/mcp/oauth/pkce')
const { mcpEndpointUrl } = await import('@/lib/mcp/endpoint')

const verifier = 'a'.repeat(43) + '-._~'
const challenge = createHash('sha256').update(verifier).digest('base64url')

function clientId(redirect = 'http://127.0.0.1:4000/callback') {
  return encodeMcpOAuthClientId({
    name: 'Claude Code',
    redirectUris: [redirect],
    issuedAt: 1,
  })
}

function base() {
  return {
    response_type: 'code',
    client_id: clientId(),
    redirect_uri: 'http://127.0.0.1:51234/callback',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state: 'xyz',
  }
}

describe('validateAuthorizeRequest', () => {
  it('accepts a well-formed request', () => {
    const result = validateAuthorizeRequest({
      ...base(),
      scope: 'mcp',
      resource: mcpEndpointUrl(),
    })
    assert.ok(result.ok)
    assert.equal(
      result.ok && result.redirectTarget,
      'an app on this computer (localhost)',
    )
  })

  it('never redirects for an unknown client or an unregistered redirect URI', () => {
    const forged = validateAuthorizeRequest({
      ...base(),
      client_id: 'mcpc_x.y',
    })
    assert.equal(!forged.ok && forged.kind, 'show')
    const elsewhere = validateAuthorizeRequest({
      ...base(),
      redirect_uri: 'https://evil.example/cb',
    })
    assert.equal(!elsewhere.ok && elsewhere.kind, 'show')
  })

  it('sends protocol errors back to the client with the state', () => {
    const noPkce = validateAuthorizeRequest({
      ...base(),
      code_challenge: undefined,
    })
    assert.ok(!noPkce.ok && noPkce.kind === 'redirect')
    const url = new URL((noPkce as { redirectTo: string }).redirectTo)
    assert.equal(url.origin + url.pathname, 'http://127.0.0.1:51234/callback')
    assert.equal(url.searchParams.get('error'), 'invalid_request')
    assert.equal(url.searchParams.get('state'), 'xyz')
    for (const bad of [
      { response_type: 'token' },
      { code_challenge_method: 'plain' },
      { resource: 'https://elsewhere.example/api/mcp' },
    ]) {
      const result = validateAuthorizeRequest({ ...base(), ...bad })
      assert.equal(!result.ok && result.kind, 'redirect', JSON.stringify(bad))
    }
  })

  it('accepts any requested scope and grants mcp (RFC 6749 3.3)', () => {
    // Example client requests every scope the discovery document lists.
    for (const scope of [
      'mcp',
      'draft.read draft.write plan.validate account mcp',
      'admin',
      '',
    ]) {
      assert.ok(validateAuthorizeRequest({ ...base(), scope }).ok, scope)
    }
  })

  it('treats a repeated parameter as absent', () => {
    assert.equal(pickAuthorizeParams({ state: ['a', 'b'] }).state, undefined)
  })
})

describe('PKCE S256', () => {
  it('verifies the matching verifier only', () => {
    assert.ok(isValidPkceChallenge(challenge))
    assert.ok(verifyPkceS256(verifier, challenge))
    assert.ok(!verifyPkceS256('b'.repeat(43), challenge))
    assert.ok(!verifyPkceS256('short', challenge))
  })
})

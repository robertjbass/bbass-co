import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'

before(() => {
  process.env.PAYLOAD_SECRET ??= 'test-secret-for-mcp-oauth-clients'
})

const clients = await import('@/lib/mcp/oauth/clients')
const {
  classifyRedirectUri,
  decodeMcpOAuthClientId,
  encodeMcpOAuthClientId,
  matchesRegisteredRedirectUri,
  registerMcpOAuthClient,
} = clients

describe('classifyRedirectUri', () => {
  it('accepts https, loopback http and private-use app schemes', () => {
    assert.equal(
      classifyRedirectUri('https://hooks.slack.com/oauth/cb'),
      'https',
    )
    assert.equal(
      classifyRedirectUri('http://localhost:33418/callback'),
      'loopback',
    )
    assert.equal(classifyRedirectUri('http://127.0.0.1:5000/cb'), 'loopback')
    assert.equal(classifyRedirectUri('http://[::1]:8080/cb'), 'loopback')
    assert.equal(
      classifyRedirectUri('cursor://anysphere.cursor-mcp/oauth/callback'),
      'app',
    )
  })

  it('refuses plain http elsewhere, script schemes, fragments and credentials', () => {
    assert.equal(classifyRedirectUri('http://evil.example/cb'), null)
    assert.equal(classifyRedirectUri('javascript:alert(1)'), null)
    assert.equal(classifyRedirectUri('data:text/html,hi'), null)
    assert.equal(classifyRedirectUri('file:///etc/passwd'), null)
    assert.equal(classifyRedirectUri('https://a.example/cb#frag'), null)
    assert.equal(classifyRedirectUri('https://user:pw@a.example/cb'), null)
    assert.equal(classifyRedirectUri('not a url'), null)
  })
})

describe('signed client ids', () => {
  it('round-trips and rejects any alteration', () => {
    const id = encodeMcpOAuthClientId({
      name: 'Claude Code',
      redirectUris: ['http://localhost:1/cb'],
      issuedAt: 1,
    })
    assert.deepEqual(decodeMcpOAuthClientId(id)?.redirectUris, [
      'http://localhost:1/cb',
    ])
    const [body, sig] = id.slice('mcpc_'.length).split('.')
    const forgedBody = Buffer.from(
      JSON.stringify({ n: 'x', r: ['https://evil.example/cb'], i: 1 }),
    ).toString('base64url')
    assert.equal(
      decodeMcpOAuthClientId(`mcpc_${forgedBody}.${sig}`),
      null,
      'forged body',
    )
    assert.equal(
      decodeMcpOAuthClientId(`mcpc_${body}.${sig}x`),
      null,
      'altered signature',
    )
    assert.equal(decodeMcpOAuthClientId('mcpc_garbage'), null)
    assert.equal(decodeMcpOAuthClientId('something-else'), null)
  })
})

describe('registerMcpOAuthClient', () => {
  it('registers a public client with its redirect URIs', () => {
    const result = registerMcpOAuthClient({
      client_name: 'Example client',
      redirect_uris: ['https://viktor.example/oauth/callback'],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    })
    assert.ok(result.ok)
    assert.equal(decodeMcpOAuthClientId(result.clientId)?.name, 'Example client')
  })

  it('refuses missing or bad redirect URIs and unsupported grants', () => {
    assert.equal(registerMcpOAuthClient({}).ok, false)
    assert.equal(
      registerMcpOAuthClient({ redirect_uris: ['http://evil.example/cb'] }).ok,
      false,
    )
    // Unsupported grants are dropped, not refused (RFC 7591 3.2.1).
    assert.equal(
      registerMcpOAuthClient({
        redirect_uris: ['https://a.example/cb'],
        grant_types: ['authorization_code', 'client_credentials'],
      }).ok,
      true,
    )
    assert.equal(
      registerMcpOAuthClient({
        redirect_uris: Array.from(
          { length: 11 },
          (_, i) => `https://a.example/${i}`,
        ),
      }).ok,
      false,
    )
  })
})

describe('matchesRegisteredRedirectUri', () => {
  const client = {
    name: 'x',
    redirectUris: ['http://127.0.0.1:1234/callback', 'https://a.example/cb'],
    issuedAt: 1,
  }
  it('matches https exactly', () => {
    assert.ok(matchesRegisteredRedirectUri(client, 'https://a.example/cb'))
    assert.ok(!matchesRegisteredRedirectUri(client, 'https://a.example/cb2'))
    assert.ok(!matchesRegisteredRedirectUri(client, 'https://b.example/cb'))
  })
  it('lets a loopback URI change only its port (RFC 8252 7.3)', () => {
    assert.ok(
      matchesRegisteredRedirectUri(client, 'http://127.0.0.1:59999/callback'),
    )
    assert.ok(
      !matchesRegisteredRedirectUri(client, 'http://127.0.0.1:59999/other'),
    )
    assert.ok(
      !matchesRegisteredRedirectUri(client, 'http://localhost:1234/callback'),
    )
  })
})

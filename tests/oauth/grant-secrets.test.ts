import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'

before(() => {
  process.env.PAYLOAD_SECRET ??= 'test-secret-for-mcp-oauth-clients'
})

const { bindMcpGrantSecret, parseMcpGrantSecret } =
  await import('@/lib/mcp/oauth/grant-secret')

// Bound secrets let a replayed code or a reused refresh token be traced to its
// connection and revoke it (RFC 9700 4.14.2), while the MAC keeps anyone from
// revoking someone else's connection by guessing a row id.
describe('bound grant secrets', () => {
  it('round-trips the connection id', () => {
    const secret = bindMcpGrantSecret('lbr_', 4242)
    assert.deepEqual(parseMcpGrantSecret('lbr_', secret), { rowId: 4242 })
  })

  it('rejects a forged MAC, a changed row id, or the wrong prefix', () => {
    const secret = bindMcpGrantSecret('lbr_', 7)
    const [id, random, mac] = secret.slice(4).split('_')
    assert.equal(
      parseMcpGrantSecret(
        'lbr_',
        `lbr_${id}_${random}_${'A'.repeat(mac.length)}`,
      ),
      null,
    )
    assert.equal(parseMcpGrantSecret('lbr_', `lbr_8_${random}_${mac}`), null)
    assert.equal(parseMcpGrantSecret('lbc_', secret), null)
    assert.equal(parseMcpGrantSecret('lbr_', 'lbr_1_x'), null)
    assert.equal(parseMcpGrantSecret('lbr_', 'garbage'), null)
    assert.equal(
      parseMcpGrantSecret('lbr_', `lbr_0${id}_${random}_${mac}`),
      null,
      'zero-padded id',
    )
  })

  it('never puts the separator inside the random part', () => {
    for (let i = 0; i < 50; i++) {
      const secret = bindMcpGrantSecret('lbc_', i)
      assert.equal(secret.slice(4).split('_').length, 3)
      assert.deepEqual(parseMcpGrantSecret('lbc_', secret), { rowId: i })
    }
  })
})

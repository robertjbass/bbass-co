/* global process, fetch, console */
import assert from 'node:assert/strict'
// Only run against a disposable local database. This publishes a test article.
assert.equal(process.env.BLOG_MCP_DISPOSABLE, 'yes')
assert.match(process.argv[2] ?? '', /^\d+$/)
const origin = 'http://127.0.0.1:' + process.argv[2]
const endpoint = origin + '/api/mcp'
const token = process.env.TEST_MCP_ACCESS_TOKEN
assert(token && token.length >= 32)
const slug = 'example-' + Date.now()
async function rpc(method, params) {
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + token,
      Accept: 'application/json, text/event-stream',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })
  const text = await res.text()
  assert.equal(res.status, 200, text.slice(0, 200))
  const response = JSON.parse(
    text.startsWith('{')
      ? text
      : text
          .split('\n')
          .find((l) => l.startsWith('data:'))
          .slice(5),
  )
  assert(!response.error, JSON.stringify(response.error))
  return response.result
}
async function call(name, args, fail = false) {
  const reply = await rpc('tools/call', {
    name: 'admin_' + name,
    arguments: args,
  })
  console.log(name)
  assert.equal(Boolean(reply.isError), fail)
  return JSON.parse(reply.content[0].text)
}
assert.equal((await fetch(endpoint, { method: 'POST' })).status, 401)
assert.equal(
  (
    await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token + 'x' },
    })
  ).status,
  401,
)
console.log((await rpc('tools/list', {})).tools.map((t) => t.name))
await call('import_blog_markdown', { dryRun: true })
const marker = 'private-planning-' + slug
const brainstormin = '## Outline\n\n- ' + marker
const { id } = await call('create_blog_draft', {
  brainstormin,
  slug,
  title: 'An example',
  postTags: [{ name: 'Example', slug: 'example' }],
  seo: { metaTitle: 'Custom title' },
})
assert(id)
assert(
  (await call('list_blog_posts', { query: slug })).posts.some(
    (p) => p.id === id,
  ),
)
const publish = (published) => call('set_blog_publication', { id, published })
await call('set_blog_publication', { id, published: true }, true)
const markdownBody =
  '## Introduction\n\n[Test follow](https://example.org "follow") and [Default](https://example.net) [Paid](https://paid.example.org "sponsored") [Locked](https://layerbase.link/test "follow")'
await call('edit_blog_post', {
  id,
  changes: { markdownBody, seo: { metaDescription: 'Description' } },
})
const post = await call('get_blog_post', { id })
assert.equal(post.markdownBody, markdownBody)
assert.equal(post.slug, slug)
assert.equal(post.brainstormin, brainstormin)
assert.equal(post.seo.metaTitle, 'Custom title')
assert.equal(post.postTags[0].slug, 'example')
const check = async (status) => {
  const res = await fetch(origin + '/blog/' + slug)
  console.log('page', res.status)
  assert.equal(res.status, status)
  if (status === 200) {
    const html = await res.text()
    assert(!html.includes(marker))
    const anchor = (url) =>
      html.match(new RegExp('<a [^>]*href="' + url + '"[^>]*>'))?.[0]
    assert(anchor('https://paid.example.org')?.includes('sponsored'))
    assert(anchor('https://layerbase.link/test')?.includes('nofollow'))
    assert(anchor('https://example.org'))
    assert(!anchor('https://example.org').includes('nofollow'))
    assert(anchor('https://example.net')?.includes('nofollow'))
  }
}
await check(404)
await call('edit_blog_post', { id, changes: { markdownBody: '[broken](' } })
await call('set_blog_publication', { id, published: true }, true)
await call('edit_blog_post', { id, changes: { markdownBody } })
await call('set_blog_publication', {
  id,
  published: true,
  publishedAt: '2099-01-01T00:00:00Z',
})
await check(404)
await publish(true)
await check(200)
assert.equal((await call('get_blog_post', { id })).brainstormin, brainstormin)
const expanded = brainstormin + '\n\nA possible opening paragraph.'
await call('edit_blog_post', { id, changes: { brainstormin: expanded } })
const planned = await call('get_blog_post', { id })
assert.equal(planned.brainstormin, expanded)
assert.equal(planned.markdownBody, markdownBody)
assert(
  !JSON.stringify(await call('list_blog_posts', { query: slug })).includes(
    marker,
  ),
)
await check(200)
for (const path of [
  '/api/blog/' + id,
  '/api/blog?where[id][equals]=' +
    id +
    '&select[brainstormin]=true&select[title]=true',
  '/blog',
  '/blog/rss.xml',
  '/sitemap.xml',
]) {
  const res = await fetch(origin + path)
  assert.equal(res.status, 200, path)
  const body = await res.text()
  assert(!body.includes(marker), path)
  if (path.startsWith('/api/')) {
    assert(!body.includes('"brainstormin"'), path)
    assert(body.includes('An example'), path)
  }
}
await call('edit_blog_post', { id, changes: { brainstormin: null } })
assert.equal((await call('get_blog_post', { id })).brainstormin, null)
await call('edit_blog_post', { id, changes: { title: 'Revised' } })
await check(200)
await publish(false)
await check(404)

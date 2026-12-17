import { timingSafeEqual } from 'node:crypto'
import { createMcpHandler } from 'mcp-handler'
import { registerBlogTools } from '@/lib/blog/mcp'
import { getPayloadClient } from '@/lib/payload'
import { UserRole } from '@/collections/User/constants'

export const maxDuration = 90

async function handle(request: Request) {
  const token = process.env.BLOG_MCP_TOKEN
  const id = Number(process.env.BLOG_MCP_ADMIN_ID)
  if (!token || token.length < 32 || !Number.isSafeInteger(id) || id < 1)
    return new Response(null, { status: 503 })
  const supplied = Buffer.from(
    /^Bearer (\S+)$/i.exec(request.headers.get('authorization') ?? '')?.[1] ??
      '',
  )
  const expected = Buffer.from(token)
  if (
    supplied.length !== expected.length ||
    !timingSafeEqual(supplied, expected)
  )
    return new Response(null, {
      status: 401,
      headers: { 'WWW-Authenticate': 'Bearer' },
    })
  const payload = await getPayloadClient()
  const user = await payload.findByID({
    collection: 'user',
    id,
    depth: 0,
    disableErrors: true,
  })
  if (!user || user.role !== UserRole.Admin || user.deletedAt)
    return new Response(null, { status: 403 })
  return createMcpHandler(
    (server) => registerBlogTools(server, payload, user),
    {
      serverInfo: { name: 'bbass-blog', version: '1.0.0' },
      capabilities: { tools: { listChanged: false } },
    },
  )(request)
}

export { handle as POST, handle as GET, handle as DELETE }

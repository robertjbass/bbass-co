import { createMcpHandler } from 'mcp-handler'
import { registerBlogTools } from '@/lib/blog/mcp'
import { getPayloadClient } from '@/lib/payload'
import { resolveMcpUser } from '@/lib/mcp/oauth/grants'
import { mcpProtectedResourceMetadataUrl } from '@/lib/mcp/oauth/endpoints'
export const maxDuration = 90
async function handle(request: Request) {
  const token = /^Bearer (\S+)$/i.exec(
    request.headers.get('authorization') ?? '',
  )?.[1]
  const user = token ? await resolveMcpUser(token) : null
  if (!user) {
    const challenge =
      'Bearer resource_metadata="' +
      mcpProtectedResourceMetadataUrl() +
      '"' +
      (token ? ', error="invalid_token"' : '')
    return Response.json(
      { error: token ? 'invalid_token' : 'missing_token' },
      {
        status: 401,
        headers: { 'WWW-Authenticate': challenge, 'Cache-Control': 'no-store' },
      },
    )
  }
  const payload = await getPayloadClient()
  return createMcpHandler(
    (server) => registerBlogTools(server, payload, user),
    {
      serverInfo: { name: 'bbass-blog', version: '1.0.0' },
      capabilities: { tools: { listChanged: false } },
    },
  )(request)
}

export { handle as POST, handle as GET, handle as DELETE }

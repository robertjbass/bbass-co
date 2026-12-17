import { buildMcpProtectedResourceMetadata } from '@/lib/mcp/oauth/endpoints'
import { MCP_OAUTH_CORS_HEADERS } from '@/lib/mcp/oauth/http'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// RFC 9728 metadata for the /api/mcp resource, served at
// /.well-known/oauth-protected-resource/api/mcp by a rewrite in next.config.mjs
// (an app-router segment cannot be named `.well-known`). The MCP endpoint's
// 401 points clients here through WWW-Authenticate resource_metadata.
export async function GET(): Promise<Response> {
  return Response.json(buildMcpProtectedResourceMetadata(), {
    headers: {
      'Cache-Control': 'public, max-age=3600, s-maxage=3600',
      ...MCP_OAUTH_CORS_HEADERS,
    },
  })
}

export function OPTIONS(): Response {
  return new Response(null, { status: 204, headers: MCP_OAUTH_CORS_HEADERS })
}

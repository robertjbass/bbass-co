import {
  mcpOAuthIssuer,
  mcpAuthorizationServerFields,
} from '@/lib/mcp/oauth/endpoints'
import { MCP_OAUTH_CORS_HEADERS, mcpOAuthPreflight } from '@/lib/mcp/oauth/http'
import { MCP_OAUTH_SCOPE } from '@/collections/McpToken/constants'
export const dynamic = 'force-dynamic'
export function GET() {
  const issuer = mcpOAuthIssuer()
  return Response.json(
    {
      issuer,
      ...mcpAuthorizationServerFields(),
      scopes_supported: [MCP_OAUTH_SCOPE],
      authorization_response_iss_parameter_supported: true,
      revocation_endpoint: issuer + '/api/mcp/oauth/revoke',
      revocation_endpoint_auth_methods_supported: ['none'],
    },
    { headers: MCP_OAUTH_CORS_HEADERS },
  )
}
export const OPTIONS = mcpOAuthPreflight

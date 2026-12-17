import { registerMcpOAuthClient } from '@/lib/mcp/oauth/clients'

import {
  mcpOAuthJson,
  mcpOAuthPreflight,
  readMcpOAuthBody,
} from '@/lib/mcp/oauth/http'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// RFC 7591 dynamic client registration for MCP clients. Open by design (the
// MCP authorization spec expects it), and stateless: the returned client_id IS
// the signed registration, so nothing is stored (lib/mcp/oauth/clients.ts).
export async function POST(request: Request): Promise<Response> {
  const body = await readMcpOAuthBody(request)
  if (!body) {
    return mcpOAuthJson(
      {
        error: 'invalid_client_metadata',
        error_description: 'Send the registration as a JSON object.',
      },
      400,
    )
  }
  const result = registerMcpOAuthClient(body)
  if (!result.ok) {
    return mcpOAuthJson(
      { error: result.error, error_description: result.description },
      400,
    )
  }
  return mcpOAuthJson(
    {
      client_id: result.clientId,
      client_id_issued_at: result.client.issuedAt,
      client_name: result.client.name,
      redirect_uris: result.client.redirectUris,
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    },
    201,
  )
}

export const OPTIONS = mcpOAuthPreflight

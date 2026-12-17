import { mcpEndpointUrl } from '@/lib/mcp/endpoint'

import {
  exchangeMcpAuthorizationCode,
  refreshMcpAccessToken,
  type GrantResult,
} from '@/lib/mcp/oauth/grants'
import {
  mcpOAuthJson,
  mcpOAuthPreflight,
  readMcpOAuthBody,
} from '@/lib/mcp/oauth/http'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

function field(body: Record<string, unknown>, name: string): string {
  const value = body[name]
  return typeof value === 'string' ? value : ''
}

export async function POST(request: Request): Promise<Response> {
  const body = await readMcpOAuthBody(request)
  if (!body) {
    return mcpOAuthJson(
      {
        error: 'invalid_request',
        error_description: 'Unreadable request body.',
      },
      400,
    )
  }
  const resource = field(body, 'resource')
  if (resource && resource.replace(/\/+$/, '') !== mcpEndpointUrl())
    return mcpOAuthJson({ error: 'invalid_target' }, 400)
  let result: GrantResult
  try {
    const grantType = field(body, 'grant_type')
    if (grantType === 'authorization_code') {
      result = await exchangeMcpAuthorizationCode({
        clientId: field(body, 'client_id'),
        code: field(body, 'code'),
        redirectUri: field(body, 'redirect_uri'),
        codeVerifier: field(body, 'code_verifier'),
      })
    } else if (grantType === 'refresh_token') {
      result = await refreshMcpAccessToken({
        clientId: field(body, 'client_id'),
        refreshToken: field(body, 'refresh_token'),
      })
    } else {
      result = {
        ok: false,
        status: 400,
        body: {
          error: 'unsupported_grant_type',
          error_description:
            'Use grant_type authorization_code or refresh_token.',
        },
      }
    }
  } catch {
    return mcpOAuthJson(
      {
        error: 'temporarily_unavailable',
        error_description:
          'bbass.co could not issue a token right now. Try again shortly.',
      },
      503,
    )
  }
  return result.ok
    ? mcpOAuthJson(result.body)
    : mcpOAuthJson(result.body, result.status)
}

export const OPTIONS = mcpOAuthPreflight

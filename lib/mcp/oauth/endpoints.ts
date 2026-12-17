import { SITE_URL } from '@/lib/mcp/endpoint'
import { MCP_ROUTE_PATH, mcpEndpointUrl } from '@/lib/mcp/endpoint'
import { MCP_OAUTH_SCOPE } from '@/collections/McpToken/constants'

const ORIGIN = SITE_URL.replace(/\/+$/, '')

export const MCP_OAUTH_AUTHORIZE_PATH = '/auth/mcp/authorize'
export const MCP_OAUTH_TOKEN_PATH = '/api/mcp/oauth/token'
export const MCP_OAUTH_REGISTER_PATH = '/api/mcp/oauth/register'
/** RFC 9728 path-suffixed PRM for the /api/mcp resource. */
export const MCP_PROTECTED_RESOURCE_METADATA_PATH = `/.well-known/oauth-protected-resource${MCP_ROUTE_PATH}`

export const mcpOAuthIssuer = () => ORIGIN
export const mcpOAuthAuthorizeUrl = () => `${ORIGIN}${MCP_OAUTH_AUTHORIZE_PATH}`
export const mcpOAuthTokenUrl = () => `${ORIGIN}${MCP_OAUTH_TOKEN_PATH}`
export const mcpOAuthRegisterUrl = () => `${ORIGIN}${MCP_OAUTH_REGISTER_PATH}`
export const mcpProtectedResourceMetadataUrl = () =>
  `${ORIGIN}${MCP_PROTECTED_RESOURCE_METADATA_PATH}`

export type McpProtectedResourceMetadata = {
  resource: string
  authorization_servers: readonly string[]
  bearer_methods_supported: readonly string[]
  scopes_supported: readonly string[]
  resource_name: string
}

/** RFC 9728 metadata for the MCP endpoint itself. */
export function buildMcpProtectedResourceMetadata(): McpProtectedResourceMetadata {
  return {
    resource: mcpEndpointUrl(),
    authorization_servers: [mcpOAuthIssuer()],
    bearer_methods_supported: ['header'],
    scopes_supported: [MCP_OAUTH_SCOPE],
    resource_name: 'bbass.co MCP server',
  }
}

/** The OAuth fields the authorization-server metadata adds for MCP clients. */
export function mcpAuthorizationServerFields() {
  return {
    authorization_endpoint: mcpOAuthAuthorizeUrl(),
    token_endpoint: mcpOAuthTokenUrl(),
    registration_endpoint: mcpOAuthRegisterUrl(),
    response_types_supported: ['code'] as const,
    grant_types_supported: ['authorization_code', 'refresh_token'] as const,
    code_challenge_methods_supported: ['S256'] as const,
    token_endpoint_auth_methods_supported: ['none'] as const,
  }
}

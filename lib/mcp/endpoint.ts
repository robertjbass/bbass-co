// Use configured origins only. Never derive the OAuth issuer from a request header.
export const SITE_URL = new URL(
  process.env.AUTH_URL ||
    (process.env.VERCEL_URL
      ? 'https://' + process.env.VERCEL_URL
      : process.env.NODE_ENV === 'production'
        ? 'https://bbass.co'
        : 'http://localhost:3000'),
).origin
export const MCP_ROUTE_PATH = '/api/mcp'
export function mcpEndpointUrl() {
  return SITE_URL + MCP_ROUTE_PATH
}

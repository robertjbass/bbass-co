export const MCP_TOKEN_PREFIX = 'mcp_'
export const MCP_TOKEN_LABEL_MAX_LENGTH = 80
// OAuth (MCP authorization) lifetimes. The access token is short-lived and the
// refresh token rotates on every use, so one OAuth connection stays one
// revocable row in the token list.
export const MCP_OAUTH_ACCESS_TOKEN_TTL_SECONDS = 60 * 60
export const MCP_OAUTH_REFRESH_TOKEN_TTL_DAYS = 90
export const MCP_OAUTH_CODE_TTL_SECONDS = 5 * 60
export const MCP_OAUTH_SCOPE = 'mcp'

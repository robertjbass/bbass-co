// Shared response helpers for the MCP OAuth routes. They are called from
// other origins (a browser-based MCP client, the MCP inspector), and carry no
// cookies or ambient authority, so a permissive CORS policy is safe.

export const MCP_OAUTH_CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers':
    'Content-Type, Authorization, MCP-Protocol-Version',
  'Access-Control-Max-Age': '86400',
}

export function mcpOAuthJson(
  body: unknown,
  status = 200,
  extra: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      Pragma: 'no-cache',
      ...MCP_OAUTH_CORS_HEADERS,
      ...extra,
    },
  })
}

export function mcpOAuthPreflight(): Response {
  return new Response(null, { status: 204, headers: MCP_OAUTH_CORS_HEADERS })
}

/** Body of a token or registration request: form-encoded or JSON. */
export async function readMcpOAuthBody(
  request: Request,
): Promise<Record<string, unknown> | null> {
  const type = request.headers.get('content-type') ?? ''
  try {
    if (type.includes('application/x-www-form-urlencoded')) {
      return Object.fromEntries(new URLSearchParams(await request.text()))
    }
    const parsed = await request.json()
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

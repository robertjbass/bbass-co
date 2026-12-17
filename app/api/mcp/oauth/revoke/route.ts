import { revokeMcpCredential } from '@/lib/mcp/oauth/grants'
import {
  mcpOAuthJson,
  mcpOAuthPreflight,
  readMcpOAuthBody,
} from '@/lib/mcp/oauth/http'
export async function POST(request: Request) {
  const body = await readMcpOAuthBody(request)
  if (typeof body?.token !== 'string' || !body.token)
    return mcpOAuthJson({ error: 'invalid_request' }, 400)
  await revokeMcpCredential(body.token)
  return mcpOAuthJson({})
}
export const OPTIONS = mcpOAuthPreflight

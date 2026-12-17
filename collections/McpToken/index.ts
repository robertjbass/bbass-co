import type { CollectionConfig } from 'payload'
import { admins } from '@/collections/User/hooks'

// Admins can inspect and revoke connections. Only the OAuth grants may mint
// credentials, and no credential material is exposed through the REST API.
const privateField = { access: { read: () => false }, admin: { hidden: true } }
const McpToken: CollectionConfig = {
  slug: 'mcp_token',
  lockDocuments: false,
  labels: { singular: 'MCP connection', plural: 'MCP connections' },
  admin: {
    group: 'Admin',
    useAsTitle: 'label',
    defaultColumns: ['label', 'owner', 'createdAt', 'expiresAt', 'revokedAt'],
    description:
      'Delete a connection to revoke its access and refresh tokens immediately.',
  },
  access: {
    read: admins,
    delete: admins,
    create: () => false,
    update: () => false,
  },
  fields: [
    { name: 'owner', type: 'relationship', relationTo: 'user', index: true },
    { name: 'label', type: 'text', required: true },
    { name: 'expiresAt', type: 'date', required: true },
    { name: 'refreshExpiresAt', type: 'date' },
    { name: 'revokedAt', type: 'date' },
    {
      name: 'tokenHash',
      type: 'text',
      required: true,
      unique: true,
      ...privateField,
    },
    { name: 'oauthClientId', type: 'text', required: true, ...privateField },
    { name: 'oauthRedirectUri', type: 'text', required: true, ...privateField },
    { name: 'oauthCodeHash', type: 'text', ...privateField },
    { name: 'oauthCodeChallenge', type: 'text', ...privateField },
    { name: 'oauthCodeExpiresAt', type: 'date', ...privateField },
    { name: 'refreshTokenHash', type: 'text', ...privateField },
  ],
}
export default McpToken

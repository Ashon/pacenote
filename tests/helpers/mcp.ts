import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js'

/** An AI tool connected to an MCP server in this process, as its client */
export async function connectClient(
  server: { connect(transport: Transport): Promise<void> },
  name = 'claude-code'
): Promise<Client> {
  const client = new Client({ name, version: '1' })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  return client
}

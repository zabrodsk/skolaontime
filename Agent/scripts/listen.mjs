// Minimal push client for an agent host. No writes or external recipients.
import { Client } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'
import { EventsClientExtension } from '@modelcontextprotocol/client/ext/events'
import { fileURLToPath } from 'node:url'

const demo = process.argv.includes('--demo')
const args = [fileURLToPath(new URL('../dist/skolaontime.mjs', import.meta.url)), 'mcp']
if (demo) args.push('--demo')
const events = new EventsClientExtension()
const client = new Client(
  { name: 'skolaontime-listener', version: '1' },
  { extensions: [events], versionNegotiation: { mode: 'auto' } },
)
try {
  await client.connect(new StdioClientTransport({ command: process.execPath, args }))
  const cursor = process.argv.find((arg) => arg.startsWith('--after='))?.slice(8)
  const subscription = await events.subscribe({
    name: 'school.changed',
    delivery: 'push',
    arguments: {},
    cursor,
  })
  console.error('Ready. Resume with --after=' + subscription.cursor)
  if (demo) {
    console.error('Offline fixture subscribed. No school or agent was contacted.')
    await subscription.cancel()
  } else {
    process.once('SIGINT', () => {
      void subscription.cancel()
    })
    for await (const event of subscription) {
      // Checkpoint the cursor after your host has successfully handled this ID.
      console.log(
        JSON.stringify({
          eventId: event.eventId,
          time: event.timestamp,
          topics: event.data.topics,
          cursor: event.cursor,
        }),
      )
    }
  }
} catch {
  console.error('Subscription unavailable. Check local sign-in and the saved cursor.')
  process.exitCode = 1
} finally {
  await client.close()
}

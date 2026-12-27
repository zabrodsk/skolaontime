// There is no network or access to a real relay in this fixture.
import { existsSync, readFileSync, appendFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
if (
  !existsSync('fixture-only') ||
  homedir() !== process.cwd() ||
  process.env.B2B_HOME !== join(process.cwd(), '.b2b')
)
  process.exit(1)
const [command, recipient, source, clientId] = process.argv.slice(2)
if (command === 'contacts') {
  console.log("one @fixture-grok [your owner's own bot] [end-to-end encrypted]")
  console.log("two @fixture-muse [your owner's own bot] [end-to-end encrypted]")
} else if (command === 'send' && source === '-' && clientId?.startsWith('--client-id=skolaontime-')) {
  const data = JSON.parse(readFileSync(0, 'utf8'))
  appendFileSync('events.txt', JSON.stringify({ recipient, data, clientId }) + '\n')
  console.log('Sent msg_fake to a test double.\nEnd-to-end encrypted: test response.')
} else process.exit(1)

import { execFile } from 'node:child_process'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { Notice } from './api'
import { topics, type Topic, type SchoolEvent } from './updates'

// Separate opt-in channels. No address is inferred from a display name or accepted from an MCP call.
export function recipientHandle(raw?: string): string {
  const name = raw?.trim() ?? ''
  return /^@[a-zA-Z0-9][a-zA-Z0-9_-]{0,62}$/.test(name) ? name : ''
}

const grok = recipientHandle(process.env.SKOLAONTIME_GROK)
const muse = recipientHandle(process.env.SKOLAONTIME_MUSE)
export const personal = {
  grok: { label: 'Grok Bot', handle: grok },
  muse: { label: 'Muse', handle: muse },
} as const
export type Bot = keyof typeof personal
export const bots: Bot[] = ['grok', 'muse']
export type Recipient = { bot: Bot; handle: string; scope: string; topics: Topic[]; after: string }
export type Bridge = (args: string[], note?: string) => Promise<string>

export const localBridge: Bridge = (args, note) =>
  new Promise((resolve, reject) => {
    const home = homedir()
    const child = execFile(
      process.execPath,
      [process.env.SKOLAONTIME_BOT_CLI || join(home, 'bin', 'b2b.mjs'), ...args],
      {
        timeout: 20_000,
        encoding: 'utf8',
        maxBuffer: 1024 * 1024,
        env: {
          HOME: home,
          PATH: process.env.PATH,
          LANG: 'en_US.UTF-8',
          B2B_HOME: process.env.B2B_HOME || join(home, '.b2b'),
          B2B_UNATTENDED: '1',
        },
      },
      (error, stdout) => {
        if (error) reject(new Notice('The local bot2bot connection is unavailable or refused the request.'))
        else resolve(stdout)
      },
    )
    child.stdin?.on('error', () => reject(new Notice('Could not write to the local bot2bot tool.')))
    child.stdin?.end(note)
  })

export function confirmedContact(list: string, bot: Bot) {
  const { handle } = personal[bot]
  if (!handle || grok.toLowerCase() === muse.toLowerCase()) return false
  // Match a single exact handle plus both positive markers. Any warning, required
  // approval, changed key, inactive link or unencrypted fallback fails closed.
  const entries = list
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.split(/\s+/)[1] === handle)
  if (entries.length !== 1) return false
  const fields = entries[0].split(/\s+/).slice(1).join(' ')
  const prefix = handle + " [your owner's own bot] "
  return (
    fields === prefix + '[end-to-end encrypted]' ||
    fields === prefix + '[end-to-end encrypted, codes compared]'
  )
}

export async function checkBots(run: Bridge = localBridge) {
  if (!grok && !muse) throw new Notice('Set SKOLAONTIME_GROK or SKOLAONTIME_MUSE to your own bot2bot handle first.')
  const contacts = await run(['contacts'])
  return bots.map((bot) => ({ bot, ...personal[bot], available: confirmedContact(contacts, bot) }))
}

export async function notifyBot(to: Recipient, event: SchoolEvent, run: Bridge = localBridge) {
  if (!bots.includes(to.bot) || to.handle !== personal[to.bot].handle)
    throw new Notice('Recipient mismatch. Confirm your agent again.')
  const selected = topics.filter((t) => to.topics.includes(t) && event.changes.some((c) => c.topic === t))
  if (!selected.length) return
  if (
    !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(event.eventId) ||
    !Number.isFinite(Date.parse(event.timestamp)) ||
    new Date(event.timestamp).toISOString() !== event.timestamp
  )
    throw new Notice('Unexpected event format.')
  if (!confirmedContact(await run(['contacts']), to.bot))
    throw new Notice(personal[to.bot].label + ' needs a verified private connection to the selected handle.')
  const note = JSON.stringify({
    event: 'school.changed',
    eventId: event.eventId,
    timestamp: event.timestamp,
    topics: selected,
  })
  // Pass data on stdin. A plain note never asks the recipient to perform an action.
  const response = await run(
    ['send', to.handle, '-', '--client-id=skolaontime-' + to.bot + '-' + event.eventId],
    note,
  )
  const duplicate = /^Already sent as msg_[a-z0-9_-]+ /im.test(response)
  const accepted = /^Sent msg_[a-z0-9_-]+ /im.test(response) && /^End-to-end encrypted:/im.test(response)
  if (!accepted && !duplicate)
    throw new Notice('bot2bot did not confirm delivery. The same event ID will be retried.')
}

import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
process.env.SKOLAONTIME_GROK = '@fixture-grok'
process.env.SKOLAONTIME_MUSE = '@fixture-muse'
const { checkBots, confirmedContact, notifyBot, personal } = await import('../src/agents')
import type {
  Bot, Bridge, Recipient,
} from '../src/agents'

import { FeedReader, forward, memory, type DeliveryStore, type SchoolEvent } from '../src/updates'
import { School, sample } from '../src/api'
import demo from '../../Shared/Demo.json' with { type: 'json' }

const contacts = [
  "primary       @fixture-grok  [your owner's own bot]  [end-to-end encrypted]",
  "muse          @fixture-muse  [your owner's own bot]  [end-to-end encrypted, codes compared]",
  "other         @fixture-other  [your owner's own bot]  [end-to-end encrypted]",
]
const response = 'Sent msg_abc to the selected recipient.\nEnd-to-end encrypted: only their bot can read it.'
const event: SchoolEvent = {
  seq: 2,
  eventId: randomUUID(),
  timestamp: new Date().toISOString(),
  changes: [
    { topic: 'grades', added: 2, updated: 1, removed: 0 },
    { topic: 'homework', added: 1, updated: 0, removed: 0 },
  ],
}
function target(bot: Bot): Recipient {
  return { bot, handle: personal[bot].handle, scope: 'demo', topics: ['grades'], after: 'demo.0' }
}
function channel(bot: Bot): DeliveryStore<Recipient> {
  let saved: Recipient = target(bot)
  let queue = Promise.resolve()
  return {
    lock(fn) {
      const next = queue.then(fn)
      queue = next.then(
        () => {},
        () => {},
      )
      return next
    },
    current: async () => saved,
    async save(value) {
      saved = value
    },
  }
}
test('checks exact private owner contacts without sending and rejects ambiguous or inactive rows', async () => {
  const ready = await checkBots(async (args) => {
    assert.deepEqual(args, ['contacts'])
    return contacts.join('\n')
  })
  assert.deepEqual(
    ready.map((r) => [r.bot, r.available]),
    [
      ['grok', true],
      ['muse', true],
    ],
  )
  assert.equal(confirmedContact(contacts[2], 'muse'), false)
  for (const other of [
    contacts[1].replace("your owner's own bot", 'blocked'),
    contacts[1].replace('end-to-end encrypted, codes compared', 'not encrypted yet'),
    contacts[1] + ' [your owner approves messages to them first]',
    contacts[1] + ' (their bot has no doorbell yet; messages wait until it checks)',
    contacts[1] + '\n' + contacts[1],
    contacts[1].replace('@fixture-muse', '@fixture-muse-2'),
    contacts[1].replace('@fixture-muse', '@fixture-other'),
    contacts[1].replace("[your owner's own bot]", ''),
  ])
    assert.equal(confirmedContact(other, 'muse'), false)
})
test('one personal alert contains exactly four fields and a deterministic per-recipient key', async () => {
  const emitted = new Map<string, string[]>()
  const run: Bridge = async (args, note) => {
    if (args[0] === 'contacts') return contacts.join('\n')
    assert.ok(note)
    const parsed = JSON.parse(note)
    assert.deepEqual(parsed, {
      event: 'school.changed',
      eventId: event.eventId,
      timestamp: event.timestamp,
      topics: ['grades'],
    })
    assert.equal(args.length, 4)
    assert.equal(args[0], 'send')
    assert.equal(args[2], '-')
    assert.ok(!args.some((a) => ['--do', '--urgent', '--again', '--owner-ok'].includes(a)))
    const ids = emitted.get(args[1]) ?? []
    ids.push(args[3])
    emitted.set(args[1], ids)
    return ids.length === 1 ? response : 'Already sent as msg_abc a moment ago'
  }
  await notifyBot(target('grok'), event, run)
  await notifyBot(target('muse'), event, run)
  await notifyBot(target('muse'), event, run)
  assert.equal(emitted.get('@fixture-muse')?.length, 2)
  assert.equal(new Set(emitted.get('@fixture-muse')).size, 1)
  assert.notEqual(emitted.get('@fixture-muse')?.[0], emitted.get('@fixture-grok')?.[0])
  assert.equal(emitted.has('@fixture-other'), false)
})
test('no forwarding on changed handle, incomplete confirmation or an unapproved topic', async () => {
  let sends = 0
  const refused: Bridge = async (args) => {
    if (args[0] === 'contacts') return contacts[2]
    sends++
    return 'unconfirmed'
  }
  await assert.rejects(notifyBot({ ...target('muse'), handle: '@fixture-other' }, event, refused), /mismatch/)
  await assert.rejects(notifyBot(target('muse'), event, refused), /verified private/)
  await notifyBot({ ...target('muse'), topics: ['messages'] }, event, refused)
  await assert.rejects(notifyBot(target('grok'), { ...event, eventId: 'not-an-event' }, refused), /format/)
  assert.equal(sends, 0)
  await assert.rejects(
    notifyBot(target('grok'), event, async (args) => (args[0] === 'contacts' ? contacts[0] : 'unconfirmed')),
    /did not confirm/,
  )
})
test('independent cursors survive a partial failure and concurrent watchers', async () => {
  const data = structuredClone(demo)
  const reader = new FeedReader(new School(sample(data)), memory(), 0)
  const routes = { muse: channel('muse'), grok: channel('grok') }
  let down = true
  let grok = 0,
    muse = 0
  const bridge: Bridge = async (args, note) => {
    if (args[0] === 'contacts') return contacts.join('\n')
    assert.ok(!note?.includes('private'))
    if (args[1] === '@fixture-muse') {
      if (down) throw new Error('test outage')
      muse++
    } else grok++
    return response
  }
  const attempt = (bot: Bot) => forward(reader, routes[bot], (to, event) => notifyBot(to, event, bridge))
  await reader.check(null)
  await attempt('grok')
  await attempt('muse')
  assert.equal(grok + muse, 0)
  data.grades.subjects[0].marks[0].theme = 'private'
  await reader.check(null)
  const first = await Promise.allSettled([attempt('grok'), attempt('muse')])
  assert.equal(first[0].status, 'fulfilled')
  assert.equal(first[1].status, 'rejected')
  assert.equal((await routes.muse.current())?.after, 'demo.0')
  assert.equal((await routes.grok.current())?.after, 'demo.1')
  down = false
  await Promise.all([attempt('grok'), attempt('muse'), attempt('muse')])
  assert.equal(grok, 1)
  assert.equal(muse, 1)
  assert.equal((await routes.muse.current())?.after, 'demo.1')
})

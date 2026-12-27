import test from 'node:test'
import assert from 'node:assert/strict'
import { School, sample, Notice, type Reader } from '../src/api'
import {
  deliver,
  destination,
  emptyFeed,
  FeedReader,
  memory,
  merge,
  page,
  prints,
  ring,
  type Destination,
} from '../src/updates'
import demo from '../../Shared/Demo.json' with { type: 'json' }

test('one coalesced signal, stable checks and weekday rollover', async () => {
  const data = structuredClone(demo)
  const reader = new FeedReader(new School(sample(data)), memory(), 0)
  const start = await reader.check(null)
  assert.deepEqual(start.events, [])
  data.schedule.days.reverse()
  data.grades.subjects.reverse()
  data.attendance.subjects[0].numberOfHours += 1
  data.messages.messages[0].read = !data.messages.messages[0].read
  assert.deepEqual((await reader.check(start.cursor)).events, [])
  data.grades.subjects[1].marks[0].theme = 'Changed'
  data.schedule.days[1].schedules[0].rooms = [{ abbrev: 'A 999' }]
  data.tasks.homeworks[0].dateEnd = '2026-10-25T18:00:00'
  data.attendance.subjects[1].absenceAll++
  data.messages.messages.unshift({ ...data.messages.messages[1], id: 'm3' })
  const result = await reader.check(start.cursor)
  assert.equal(result.events.length, 1)
  assert.equal(result.events[0].changes.length, 5)
  assert.equal(result.events[0].changes.find((c) => c.topic === 'messages')?.added, 1)
  assert.deepEqual((await reader.check(result.cursor)).events, [])
  const serialized = await reader.repo.transact(async (f) => JSON.stringify(f))
  for (const text of [
    'A 999',
    'Changed',
    'Alex',
    'Jana',
    'Matematika',
    'Biologie',
    'Úkol',
    'Písemka',
    'C 108',
  ])
    assert.ok(!serialized.includes(text))
  assert.equal((await reader.recent()).events[0].eventId, result.events[0].eventId)
})
test('unavailable modules retain their previous snapshots and cannot produce fake deletions', async () => {
  const data = structuredClone(demo)
  const source = sample(data)
  let fail = false,
    calls = 0
  const wrapper: Reader = {
    ...source,
    messages: false,
    read: async (k, o) => {
      assert.notEqual(k, 'messages')
      calls++
      if (fail && k === 'grades') throw new Error('confidential detail')
      return source.read(k, o)
    },
  }
  const reader = new FeedReader(new School(wrapper), memory())
  const baseline = await reader.check(null)
  const first = calls
  await Promise.all([reader.check(null), reader.check(null), reader.recent()])
  assert.equal(calls, first)
  fail = true
  data.grades.subjects[0].marks.pop()
  const interrupted = await reader.check(baseline.cursor, 20, true)
  assert.equal(interrupted.events.length, 0)
  assert.ok(interrupted.unavailable.grades)
  assert.ok(!JSON.stringify(interrupted).includes('confidential detail'))
  fail = false
  const recovered = await reader.check(baseline.cursor, 20, true)
  assert.equal(recovered.events[0].changes[0].removed, 1)
})
test('no change alert for a newly visible term or week, history gaps are reported', () => {
  const f = emptyFeed()
  const part = (n: number) => prints('grades', '2026-09-01', [['a', n]])
  merge(f, [part(0)], 1)
  merge(f, [prints('grades', '2027-02-01', [['b', 5]])], 2)
  assert.equal(f.events.length, 0)
  for (let i = 1; i <= 260; i++) merge(f, [part(i)], i + 2)
  assert.equal(f.events.length, 256)
  const p = page(f, 'demo', 'demo.1', 2)
  assert.ok(p.hasMore && p.truncated)
  assert.equal(p.events[0].seq, 5)
  assert.equal(p.cursor, 'demo.6')
  assert.throws(() => page(f, 'other', 'demo.1'), Notice)
  assert.throws(() => page(f, 'demo', 'demo.999'), Notice)
})
test('webhook retries preserve event ID, never leak content, and acknowledge only successful responses', async () => {
  const data = structuredClone(demo)
  const reader = new FeedReader(new School(sample(data)), memory(), 0)
  const initial = await reader.check(null)
  data.tasks.homeworks[0].name = 'Never forwarded'
  data.grades.subjects[0].marks[0].markText = '3'
  await reader.check(initial.cursor)
  let target: Destination = {
    ...destination('https://unit.invalid/notify', 'only-test'),
    topics: ['grades'],
    scope: 'demo',
    after: initial.cursor,
  }
  const attempts: string[] = []
  const transport: typeof fetch = async (url, options) => {
    assert.equal(String(url), 'https://unit.invalid/notify')
    assert.equal(options?.method, 'POST')
    assert.equal(options?.redirect, 'error')
    assert.equal(new Headers(options?.headers).get('authorization'), 'Bearer only-test')
    const body = JSON.parse(String(options?.body))
    assert.deepEqual(Object.keys(body).sort(), ['event', 'eventId', 'timestamp', 'topics'])
    assert.deepEqual(body.topics, ['grades'])
    assert.equal(new Headers(options?.headers).get('idempotency-key'), body.eventId)
    attempts.push(body.eventId)
    return new Response(null, { status: attempts.length === 1 ? 503 : 202 })
  }
  async function save(next: Destination) {
    target = next
  }
  const store = { save, lock: <T>(fn: () => Promise<T>) => fn(), current: async () => target }
  await assert.rejects(deliver(reader, store, transport), /503/)
  assert.equal(target.after, 'demo.0')
  await deliver(reader, store, transport)
  await deliver(reader, store, transport)
  assert.equal(target.after, 'demo.1')
  assert.equal(attempts.length, 2)
  assert.equal(attempts[0], attempts[1])
  await assert.rejects(
    deliver(reader, { ...store, current: async () => ({ ...target, scope: 'else' }) }, transport),
    /account change/,
  )
  const event = (await reader.recent()).events[0]
  await ring({ ...target, topics: ['messages'] }, event, async () => {
    throw new Error('Should never run')
  })
  assert.throws(() => destination('http://unit.invalid/notify', 'test'), Notice)
  assert.throws(() => destination('https://user:pw@unit.invalid/notify', 'test'), Notice)
  assert.throws(() => destination('https://unit.invalid/?key=example', 'test'), Notice)
  assert.throws(() => destination('https://unit.invalid/', 'abc\ndef'), Notice)
})
test('a disconnect before a queued delivery prevents the network request and cannot be undone', async () => {
  const data = structuredClone(demo)
  const reader = new FeedReader(new School(sample(data)), memory(), 0)
  const initial = await reader.check(null)
  data.tasks.homeworks[0].name = 'Different'
  await reader.check(initial.cursor)
  const hook: Destination = {
    ...destination('https://unit.invalid/notify', 'only-test'),
    topics: ['homework'],
    scope: 'demo',
    after: initial.cursor,
  }
  let active: Destination | null = hook
  let sent = false
  const again = await deliver(
    reader,
    {
      async lock(fn) {
        active = null
        return fn()
      },
      async current() {
        return active
      },
      async save(next) {
        active = next
      },
    },
    async () => {
      sent = true
      return new Response()
    },
  )
  assert.equal(again, false)
  assert.equal(active, null)
  assert.equal(sent, false)
})

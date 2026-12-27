import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import { Client, InMemoryTransport } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'
import { EventsClientExtension } from '@modelcontextprotocol/client/ext/events'
import { serveStdio } from '@modelcontextprotocol/server/stdio'
import { createSchoolServer } from '../src/mcp'
import { School, sample } from '../src/api'
import { FeedReader, memory } from '../src/updates'
import demo from '../../Shared/Demo.json' with { type: 'json' }

const file = fileURLToPath(new URL('../dist/skolaontime.mjs', import.meta.url))
function makeClient(modern = true) {
  const events = new EventsClientExtension({ pollIntervalFloorMs: 5 })
  const client = new Client(
    { name: 'skolaontime-integration-test', version: '1' },
    { extensions: [events], ...(modern ? { versionNegotiation: { mode: 'auto' as const } } : {}) },
  )
  return { client, events }
}
async function call(client: Client, name: string, args: Record<string, unknown> = {}) {
  const result = await client.callTool({ name, arguments: args })
  assert.ok(!result.isError, JSON.stringify(result))
  const item = result.content[0]
  assert.equal(item.type, 'text')
  return JSON.parse(item.text)
}

for (const modern of [false, true])
  test('compiled stdio client, ' + (modern ? 'MCP Events' : 'legacy'), async () => {
    const { client, events } = makeClient(modern)
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [file, 'mcp', '--demo'],
      stderr: 'pipe',
    })
    try {
      await client.connect(transport)
      const tools = (await client.listTools()).tools
      assert.equal(tools.length, 9)
      assert.ok(tools.every((t) => t.annotations?.readOnlyHint && !t.annotations.destructiveHint))
      assert.ok(
        !tools.some((t) => /password|webhook|username|token|studentId/.test(JSON.stringify(t.inputSchema))),
      )
      assert.equal((await call(client, 'school_status')).source, 'demo')
      const today = (await call(client, 'school_today')).result
      assert.equal(today.current.subject, 'Fyzika')
      assert.equal(today.next.start, '10:50')
      assert.equal(today.pending.length, 4)
      assert.equal(today.exams[0].title, 'Písemka z funkcí')
      const table = (await call(client, 'school_timetable')).result
      assert.equal(table.from, '2026-10-12')
      assert.equal(table.lessons.length, 31)
      assert.ok(table.lessons.some((l: { change: string }) => l.change === 'cancelled'))
      const grades = (await call(client, 'school_grades', { subject: 'M' })).result
      assert.equal(grades.subjects[0].calculatedAverage, 2)
      assert.equal(grades.subjects[0].marks.length, 4)
      const projection = (
        await call(client, 'school_grade_plan', { subject: 'matematika', grade: 1, weight: 5, target: 1.5 })
      ).result
      assert.equal(projection.outcomes[0].average, 27 / 16)
      assert.equal(projection.reachableWithOneGrade, false)
      const attendance = (await call(client, 'school_attendance', { subject: 'Fyzika', missed: 1 })).result
        .subjects[0]
      assert.equal(attendance.needed, 1)
      assert.equal((await call(client, 'school_homework')).result.assignments.length, 4)
      assert.equal((await call(client, 'school_messages')).result.messages[0].text, undefined)
      const changes = (await call(client, 'school_changes')).result
      assert.deepEqual(changes.events, [])
      assert.equal(changes.cursor, 'demo.0')
      const invalid = await client
        .callTool({ name: 'school_timetable', arguments: { date: '2026-02-31' } })
        .catch(() => ({ isError: true }))
      assert.equal(invalid.isError, true)
      if (modern) {
        assert.equal(events.supported, true)
        const list = await events.list()
        assert.equal(list.events[0].name, 'school.changed')
        assert.deepEqual([...list.events[0].delivery].sort(), ['poll', 'push'])
        const sub = await events.subscribe({ name: 'school.changed', delivery: 'push', arguments: {} })
        await sub.cancel()
      }
    } finally {
      await client.close()
    }
  })

test(
  'real SDK subscription wakes once after a grade, then resumption catches a missed assignment',
  { timeout: 8000 },
  async () => {
    const fixture = structuredClone(demo)
    const reader = new FeedReader(new School(sample(fixture)), memory(), 0)
    const { client, events } = makeClient()
    const [a, b] = InMemoryTransport.createLinkedPair()
    const server = serveStdio(() => createSchoolServer(async () => reader, 35), { transport: b })
    try {
      await client.connect(a)
      const subscription = await events.subscribe({ name: 'school.changed', delivery: 'push', arguments: {} })
      assert.equal(subscription.cursor, 'demo.0')
      const iterator = subscription[Symbol.asyncIterator]()
      fixture.grades.subjects[0].marks[0].markText = '4'
      const first = await iterator.next()
      assert.equal(first.done, false)
      assert.deepEqual(first.value?.data, { topics: ['grades'] })
      const after = first.value?.cursor
      assert.equal(after, 'demo.1')
      assert.ok(!JSON.stringify(first.value).includes('Matematika'))
      await delay(110)
      assert.equal((await reader.recent()).events.length, 1)
      await subscription.cancel()
      fixture.tasks.homeworks[0].name = 'Changed title'
      await reader.check(null, 10, true)
      const next = await events.subscribe({
        name: 'school.changed',
        cursor: after,
        delivery: 'push',
        arguments: {},
      })
      const second = await next[Symbol.asyncIterator]().next()
      assert.deepEqual(second.value?.data, { topics: ['homework'] })
      assert.equal(second.value?.cursor, 'demo.2')
      assert.notEqual(first.value?.eventId, second.value?.eventId)
      await next.cancel()
    } finally {
      await client.close()
      await server.close()
    }
  },
)

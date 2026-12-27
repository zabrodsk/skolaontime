import { randomUUID } from 'node:crypto'
import { digest, Notice, safeMessage, type School, type Transport } from './api'
import { add, monday, type Week } from './model'

export const topics = ['grades', 'timetable', 'homework', 'attendance', 'messages'] as const
export type Topic = (typeof topics)[number]
export const interval = 5 * 60_000
type Fingerprints = { topic: Topic; window: string; items: Record<string, string> }
export type Difference = { topic: Topic; added: number; updated: number; removed: number }
export type SchoolEvent = { eventId: string; timestamp: string; seq: number; changes: Difference[] }
export type Feed = {
  version: 1
  reference: Record<string, Fingerprints>
  lastCheck: number
  seq: number
  events: SchoolEvent[]
  problems: Partial<Record<Topic, string>>
}
export const emptyFeed = (): Feed => ({
  version: 1,
  reference: {},
  lastCheck: 0,
  seq: 0,
  events: [],
  problems: {},
})
export type Repository = { transact: <T>(fn: (state: Feed) => Promise<T>) => Promise<T> }
export function memory(): Repository {
  const feed = emptyFeed()
  let chain = Promise.resolve()
  return {
    transact: (fn) => {
      const value = chain.then(() => fn(feed))
      chain = value.then(
        () => {},
        () => {},
      )
      return value
    },
  }
}
export function prints(topic: Topic, window: string, values: [unknown, unknown][]): Fingerprints {
  // IDs and school content never enter the on-disk log as plaintext.
  return {
    topic,
    window,
    items: Object.fromEntries(values.map(([id, value]) => [digest(id), digest(value)])),
  }
}
export function timetablePrints(week: Week, day: string) {
  return prints('timetable', monday(day), [
    ...week.lessons.map((l) => [l.id, l] as [string, unknown]),
    ...week.exams.map((e) => [e.id, e] as [string, unknown]),
  ])
}
export function merge(feed: Feed, sections: Fingerprints[], stamp: number) {
  const summary = new Map<Topic, Difference>()
  for (const snapshot of sections) {
    const key = snapshot.topic + '/' + snapshot.window
    const old = feed.reference[key]
    feed.reference[key] = snapshot
    if (!old) continue // Initial sync or a new date range.
    const delta = summary.get(snapshot.topic) ?? { topic: snapshot.topic, added: 0, updated: 0, removed: 0 }
    for (const [id, value] of Object.entries(snapshot.items)) {
      if (!Object.hasOwn(old.items, id)) delta.added++
      else if (old.items[id] !== value) delta.updated++
    }
    // A row falling off the newest page is not a deletion. Inbox read receipts are not events.
    if (!['homework', 'messages'].includes(snapshot.topic)) {
      for (const id of Object.keys(old.items)) if (!Object.hasOwn(snapshot.items, id)) delta.removed++
    }
    if (delta.added + delta.updated + delta.removed > 0) summary.set(snapshot.topic, delta)
  }
  feed.lastCheck = stamp
  for (const topic of topics) {
    const ordered = Object.keys(feed.reference)
      .filter((k) => k.startsWith(topic + '/'))
      .sort()
      .reverse()
    for (const key of ordered.slice(4)) delete feed.reference[key]
  }
  if (!summary.size) return
  const event: SchoolEvent = {
    eventId: randomUUID(),
    timestamp: new Date(stamp).toISOString(),
    seq: ++feed.seq,
    changes: [...summary.values()],
  }
  feed.events.push(event)
  if (feed.events.length > 256) feed.events.splice(0, feed.events.length - 256)
  return event
}
async function collect(school: School) {
  const now = school.now
  const start = monday(now.day)
  const term = school.term()
  const pieces: [Topic, Promise<Fingerprints>][] = [
    [
      'grades',
      term.then(async (t) => {
        const courses = await school.grades(t)
        return prints(
          'grades',
          t.from,
          courses.flatMap((c) => c.marks.map((m) => [[c.id, m.id], m] as [unknown, unknown])),
        )
      }),
    ],
    ...[start, add(start, 7)].map(
      (day) =>
        ['timetable', school.week(day).then((w) => timetablePrints(w, day))] as [
          Topic,
          Promise<Fingerprints>,
        ],
    ),
    [
      'homework',
      school.tasks().then((list) =>
        prints(
          'homework',
          'recent',
          list.map((e) => [e.id, e]),
        ),
      ),
    ],
    [
      'attendance',
      term.then(async (t) => {
        const rows = await school.absences(t)
        return prints(
          'attendance',
          t.from,
          rows
            .filter((a) => a.missed > 0 || a.ignored > 0 || a.pending > 0)
            .map((a) => [a.subject.id, [a.missed, a.excused, a.unexcused, a.pending, a.ignored]]),
        )
      }),
    ],
  ]
  if (school.reader.messages)
    pieces.push([
      'messages',
      school.mail().then((list) =>
        prints(
          'messages',
          'recent',
          list.map((m) => [m.id, [m.day, m.title, m.sender]]),
        ),
      ),
    ])
  const results = await Promise.allSettled(pieces.map(([, promise]) => promise))
  const snapshots: Fingerprints[] = [],
    problems: Feed['problems'] = {}
  results.forEach((result, index) => {
    const topic = pieces[index][0]
    if (result.status === 'fulfilled') snapshots.push(result.value)
    else problems[topic] = safeMessage(result.reason)
  })
  // A transient failure is not an empty gradebook. Keep the affected section's prior baseline.
  if (!snapshots.length) throw new Notice(Object.values(problems)[0] ?? 'School data unavailable.')
  return { snapshots, problems }
}
export const cursor = (scope: string, seq: number) => scope.slice(0, 12) + '.' + seq
export function page(feed: Feed, scope: string, after: string | null, limit = 50) {
  let seq = feed.seq
  if (after !== null) {
    const value = Number(after.split('.')[1])
    if (!Number.isSafeInteger(value) || value < 0 || value > feed.seq || after !== cursor(scope, value))
      throw new Notice(
        'This cursor does not match the selected account or history. Start a fresh subscription.',
      )
    seq = value
  }
  const eligible = feed.events.filter((e) => e.seq > seq)
  const events = eligible.slice(0, limit)
  return {
    events,
    cursor: cursor(scope, events.at(-1)?.seq ?? seq),
    truncated: seq < (feed.events[0]?.seq ?? 1) - 1,
    hasMore: eligible.length > events.length,
    checkedAt: feed.lastCheck ? new Date(feed.lastCheck).toISOString() : null,
    unavailable: feed.problems,
  }
}
export class FeedReader {
  constructor(
    readonly school: School,
    readonly repo: Repository,
    readonly delay = interval,
  ) {}
  async check(after: string | null, limit = 50, force = false) {
    return this.repo.transact(async (feed) => {
      const stamp = Date.now()
      if (force || !feed.lastCheck || stamp - feed.lastCheck >= this.delay || feed.lastCheck > stamp) {
        const { snapshots, problems } = await collect(this.school)
        feed.problems = problems
        merge(feed, snapshots, stamp)
      }
      return page(feed, this.school.reader.scope, after, limit)
    })
  }
  async recent(after?: string, limit = 20) {
    const result = await this.check(after ?? null, limit)
    if (after !== undefined) return result
    return this.repo.transact(async (feed) => ({
      ...page(feed, this.school.reader.scope, null),
      events: feed.events.slice(-limit),
    }))
  }
}

export type Destination = { url: string; key: string; scope: string; topics: Topic[]; after: string }
export function destination(url: string, key: string) {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    throw new Notice('Please enter a valid HTTPS webhook URL.')
  }
  if (
    parsed.protocol !== 'https:' ||
    parsed.username ||
    parsed.password ||
    parsed.hash ||
    parsed.search ||
    !parsed.hostname
  )
    throw new Notice('Use HTTPS without a query, fragment, or embedded credentials.')
  if (!key || /\s/.test(key)) throw new Notice('A webhook bearer key is required.')
  return { url: parsed.href, key }
}
export async function ring(target: Destination, event: SchoolEvent, send: Transport = fetch) {
  const selected = event.changes.map((c) => c.topic).filter((t) => target.topics.includes(t))
  if (!selected.length) return
  const { url, key } = destination(target.url, target.key)
  const body = {
    event: 'school.changed',
    eventId: event.eventId,
    timestamp: event.timestamp,
    topics: selected,
  }
  let response: Response
  try {
    response = await send(url, {
      method: 'POST',
      redirect: 'error',
      credentials: 'omit',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer ' + key,
        'Idempotency-Key': event.eventId,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    })
  } catch {
    throw new Notice('No webhook response. The change remains queued.')
  }
  await response.body?.cancel()
  if (!response.ok)
    throw new Notice('Webhook returned HTTP ' + response.status + '. The change remains queued.')
}

// Claim each event under the same lock used for account and webhook changes.
// Read the feed before taking that lock. A feed update may need it to refresh a token.
type CursorTarget = { scope: string; topics: Topic[]; after: string }
export type DeliveryStore<T extends CursorTarget> = {
  lock: <R>(fn: () => Promise<R>) => Promise<R>
  current: () => Promise<T | null>
  save: (next: T) => Promise<void>
}
export function deliver(reader: FeedReader, store: DeliveryStore<Destination>, send: Transport = fetch) {
  return forward(reader, store, (target, event) => ring(target, event, send))
}
export async function forward<T extends CursorTarget>(
  reader: FeedReader,
  store: DeliveryStore<T>,
  notify: (target: T, event: SchoolEvent) => Promise<void>,
) {
  const scope = reader.school.reader.scope
  const destination = await store.current()
  if (!destination) return false
  if (destination.scope !== scope) throw new Notice('Delivery disconnected after account change.')
  const result = await reader.repo.transact(async (feed) => page(feed, scope, destination.after, 50))
  if (result.truncated)
    throw new Notice('Delivery history has a gap. Review recent changes and reconnect it.')
  let expected = destination
  for (const event of result.events) {
    const next = { ...destination, after: cursor(scope, event.seq) }
    const sent = await store.lock(async () => {
      const active = await store.current()
      if (!active || digest(active) !== digest(expected)) return false
      await notify(active, event)
      await store.save(next)
      return true
    })
    if (!sent) return false
    expected = next
  }
  return result.hasMore
}

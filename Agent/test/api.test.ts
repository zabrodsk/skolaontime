import test from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import {
  accountScope,
  base,
  connected,
  grant,
  login,
  Notice,
  safeMessage,
  School,
  type Link,
  type Transport,
  type Vault,
} from '../src/api'
import { activeTerm, courseStats, schoolDate, attendanceProjection, todayPlan } from '../src/model'
import { normalizeGrades, normalizeWeek, normalizeAttendance, normalizeAccount } from '../src/normalize'
import demo from '../../Shared/Demo.json' with { type: 'json' }

function setup(inbox = false) {
  const link: Link = {
    scope: accountScope('account', 'student number 1', inbox),
    token: { access: 'fake-A', refresh: 'fake-R', expires: Date.now() + 3600_000 },
    student: 'student number 1',
    messages: inbox,
  }
  let saved: Link | null = link
  let queue = Promise.resolve()
  const vault: Vault = {
    async read() {
      return saved
    },
    async write(newLink) {
      saved = newLink
    },
    lock(fn) {
      const value = queue.then(fn)
      queue = value.then(
        () => {},
        () => {},
      )
      return value
    },
  }
  return { link, vault }
}

test('form login goes only to the API, preserves special characters and selects a permitted pupil', async () => {
  const results: Request[] = []
  const transport: Transport = async (input, init) => {
    const req = new Request(input, init)
    results.push(req)
    if (req.method === 'POST')
      return Response.json({ access_token: 'fake-token', refresh_token: 'refresh-only', expires_in: 3600 })
    return Response.json(demo.profile)
  }
  const { account, token } = await login('Příliš + % &', 'potěšení&+=?/', transport)
  assert.equal(token.access, 'fake-token')
  assert.equal(account.students[0].id, demo.profile.personID)
  assert.equal(results.length, 2)
  const [form, user] = results
  assert.equal(form.url, base + '/api/connect/token')
  assert.equal(form.redirect, 'error')
  assert.equal(form.credentials, 'omit')
  assert.equal(form.cache, 'no-store')
  assert.deepEqual(Object.fromEntries(new URLSearchParams(await form.text())), {
    username: 'Příliš + % &',
    password: 'potěšení&+=?/',
    client_id: 'test_client',
    scope: 'openid offline_access profile sol_api',
    grant_type: 'password',
  })
  assert.equal(user.url, base + '/api/v1/user')
  assert.equal(user.method, 'GET')
  assert.equal(user.headers.get('authorization'), 'Bearer fake-token')
  assert.equal(user.headers.get('app-lang'), 'cs')
  assert.throws(() => normalizeAccount({ ...demo.profile, userType: 'teacher' }))
  const parent = normalizeAccount({
    ...demo.profile,
    userType: 'parent',
    children: [{ id: 'pupil', displayName: 'Example', className: '2.A' }],
  })
  assert.equal(parent.students[0].id, 'pupil')
})
test('concurrent 401s renew once, retain a non-rotating refresh token, and retry only once', async () => {
  const { link, vault } = setup()
  let calls = 0,
    renewals = 0
  const send: Transport = async (input, init) => {
    const request = new Request(input, init)
    if (request.method === 'POST') {
      renewals++
      const values = new URLSearchParams(await request.text())
      assert.equal(values.get('refresh_token'), 'fake-R')
      assert.equal(values.get('grant_type'), 'refresh_token')
      assert.equal(values.has('password'), false)
      await delay(15)
      return Response.json({ access_token: 'fake-new', expires_in: 3600 })
    }
    calls++
    if (request.headers.get('authorization') === 'Bearer fake-A') return new Response(null, { status: 401 })
    return Response.json(demo.tasks)
  }
  const reader = connected(link, vault, send)
  const other = connected(link, vault, send)
  await Promise.all([reader.read('homework'), reader.read('homework'), other.read('homework')])
  assert.equal(renewals, 1)
  assert.equal(calls, 6)
  assert.equal((await vault.read())?.token.refresh, 'fake-R')
  let reads = 0
  const rejected = connected(link, vault, async (input, init) => {
    if (init?.method === 'POST') return send(input, init)
    reads++
    return new Response(null, { status: 401 })
  })
  await assert.rejects(rejected.read('homework'), /expired/)
  assert.equal(reads, 2)
})
test('the selected student scopes all sections, and inbox reads require account-wide opt-in', async () => {
  const { link, vault } = setup()
  const urls: URL[] = []
  const api = connected(link, vault, async (input, options) => {
    assert.equal(options?.method, 'GET')
    const url = new URL(String(input))
    urls.push(url)
    return Response.json({})
  })
  const term = { id: 'term-1', name: 'Term', from: '2026-09-01', to: '2027-01-31' }
  await api.read('periods')
  await api.read('grades', { term })
  await api.read('timetable', { day: '2026-10-25' })
  await api.read('homework', { page: 2 })
  await api.read('attendance', { term })
  await assert.rejects(api.read('messages'), /Inbox access is off/)
  assert.equal(urls.length, 5)
  assert.equal(urls[0].searchParams.get('studentId'), link.student)
  assert.equal(urls[1].pathname, '/solapi/api/v1/students/student%20number%201/marks/bySubject')
  assert.equal(urls[1].searchParams.get('SemesterId'), 'term-1')
  assert.deepEqual(Object.fromEntries(urls[2].searchParams), {
    StudentId: link.student,
    DateFrom: '2026-10-19T00:00:00',
    DateTo: '2026-10-25T23:59:59',
  })
  assert.equal(urls[3].searchParams.get('Pagination.PageNumber'), '2')
  assert.equal(urls[3].searchParams.get('Filter'), 'all')
  assert.equal(urls[4].searchParams.get('studentId'), link.student)
  const other = setup(true)
  assert.notEqual(link.scope, other.link.scope)
  const school = new School(
    connected(other.link, other.vault, async (input) => {
      assert.equal(new URL(String(input)).pathname, '/solapi/api/v1/messages/received')
      return Response.json(demo.messages)
    }),
  )
  assert.equal((await school.mail()).length, 2)
  await vault.write({ ...link, student: 'different' })
  await assert.rejects(api.read('grades'), Notice)
  assert.equal(urls.length, 5)
})
test('late responses after logout are dropped and school error bodies never reach the caller', async () => {
  const { link, vault } = setup()
  const api = connected(link, vault, async () => {
    await vault.write(null)
    return Response.json(demo.grades)
  })
  await assert.rejects(api.read('grades'), /Sign in locally/)
  for (const status of [400, 429, 500]) {
    await assert.rejects(
      grant({ username: 'fictional', password: 'never-inline' }, async () =>
        Response.json({ error: 'sensitive data' }, { status }),
      ),
      (e) => e instanceof Notice && !/sensitive|never-inline/.test(safeMessage(e)),
    )
  }
  assert.equal(safeMessage(new Error('private')).includes('private'), false)
  const denied = setup()
  const student = connected(denied.link, denied.vault, async () =>
    Response.json({ error: 'private' }, { status: 403 }),
  )
  await assert.rejects(student.read('grades'), /module is unavailable/)
})
test('Czech local time, term fallback and official scales stay independent of host timezone', () => {
  assert.equal(schoolDate('2026-03-29T01:30:00Z').minute, 210)
  assert.equal(schoolDate('2026-10-25T01:30:00Z').minute, 150)
  assert.equal(schoolDate('2026-10-25T09:10:00').minute, 550)
  assert.equal(activeTerm([], '2027-01-20').from, '2026-09-01')
  assert.equal(activeTerm([], '2027-02-01').from, '2027-02-01')
  const rows = normalizeGrades({
    subjects: [
      {
        subject: { name: 'Example' },
        averageTextType: 'points',
        marks: [{ markText: '2', valueToAverage: 2, weight: 1, isPoints: true }],
      },
    ],
  })
  assert.equal(courseStats(rows[0]).simulate, false)
  const schedule = normalizeWeek(demo.schedule)
  const plan = todayPlan(schedule.lessons, schoolDate(demo.now))
  assert.equal(
    plan.active.some((l) => l.change === 'cancelled'),
    false,
  )
  const attendance = normalizeAttendance(demo.attendance)[0]
  assert.equal(attendanceProjection(attendance, 0, 0, 50).spare, 0)
  assert.equal(attendanceProjection(attendance, 1, 1, 50).percentage, 25)
})

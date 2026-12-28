import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { afterEach, test } from 'node:test'
import { average, view } from '../src/grades.ts'
import {
  bakalariSubjects, currentTerm, Expired, findSchools, load, Notice, schoolBase, signInBakalari, signInSkolaOnline,
  skolaOnlineSubjects, toSchools, type Link,
} from '../src/schools.ts'

const real = globalThis.fetch
afterEach(() => { globalThis.fetch = real })
type Call = { url: string; init: RequestInit; body: URLSearchParams }
function serve(answer: (call: Call) => [number, unknown]) {
  const calls: Call[] = []
  globalThis.fetch = (async (url: string, init: RequestInit = {}) => {
    const call = { url: String(url), init, body: new URLSearchParams(init.body as URLSearchParams) }
    calls.push(call)
    const [status, body] = answer(call)
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })
  }) as typeof fetch
  return calls
}
const bearer = (c: Call) => (c.init.headers as Record<string, string>).Authorization

// The documented example from github.com/bakalari-api/bakalari-api-v3
const mark = (MarkText: string, Weight: number | null, extra = {}) => ({
  Id: MarkText + Weight, MarkText, Weight, MarkDate: '2020-02-13T00:00:00+01:00', Caption: 'Test', IsPoints: false, MaxPoints: 0,
  PointsText: '', CalculatedMarkText: '', ...extra,
})
const bakalari = {
  Subjects: [
    { Subject: { Id: '28', Abbrev: 'ČJL ', Name: 'Český jazyk a literatura' }, AverageText: '2,86 ', Marks: [mark('3', 5), mark('3-', 3), mark('2', 3)] },
    { Subject: { Id: '10', Abbrev: 'M   ', Name: 'Matematika' }, AverageText: '0,85 ',
      Marks: ['82', '76', '100', '83'].map((t) => mark(t, null, { IsPoints: true, MaxPoints: 100 })) },
  ],
}
test('Bakaláři: matches the averages the school reports', () => {
  const [cj, ma] = bakalariSubjects(bakalari)
  assert.equal(cj!.name, 'Český jazyk a literatura')
  assert.equal(average(cj!.marks, cj!.scale)!.toFixed(2), '2.86')
  assert.equal(ma!.scale, 'points')
  assert.equal(ma!.official, 85)
  assert.equal(average(ma!.marks, 'points')!.toFixed(2), '85.25')
  assert.equal(view(ma!).mismatch, false)
})
test('Bakaláři: points are never read as marks', () => {
  const [s] = bakalariSubjects({ Subjects: [{ Subject: { Id: '1', Name: 'F' }, AverageText: '', Marks: [mark('3', 1, { IsPoints: true, MaxPoints: 5 }), mark('N', 1)] }] })
  assert.equal(s!.scale, 'points')
  assert.deepEqual(s!.marks.map((m) => [m.value, m.text]), [[null, '3/5'], [null, 'N']])
  assert.throws(() => bakalariSubjects({ Message: 'nope' }), Notice)
})
test('Škola Online: uses the value the school averages', () => {
  const [s] = skolaOnlineSubjects({ subjects: [{ subject: { id: 'a', name: 'Fyzika' }, averageText: '1,75', averageTextType: 'Marks', marks: [
    { id: '1', markDate: '2026-10-01T00:00:00', markText: '1-', valueToAverage: '1,5', weight: 1, theme: '<b>Síly</b> &amp; pohyb' },
    { id: '2', markDate: '2026-10-02T00:00:00', markText: '2', valueToAverage: '2', weight: 1 },
    { id: '3', markDate: '2026-10-03T00:00:00', markText: '5', valueToAverage: 'N', weight: 1 },
  ] }] })
  assert.equal(view(s!).now, 1.75)
  assert.equal(view(s!).mismatch, false)
  assert.equal(s!.marks[0]!.title, 'Síly & pohyb')
})
test('Škola Online: percentages stay percentages', () => {
  const [s] = skolaOnlineSubjects({ subjects: [{ subject: { id: 'a', name: 'Chemie' }, averageText: '80', averageTextType: 'Percentages', marks: [
    { id: '1', markText: '70', isPercents: true, weight: 1 }, { id: '2', markText: '90', isPercents: true, weight: 1 },
  ] }] })
  assert.deepEqual([s!.scale, s!.official, view(s!).now, s!.marks[0]!.text], ['points', 80, 80, '70 %'])
})
test('Bakaláři: bonus points and full marks stay points', () => {
  const pts = (got: string, max: number, calc = '') => mark(got, 1, { IsPoints: true, MaxPoints: max, CalculatedMarkText: calc })
  const read = (AverageText: string, Marks: unknown[]) => bakalariSubjects({ Subjects: [{ Subject: { Id: '1', Name: 'F' }, AverageText, Marks }] })[0]!
  const bonus = read('1,05', [pts('21', 20)])
  assert.deepEqual([bonus.scale, bonus.official, view(bonus).mismatch], ['points', 105, false])
  assert.equal(read('1,00', [pts('20', 20, '1'), pts('10', 10, '1')]).scale, 'points')
  assert.equal(read('0,60', [pts('12', 20, '3')]).scale, 'points')
  assert.equal(read('2,00', [pts('16', 20, '2'), pts('17', 20, '2')]).scale, 'marks')
})
test('Škola Online: three of five points graded three is a three', () => {
  const read = (averageTextType: string, averageText: string) => skolaOnlineSubjects({ subjects: [{ subject: { id: 'a', name: 'F' }, averageText, averageTextType, marks: [
    { id: '1', markText: '1', valueToAverage: '1', weight: 1 },
    { id: '2', markText: '3', isPoints: true, maxPoints: 5, valueToAverage: '3', calculatedMarkText: '3', weight: 1 },
  ] }] })[0]!
  assert.equal(view(read('Marks', '2,00')).now, 2)
  const points = read('Points', '17,5')
  assert.deepEqual([points.scale, points.official, points.schoolText], ['points', null, '17,5'])
})
test('the bundled directory has no lapsed, shared or unencrypted addresses', () => {
  const raw = JSON.parse(readFileSync(new URL('../public/schools.json', import.meta.url), 'utf8')) as string[][]
  const towns = new Map<string, Set<string>>()
  for (const [, town, base] of raw) towns.set(base!, (towns.get(base!) ?? new Set()).add(town!))
  assert.ok(raw.length > 2500)
  assert.deepEqual([...towns].filter(([base, set]) => set.size > 1 || !base.startsWith('https://') || base.includes('e-zk.cz')), [])
})
test('sends the password once, only to the chosen school', async () => {
  const calls = serve(() => [200, { access_token: 'A', refresh_token: 'R', expires_in: 3599 }])
  const link = await signInBakalari('https://skola.example.cz/bakaweb', 'Škola', 'novak', 'p&ss=1')
  assert.equal(calls.length, 1)
  assert.equal(calls[0]!.url, 'https://skola.example.cz/bakaweb/api/login')
  assert.equal(calls[0]!.body.get('password'), 'p&ss=1')
  assert.equal(calls[0]!.init.redirect, 'error')
  assert.ok(!JSON.stringify(link).includes('p&ss'))
})
test('explains a wrong password and an unavailable school', async () => {
  serve(() => [400, { error: 'invalid_grant', error_description: 'x' }])
  await assert.rejects(signInBakalari('https://a.cz', '', 'a', 'b'), /Jméno nebo heslo nesedí/)
  serve(() => [200, '<html>'])
  await assert.rejects(signInBakalari('https://a.cz', '', 'a', 'b'), /nerozumíme/)
  globalThis.fetch = async () => { throw new TypeError('Failed to fetch') }
  await assert.rejects(signInBakalari('https://a.cz', '', 'a', 'b'), /neodpovídá/)
})
const link = (expires: number): Link => ({ system: 'bakalari', base: 'https://a.cz', school: 'A', user: 'u', token: { access: 'old', refresh: 'r1', expires } })
test('renews a rejected login and keeps the new token even if grades then fail', async () => {
  const kept: Link[] = []
  const calls = serve((c) => c.url.endsWith('/login') ? [200, { access_token: 'new', refresh_token: 'r2', expires_in: 600 }] : bearer(c) === 'Bearer new' ? [503, ''] : [401, {}])
  await assert.rejects(load(link(Date.now() + 1e6), (l) => kept.push(l)), Notice)
  assert.equal(kept.length, 1)
  assert.equal(kept[0]!.token.refresh, 'r2')
  assert.equal(calls.filter((c) => c.url.endsWith('/login')).length, 1)
})
test('an expired login asks for a new sign-in', async () => {
  serve(() => [400, { error: 'invalid_grant' }])
  await assert.rejects(load(link(0), () => {}), Expired)
})
test('loads grades even when the profile module is off', async () => {
  serve((c) => (c.url.endsWith('/user') ? [403, {}] : [200, bakalari]))
  const result = await load(link(Date.now() + 1e6), () => {})
  assert.equal(result.subjects.length, 2)
  assert.equal(result.who, '')
})
test('Škola Online: a parent picks a child and only that child is read', async () => {
  const calls = serve((c) =>
    c.url.endsWith('/token') ? [200, { access_token: 'A', refresh_token: 'R' }]
    : c.url.endsWith('/user') ? [200, { userType: 'Parent', schoolOrganizationName: 'ZŠ', children: [{ id: 'c1', displayName: 'Ema' }, { id: 'c/2', displayName: 'Jan' }] }]
    : c.url.includes('codeLists') ? [200, { semester: [{ id: 'one', name: '1', dateFrom: '2000-01-01T00:00:00', dateTo: '2100-01-01T00:00:00' }] }]
    : [200, { subjects: [] }])
  const account = await signInSkolaOnline('u', 'p')
  assert.deepEqual(account.students.map((s) => s.name), ['Ema', 'Jan'])
  await load({ system: 'skolaonline', student: account.students[1]!, school: '', token: account.token }, () => {})
  assert.ok(calls.at(-1)!.url.endsWith('/students/c%2F2/marks/bySubject?SemesterId=one'))
})
test('picks the running term, then the latest one that started', () => {
  const lists = { semester: [{ id: '2', dateFrom: '2027-02-01T00:00:00', dateTo: '2027-06-30T00:00:00' }, { id: '1', dateFrom: '2026-09-01T00:00:00', dateTo: '2027-01-31T00:00:00' }] }
  assert.deepEqual(['2026-12-28', '2027-02-01', '2027-08-01', '2026-08-01'].map((d) => currentTerm(lists, d)!.id), ['1', '2', '2', '1'])
  assert.equal(currentTerm({}, '2026-12-28'), null)
})
test('cleans pasted school addresses and refuses unencrypted ones', () => {
  assert.equal(schoolBase('bakalari.skola.cz/bakaweb/login?x=1'), 'https://bakalari.skola.cz/bakaweb')
  assert.equal(schoolBase(' https://skola.bakalari.cz/next/prubzna.aspx '), 'https://skola.bakalari.cz')
  for (const bad of ['http://skola.cz', 'https://a:b@skola.cz', 'javascript:alert(1)', 'skola', '']) assert.equal(schoolBase(bad), null)
})
test('finds schools without diacritics', () => {
  const list = toSchools([['Gymnázium Aloise Jiráska', 'Litomyšl', 'https://a.cz'], ['ZŠ Praha', 'Praha', 'https://b.cz'], ['Bad', 'X', 'http://c.cz']])
  assert.equal(list.length, 2)
  assert.equal(findSchools(list, 'gymnazium litomysl')[0]!.base, 'https://a.cz')
  assert.equal(findSchools(list, 'zs praha')[0]!.base, 'https://b.cz')
  assert.equal(findSchools(list, 'brno').length, 0)
})

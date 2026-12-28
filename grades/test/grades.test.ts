import assert from 'node:assert/strict'
import { test } from 'node:test'
import { average, gradeFor, markValue, need, needPoints, pointsFor, report, rounded, showAverage, usualWeights, view, type Mark, type Subject } from '../src/grades.ts'

const m = (value: number | null, weight = 1, extra: Partial<Mark> = {}): Mark => ({
  id: String(Math.random()), text: String(value), value, weight, day: '2026-10-01', title: '', ...extra,
})
const p = (got: number, max: number, weight = 1) => m(null, weight, { points: { got, max } })

test('reads Czech marks and rejects the ones without an agreed value', () => {
  assert.deepEqual(['1', '1-', '2 -', '3–', '2,5', '4.5', '5'].map(markValue), [1, 1.5, 2.5, 3.5, 2.5, 4.5, 5])
  for (const text of ['N', 'A', '?', '', '5-', '2+', '1--', '0', '6', '85', null, undefined]) assert.equal(markValue(text), null)
})
test('weighted average skips unreadable and zero-weight marks', () => {
  assert.equal(average([m(1, 1), m(3, 3), m(5, 0), m(null, 9)], 'marks'), 2.5)
  assert.equal(average([m(null)], 'marks'), null)
  assert.equal(average([p(17, 20), p(33, 40)], 'points')!.toFixed(4), '83.3333')
})
test('x,50 rounds to the worse mark despite binary fractions', () => {
  assert.deepEqual([1, 1.49, 1.5, 2.4999, 2.5, 4.5, 5].map(rounded), [1, 1, 2, 2, 3, 5, 5])
  assert.equal(rounded(average([m(1.1), m(1.9)], 'marks')!), 2)
  assert.equal(showAverage(1.496), '1,496')
  assert.equal(showAverage(1.4999999), '1,499')
  assert.equal(showAverage(1.5), '1,50')
})
test('plans change the result without touching the school marks', () => {
  const s: Subject = { id: 'm', name: 'M', scale: 'marks', official: 1.59, marks: [m(1, 1), m(2.5, 5), m(1, 4), m(1.5, 5), m(1, 2)] }
  const v = view(s, { guesses: [m(1, 5)], off: [s.marks[1]!.id] })
  assert.equal(v.now!.toFixed(2), '1.59')
  assert.equal(v.next!.toFixed(2), ((1 + 4 + 7.5 + 2 + 5) / 17).toFixed(2))
  assert.equal(v.mismatch, false)
  assert.equal(view({ ...s, official: 1.8 }).mismatch, true)
  assert.equal(view(s, { guesses: [], off: [], final: 3 }).final, 3)
})
test('the advice agrees with a brute-force check', () => {
  const steps = [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5]
  for (let i = 0; i < 3000; i++) {
    const marks = Array.from({ length: i % 7 }, (_, n) => m(steps[(i * 7 + n * 5) % 9]!, 1 + ((i + n * 3) % 10)))
    const goal = 1 + (i % 4)
    const weight = 1 + (i % 10)
    const ok = (...add: number[]) => rounded(average([...marks, ...add.map((v) => m(v, weight))], 'marks')!) <= goal
    const got = need(marks, goal, weight)
    const good = steps.filter((v) => ok(v))
    if (good.length === steps.length) assert.equal(got.kind, 'any')
    else if (good.length) assert.deepEqual(got, { kind: 'mark', worst: good.at(-1) })
    else {
      let n = 2
      while (n <= 30 && !ok(...Array(n).fill(1))) n++
      assert.deepEqual(got, n <= 30 ? { kind: 'ones', count: n } : { kind: 'never' })
    }
  }
})
test('points needed for a target', () => {
  assert.equal(needPoints([p(10, 20)], 75, 20), 20)
  assert.equal(needPoints([p(10, 20)], 80, 20), null)
  assert.equal(needPoints([p(20, 20)], 40, 20), 0)
  assert.equal(needPoints([p(17, 20)], 80, 15), 11)
  assert.equal(needPoints([p(80, 100, 5), p(80, 100, 5)], 85, 100, 5), 95)
  assert.equal(needPoints([p(80, 100, 5), p(80, 100, 5)], 75, 100, 5), 65)
})
test('percent limits include their lower edge', () => {
  const limits = [90, 75, 50, 25] as [number, number, number, number]
  assert.deepEqual([100, 90, 89.99, 75, 50, 25, 24.9, 0].map((p) => gradeFor(p, limits)), [1, 1, 2, 2, 3, 4, 5, 5])
  assert.deepEqual([pointsFor(90, 20), pointsFor(75, 21), pointsFor(50, 7)], [18, 16, 3.5])
  for (let max = 1; max <= 60; max++) for (const l of limits) assert.ok((pointsFor(l, max) / max) * 100 >= l - 1e-6)
})
test('honours follow the 1,50 and nothing-below-two rules', () => {
  const f = (...list: number[]) => report(list.map((final, i) => ({ name: 'P' + i, final })))!
  assert.equal(f(1, 2).honours, true)
  assert.deepEqual(report([{ name: 'A', final: 1 }, { name: 'M', final: null }, { name: 'T', final: null, skip: true }])!.missing, ['M'])
  assert.equal(f(1, 1, 1, 1, 3).honours, false)
  assert.deepEqual(f(1, 1, 1, 1, 3).blockers.map((b) => b.name), ['P4'])
  assert.equal(f(1, 1, 1, 1, 3).toOnes, 0)
  assert.equal(f(2, 2, 2, 1).toOnes, 1)
  assert.equal(f(2, 2, 3).toOnes, 2)
  assert.equal(report([{ name: 'A', final: null }]), null)
  assert.equal(report([{ name: 'A', final: 1 }, { name: 'B', final: 4, skip: true }])!.average, 1)
})
test('suggests the weight the subject uses most', () => {
  assert.deepEqual(usualWeights([m(1, 5), m(1, 5), m(2, 1)]), { usual: 5, all: [1, 5] })
  assert.equal(usualWeights([]).usual, 1)
})

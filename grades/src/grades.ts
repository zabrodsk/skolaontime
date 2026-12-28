// All grade maths lives here. No network, no DOM.

export type Mark = {
  id: string
  /** What the school shows, for example "2-" or "17/20". */
  text: string
  /** Position on the 1–5 scale, or null when the mark does not count. */
  value: number | null
  points?: { got: number; max: number }
  weight: number
  day: string
  title: string
}
export type Subject = {
  id: string
  name: string
  scale: 'marks' | 'points'
  /** The average as the school reports it, on this subject's own scale. */
  official: number | null
  /** The school's own wording when its scale is unclear and we cannot compare. */
  schoolText?: string
  marks: Mark[]
}
export type Plan = {
  guesses: Mark[]
  off: string[]
  /** The mark the student expects on the report, when they override ours. */
  final?: number
  /** Leave the subject out of the report average. */
  skip?: boolean
  goal?: number
}
export const emptyPlan = (): Plan => ({ guesses: [], off: [] })

const eps = 1e-9

export function parseNumber(raw: unknown): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null
  if (typeof raw !== 'string') return null
  const text = raw.replace(/[\s %]/g, '').replace(',', '.')
  return /^-?\d+(\.\d+)?$/.test(text) ? Number(text) : null
}

/** "1" → 1, "1-" → 1.5, "2,5" → 2.5. Anything else ("N", "A", "2+") has no agreed value. */
export function markValue(raw: unknown): number | null {
  const text = String(raw ?? '').replace(/\s/g, '').replace(/[–−]/g, '-')
  const minus = /^([1-4])-$/.exec(text)
  if (minus) return Number(minus[1]) + 0.5
  const n = parseNumber(text)
  return n != null && n >= 1 && n <= 5 ? n : null
}

type Sums = { sum: number; weight: number }

export function totals(marks: Mark[], scale: Subject['scale']): Sums {
  let sum = 0
  let weight = 0
  for (const m of marks) {
    if (!(m.weight > 0)) continue
    if (scale === 'marks') {
      if (m.value == null) continue
      sum += m.value * m.weight
      weight += m.weight
    } else {
      if (!m.points || !(m.points.max > 0)) continue
      sum += m.points.got * m.weight
      weight += m.points.max * m.weight
    }
  }
  return { sum, weight }
}
const ratio = ({ sum, weight }: Sums, scale: Subject['scale']) =>
  weight > 0 ? (sum / weight) * (scale === 'points' ? 100 : 1) : null

/** 1–5 for marks, 0–100 for points. */
export const average = (marks: Mark[], scale: Subject['scale']) => ratio(totals(marks, scale), scale)

/** Below x,50 rounds to the better mark, x,50 and above to the worse one. */
export const rounded = (avg: number) => Math.min(5, Math.max(1, Math.floor(avg + 0.5 + eps)))

export function view(subject: Subject, plan: Plan = emptyPlan()) {
  const off = new Set(plan.off)
  const real = subject.marks.filter((m) => !off.has(m.id))
  const now = average(subject.marks, subject.scale)
  const counted = [...real, ...plan.guesses]
  const next = average(counted, subject.scale)
  const estimate = subject.scale === 'marks' && next != null ? rounded(next) : null
  return {
    now,
    next,
    counted,
    changed: plan.guesses.length > 0 || real.length !== subject.marks.length,
    estimate,
    final: plan.final ?? estimate,
    /** True when our result does not reproduce the average shown by the school. */
    // Schools round point averages to whole percent, so allow for that.
    mismatch:
      now != null &&
      subject.official != null &&
      Math.abs(now - subject.official) > (subject.scale === 'points' ? 0.51 : 0.0151),
  }
}

const beats = (avg: number, goal: number) => avg < goal + 0.5 - eps

export type Need =
  | { kind: 'any' }
  | { kind: 'mark'; worst: number }
  | { kind: 'ones'; count: number }
  | { kind: 'never' }

/** What it takes to finish at `goal` (a report mark) if the next marks have `weight`. */
export function need(counted: Mark[], goal: number, weight: number): Need {
  const { sum, weight: total } = totals(counted, 'marks')
  if (!(weight > 0)) return { kind: 'never' }
  const after = (value: number, count = 1) => (sum + value * weight * count) / (total + weight * count)
  if (goal >= 5 || beats(after(5), goal)) return { kind: 'any' }
  for (let worst = 4.5; worst >= 1; worst -= 0.5) if (beats(after(worst), goal)) return { kind: 'mark', worst }
  for (let count = 2; count <= 30; count++) if (beats(after(1, count), goal)) return { kind: 'ones', count }
  return { kind: 'never' }
}

/** Points needed out of `max` to finish at `goal` percent. Null when full marks are not enough. */
export function needPoints(counted: Mark[], goal: number, max: number, weight = 1): number | null {
  if (!(max > 0) || !(weight > 0)) return null
  const { sum, weight: total } = totals(counted, 'points')
  const got = ((goal / 100) * (total + max * weight) - sum) / weight
  if (got > max + eps) return null
  return Math.max(0, Math.ceil(got * 2 - eps) / 2)
}

/** Lowest percentage for marks 1 to 4. Anything below the last one is a 5. */
export type Limits = [number, number, number, number]
export const gradeFor = (percent: number, limits: Limits) => {
  const at = limits.findIndex((limit) => percent >= limit - eps)
  return at < 0 ? 5 : at + 1
}
/** Fewest points, in halves, that reach `percent`. */
export const pointsFor = (percent: number, max: number) => Math.ceil((percent / 100) * max * 2 - eps) / 2

export function report(finals: { name: string; final: number | null; skip?: boolean }[]) {
  const used = finals.filter((f): f is { name: string; final: number } => !f.skip && f.final != null)
  const missing = finals.filter((f) => !f.skip && f.final == null).map((f) => f.name)
  if (!used.length) return null
  const sum = used.reduce((n, f) => n + f.final, 0)
  const average = sum / used.length
  const blockers = used.filter((f) => f.final > 2)
  // Lowering a mark by one takes one point off the sum.
  const lifted = sum - blockers.reduce((n, f) => n + f.final - 2, 0)
  return {
    average,
    /** Counted subjects that have no report mark yet, so the result is only partial. */
    missing,
    honours: !blockers.length && average <= 1.5 + eps,
    blockers,
    /** Twos that still have to become ones once nothing is worse than a two. */
    toOnes: Math.max(0, Math.ceil(lifted - 1.5 * used.length - eps)),
  }
}

/** The weight most marks in this subject use, newest first on a tie. */
export function usualWeights(marks: Mark[]) {
  const seen = new Map<number, number>()
  for (const m of [...marks].sort((a, b) => b.day.localeCompare(a.day)))
    if (m.weight > 0) seen.set(m.weight, (seen.get(m.weight) ?? 0) + 1)
  const usual = [...seen].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 1
  return { usual, all: [...seen.keys()].sort((a, b) => a - b) }
}

export const plural = (n: number, one: string, few: string, many: string) => (n === 1 ? one : n > 1 && n < 5 ? few : many)
export const decimal = (n: number, places = 2) => n.toFixed(places).replace('.', ',')
export const short = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',')

/** Two decimals, unless rounding would hide which side of x,50 the average is on. */
export function showAverage(avg: number | null, scale: Subject['scale'] = 'marks') {
  if (avg == null) return '–'
  if (scale === 'points') return decimal(avg, 1) + ' %'
  const text = decimal(avg)
  const shown = Number(text.replace(',', '.'))
  if (rounded(shown) === rounded(avg)) return text
  return decimal(Math.floor(avg * 1000) / 1000, 3)
}

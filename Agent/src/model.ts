export type Day = string // ISO school day, interpreted in Europe/Prague
export type Moment = { day: Day; minute: number }
export type Subject = { id: string; name: string; abbr: string }
export type Student = { id: string; name: string; group: string }
export type Account = { id: string; name: string; school: string; students: Student[]; parent: boolean }
export type Term = { id: string; name: string; from: Day; to: Day }
export type Lesson = {
  id: string
  day: Day
  from: number
  to: number
  subject: Subject
  room: string
  teacher: string
  change: 'cancelled' | 'substitute' | 'changed' | ''
  detail: string
  info: string
}
export type Mark = {
  id: string
  day: Day
  edited: string
  theme: string
  teacher: string
  note: string
  text: string
  weight: number | null
  value: number | null
}
export type Course = Subject & {
  marks: Mark[]
  official: string
  scale: 'marks' | 'points' | 'percentages' | 'other'
}
export type Entry = {
  id: string
  subject: Subject
  title: string
  detail: string
  day: Day
  time?: number
  kind: 'school' | 'personal' | 'exam'
  closed: boolean
  state?: string
}
export type Attendance = {
  subject: Subject
  missed: number
  total: number
  percentage: number | null
  limit: number | null
  excused: number
  unexcused: number
  pending: number
  ignored: number
}
export type Message = {
  id: string
  title: string
  text: string
  sender: string
  day: Day
  read: boolean
  attachments: string[]
}
export type Week = { lessons: Lesson[]; exams: Entry[] }
const dayFormatter = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Prague',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
export function prague(now = new Date()): Moment {
  const part = Object.fromEntries(dayFormatter.formatToParts(now).map((p) => [p.type, p.value]))
  return {
    day: [part.year, part.month, part.day].join('-'),
    minute: Number(part.hour) * 60 + Number(part.minute),
  }
}
export function schoolDate(raw: string): Moment {
  const date = String(raw ?? '')
  if (/(?:Z|[+-]\d\d:\d\d)$/i.test(date) && Number.isFinite(Date.parse(date))) return prague(new Date(date))
  const [, day = '', h = '0', m = '0'] = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(date) ?? []
  return { day, minute: Number(h) * 60 + Number(m) }
}

export function asDate(day: Day) {
  return new Date(day + 'T12:00:00Z')
}
export function add(day: Day, n: number): Day {
  const date = asDate(day)
  date.setUTCDate(date.getUTCDate() + n)
  return date.toISOString().slice(0, 10)
}
export function monday(day: Day) {
  return add(day, -((asDate(day).getUTCDay() + 6) % 7))
}
export function clock(n: number) {
  return [Math.floor(n / 60), n % 60].map((x) => String(x).padStart(2, '0')).join(':')
}
export function parseNumber(value: unknown): number | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null
  const txt = String(value).trim().replace(',', '.')
  if (!/^-?\d+(?:\.\d+)?$/.test(txt)) return null
  const n = Number(txt)
  return Number.isFinite(n) ? n : null
}
export const average = (n: number) =>
  n.toLocaleString('cs-CZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export function folded(text: string) {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
}
export function fallbackTerm(day: Day): Term {
  const y = Number(day.slice(0, 4)),
    m = Number(day.slice(5, 7))
  const start = m >= 9 ? y : y - 1
  const first = m >= 9 || m === 1
  return {
    id: '',
    name: first ? '1. pololetí' : '2. pololetí',
    from: first ? start + '-09-01' : start + 1 + '-02-01',
    to: first ? start + 1 + '-01-31' : start + 1 + '-08-31',
  }
}
export function activeTerm(terms: Term[], day: Day) {
  return (
    terms
      .filter((x) => x.from <= day && x.to >= day)
      .sort(
        (a, b) =>
          Number(!/pololet/i.test(a.name)) - Number(!/pololet/i.test(b.name)) || b.from.localeCompare(a.from),
      )[0] ?? fallbackTerm(day)
  )
}

export function todayPlan(lessons: Lesson[], now: Moment) {
  const day = lessons.filter((l) => l.day === now.day).sort((a, b) => a.from - b.from)
  const active = day.filter((l) => l.change !== 'cancelled')
  const current = active.find((l) => l.from <= now.minute && l.to > now.minute)
  const next = active.find((l) => l.from > now.minute)
  const past = active.filter((l) => l.to <= now.minute)
  const status = current ? 'now' : next ? (past.length ? 'break' : 'before') : past.length ? 'after' : 'free'
  return { day, active, current, next, past, status }
}

export function weighted(marks: Pick<Mark, 'value' | 'weight'>[]) {
  let total = 0,
    sum = 0,
    count = 0
  for (const { value, weight } of marks) {
    if (
      value == null ||
      weight == null ||
      !Number.isFinite(value) ||
      !Number.isFinite(weight) ||
      value < 1 ||
      value > 5 ||
      weight <= 0
    )
      continue
    total += weight
    sum += value * weight
    count++
  }
  return { sum, total, count, value: total ? sum / total : null }
}
export function courseStats(course: Course) {
  const calc = weighted(course.marks)
  const official = parseNumber(course.official)
  const numeric = course.scale === 'marks'
  const displayed =
    numeric && official != null && official >= 1 && official <= 5
      ? official
      : numeric && !course.official
        ? calc.value
        : null
  const disagrees =
    official != null &&
    calc.value != null &&
    Math.abs(calc.value - official) > (/[,\.]\d$/.test(course.official) ? 0.050001 : 0.005001)
  return {
    ...calc,
    displayed,
    label: displayed != null ? average(displayed) : course.official || '–',
    simulate: numeric && calc.total > 0,
    estimate: disagrees || course.marks.some((m) => m.weight !== 0 && (m.value == null || m.weight == null)),
  }
}
export function project(stats: { sum: number; total: number }, value: number, weight: number) {
  return (stats.sum + value * weight) / (stats.total + weight)
}
export function requiredGrade(stats: { sum: number; total: number }, target: number, weight: number) {
  if (weight <= 0 || target < 1 || target > 5) return null
  const max = Math.min(5, Math.floor(((stats.total + weight) * target - stats.sum) / weight + 1e-9))
  return max < 1 ? null : max
}
export function attendanceProjection(row: Attendance, missed: number, attended: number, personal: number) {
  const limit = row.limit ?? personal
  const total = row.total + missed + attended
  const absences = row.missed + missed
  const percentage = total > 0 ? (100 * absences) / total : null
  const spare = limit >= 100 ? Infinity : Math.floor((limit * total - 100 * absences) / (100 - limit) + 1e-9)
  const needed = limit > 0 ? Math.max(0, Math.ceil((100 * absences) / limit - total - 1e-9)) : Infinity
  return { percentage, limit, spare, needed, total, absences }
}
export function overdue(e: Entry, now: Moment) {
  return !!e.day && (e.day < now.day || (e.day === now.day && e.time != null && e.time < now.minute))
}
export function orderEntries(a: Entry, b: Entry) {
  return (
    (a.day || '9999').localeCompare(b.day || '9999') ||
    (a.time ?? 1440) - (b.time ?? 1440) ||
    a.title.localeCompare(b.title, 'cs')
  )
}

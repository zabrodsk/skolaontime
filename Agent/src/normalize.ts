import {
  folded,
  parseNumber,
  schoolDate,
  type Account,
  type Attendance,
  type Course,
  type Entry,
  type Lesson,
  type Message,
  type Student,
  type Subject,
  type Term,
  type Week,
} from './model'

// Work only with fields used by the UI. Never insert school HTML into a document.
type Row = Record<string, unknown>
export function row(input: unknown): Row {
  return typeof input === 'object' && input && !Array.isArray(input) ? (input as Row) : {}
}
export const rows = (items: unknown): Row[] => (Array.isArray(items) ? items.map(row) : [])
export function str(raw: unknown) {
  return typeof raw === 'string' || typeof raw === 'number' ? String(raw).trim() : ''
}
function list(input: unknown, key: string): Row[] {
  const values = row(input)[key]
  if (!Array.isArray(values)) throw new Error('Z této části Školy Online přišla neúplná data.')
  return rows(values)
}
const entities: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  nbsp: ' ',
  quot: '"',
  apos: "'",
  ndash: '–',
  hellip: '…',
}
export function plain(raw: unknown) {
  return str(raw)
    .replace(/<(?:script|style)\b[^>]*>[\s\S]*?<\/(?:script|style)>/gi, '')
    .replace(/<\s*(?:br\b[^>]*|\/(?:p|li|div))\s*>/gi, '\n')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (source: string, name: string) => {
      if (!name.startsWith('#')) return Object.hasOwn(entities, name) ? entities[name] : source
      const code = name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1))
      return code >= 32 && code <= 0x10ffff ? String.fromCodePoint(code) : ''
    })
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
const join = (...parts: string[]) => [...new Set(parts.filter(Boolean))].join(' · ')
const teacherName = (t: Row) =>
  str(t.displayName) ||
  [str(t.firstName || t.name), str(t.lastName || t.surname)].filter(Boolean).join(' ') ||
  str(t.abbrev)

export function subject(raw: unknown, fallback = 'Bez předmětu'): Subject {
  const s = row(raw)
  const name = str(s.name) || str(s.abbrev) || fallback
  return { id: str(s.id) || name, name, abbr: str(s.abbrev) || name.slice(0, 3) }
}
export function normalizeAccount(input: unknown): Account {
  const u = row(input)
  const parent = str(u.userType).toLowerCase() === 'parent'
  if (!parent && str(u.userType).toLowerCase() !== 'student')
    throw new Error('Použij žákovský nebo rodičovský účet Školy Online.')
  const name = str(u.fullName) || str(u.firstName)
  const students: Student[] = parent
    ? rows(u.children).map((c) => ({
        id: str(c.id),
        name: str(c.displayName) || [str(c.firstName), str(c.lastName)].filter(Boolean).join(' '),
        group: str(c.className),
      }))
    : [{ id: str(u.personID || u.personId), name, group: str(row(u.class).name) }]
  if (!students.length || !students.every((s) => s.id && s.name))
    throw new Error('U tohoto účtu chybí údaje o žákovi.')
  return {
    id: str(u.userUID) || str(u.personID || u.personId),
    school: str(u.schoolOrganizationName),
    name,
    parent,
    students,
  }
}
export function normalizeTerms(input: unknown): Term[] {
  return rows(row(input).semester)
    .map((t) => ({
      id: str(t.id),
      name: str(t.name),
      from: schoolDate(str(t.dateFrom)).day,
      to: schoolDate(str(t.dateTo)).day,
    }))
    .filter((t) => t.id && t.name && t.from && t.to)
    .sort((a, b) => a.from.localeCompare(b.from))
}

export function normalizeGrades(input: unknown): Course[] {
  return list(input, 'subjects')
    .map((c) => {
      const s = subject(c.subject)
      const type = str(c.averageTextType).toLowerCase()
      const marks = rows(c.marks)
      const teachers = new Map(rows(c.teachers).map((t) => [str(t.id), teacherName(t)]))
      const scale: Course['scale'] =
        type === 'points' || type === 'percentages' || type === 'marks'
          ? type
          : !type && marks.every((m) => !m.isPoints && !m.isPercents)
            ? 'marks'
            : 'other'
      return {
        ...s,
        scale,
        official: str(c.averageText),
        marks: marks
          .map((m, i) => {
            const raw = str(m.markText)
            const text =
              m.isPercents && raw && !raw.includes('%')
                ? raw + ' %'
                : m.isPoints && raw && m.maxPoints != null && !raw.includes('/')
                  ? raw + '/' + str(m.maxPoints)
                  : raw || str(m.calculatedMarkText) || 'Slovně'
            const parsed = parseNumber(m.valueToAverage)
            const fallback = m.isPoints || m.isPercents ? null : parseNumber(raw)
            const num = parsed ?? (str(m.valueToAverage) ? null : fallback)
            const value = scale === 'marks' && num != null && num >= 1 && num <= 5 ? num : null
            return {
              id: str(m.id) || s.id + '-' + i,
              day: schoolDate(str(m.markDate)).day,
              edited: str(m.editDate) || str(m.markDate),
              theme: plain(m.theme) || plain(m.type) || 'Hodnocení',
              teacher: teachers.get(str(m.teacherId)) || '',
              note: [plain(m.verbalEvaluation), plain(m.comment), plain(m.typeNote)]
                .filter(Boolean)
                .join('\n'),
              text,
              weight: parseNumber(m.weight),
              value,
            }
          })
          .sort((a, b) => b.day.localeCompare(a.day) || b.edited.localeCompare(a.edited)),
      }
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'cs'))
}
function classifyChange(h: Row): Pick<Lesson, 'change' | 'detail'> {
  const type = row(h.hourType),
    kind = row(h.hourKind)
  const detail = join(str(type.displayName), str(type.description), str(kind.name))
  const text = folded(join(detail, str(h.title), str(kind.description), str(type.id)))
  const change = /odpad|zrusen|cancel|nevyucuje|bez vyuky/.test(text)
    ? 'cancelled'
    : /supl|substitu|zastup/.test(text)
      ? 'substitute'
      : /zmen|presun|premist|change/.test(text)
        ? 'changed'
        : ''
  return { change, detail }
}
export function normalizeWeek(input: unknown): Week {
  const lessons: Lesson[] = [],
    exams: Entry[] = []
  for (const d of list(input, 'days')) {
    const day = schoolDate(str(d.date)).day
    if (!day) continue
    const info = rows(d.teachingInformations)
    for (const [i, h] of rows(d.schedules).entries()) {
      if (!h.beginTime || !h.endTime) continue
      const from = schoolDate(str(h.beginTime)).minute
      const end = schoolDate(str(h.endTime)).minute
      const sub = subject(h.subject, plain(h.title) || str(row(h.hourKind).name) || 'Školní akce')
      const notes = info
        .filter(
          (t) =>
            str(t.lessonId) &&
            str(t.lessonId) === str(h.lessonIdFrom) &&
            (!t.subject || str(row(t.subject).id) === sub.id),
        )
        .map((t) => plain(t.information))
      lessons.push({
        id: [day, str(h.scheduledHourId) || i, h.scheduledHourOrder ?? i].join('/'),
        day,
        from,
        to: end === 0 && from > 0 ? 1440 : end,
        subject: sub,
        room:
          join(...rows(h.rooms).map((r) => str(r.abbrev) || str(r.name))) ||
          (h.onLineMeeting ? 'Online' : ''),
        teacher: join(...rows(h.teachers).map(teacherName)),
        ...classifyChange(h),
        info: [plain(h.title) !== sub.name ? plain(h.title) : '', plain(h.description), ...notes]
          .filter(Boolean)
          .join('\n'),
      })
    }
    for (const [i, e] of rows(d.evaluations).entries()) {
      if (e.entred || str(e.valueToDisplay)) continue
      const lesson = rows(d.schedules).find(
        (h) =>
          (e.scheduledHourId && h.scheduledHourId === e.scheduledHourId) ||
          (e.lessonId && h.lessonIdFrom === e.lessonId),
      )
      if (lesson && classifyChange(lesson).change === 'cancelled') continue
      exams.push({
        id: 'exam-' + (str(e.evaluationId) || day + '-' + i),
        title: plain(e.theme) || str(row(e.type).name) || 'Písemka',
        day,
        time: lesson ? schoolDate(str(lesson.beginTime)).minute : undefined,
        subject: subject(lesson?.subject, str(e.subjectName) || 'Zkoušení'),
        detail: plain(e.comment),
        kind: 'exam',
        closed: false,
      })
    }
  }
  lessons.sort((a, b) => a.day.localeCompare(b.day) || a.from - b.from)
  return { lessons, exams }
}
const statusText: Record<string, string> = {
  awaitingElaboration: 'Zadáno',
  waitingForEvaluation: 'Odevzdáno',
  fulfilled: 'Splněno',
  notFulfilled: 'Nesplněno',
  evaluated: 'Ohodnoceno',
  afterTheDeadline: 'Po termínu',
  returned: 'Vráceno',
  done: 'Hotovo',
}
export function normalizeTasks(input: unknown): Entry[] {
  return list(input, 'homeworks')
    .filter((t) => t.stateHomeWork !== 'canceled')
    .map((t) => {
      const date = schoolDate(str(t.dateEndStudent) || str(t.dateEnd))
      const status = str(t.stateHomeWork)
      const attachments = rows(t.attachments)
        .map((a) => str(a.nameUser) || str(a.name))
        .filter(Boolean)
      const closed =
        status === 'returned'
          ? false
          : !!(
              t.done ||
              t.doneTeacher ||
              t.closed ||
              ['fulfilled', 'evaluated', 'done', 'waitingForEvaluation'].includes(status)
            )
      return {
        id: 'hw-' + str(t.id),
        subject: subject(t.subject),
        title: plain(t.name) || 'Domácí úkol',
        detail: [
          plain(t.content),
          plain(t.reasonReturn),
          ...attachments.map((s) => 'Příloha ve Škole Online · ' + s),
        ]
          .filter(Boolean)
          .join('\n'),
        day: date.day,
        time: date.minute || undefined,
        kind: 'school',
        closed,
        state: statusText[status] || '',
      }
    })
}
export function normalizeAttendance(input: unknown): Attendance[] {
  return list(input, 'subjects')
    .map((r) => {
      const total = parseNumber(r.numberOfHours),
        missed = parseNumber(r.absenceAll)
      if (total == null || missed == null || total < 0 || missed < 0)
        throw new Error('Škola neuvedla počty hodin pro výpočet absence.')
      const raw = parseNumber(r.allowedAbsencePercentage)
      return {
        subject: subject(r.subject),
        total,
        missed,
        percentage: total ? (parseNumber(r.absenceAllPercentage) ?? (100 * missed) / total) : null,
        limit: raw != null && raw >= 0 && raw <= 100 ? raw : null,
        excused: Number(r.numberOfExcused) || 0,
        unexcused: Number(r.numberOfUnexcused) || 0,
        pending: (Number(r.numberOfUnevaluated) || 0) + (Number(r.numberOfUnevaluatedWithApology) || 0),
        ignored: Number(r.numberOfNotCounted) || 0,
      }
    })
    .sort((a, b) => (b.percentage ?? -1) - (a.percentage ?? -1))
}
export function normalizeMail(input: unknown): Message[] {
  return list(input, 'messages').map((m) => ({
    id: str(m.id),
    title: plain(m.title) || 'Bez předmětu',
    text: plain(m.text),
    day: schoolDate(str(m.sentDate)).day,
    sender: str(row(m.sender).name) || 'Škola',
    read: !!m.read,
    attachments: rows(m.attachments)
      .map((a) => str(a.nameUser) || str(a.name))
      .filter(Boolean),
  }))
}

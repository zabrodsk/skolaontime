// Talks to the school systems directly from the browser. There is no server of ours in between.
import { average, markValue, parseNumber, type Mark, type Subject } from './grades.ts'

export type Token = { access: string; refresh: string; expires: number }
export type Student = { id: string; name: string; group: string }
export type Link =
  | { system: 'bakalari'; base: string; school: string; user: string; token: Token }
  | { system: 'skolaonline'; student: Student; school: string; token: Token }
export type Imported = { who: string; group: string; subjects: Subject[] }

export class Notice extends Error {}
export class Expired extends Notice {}
class Unauthorized extends Error {}

const solBase = 'https://aplikace.skolaonline.cz/solapi'
type Row = Record<string, unknown>
const row = (x: unknown): Row => (typeof x === 'object' && x && !Array.isArray(x) ? (x as Row) : {})
const rows = (x: unknown): Row[] => (Array.isArray(x) ? x.map(row) : [])
const str = (x: unknown) => (typeof x === 'string' || typeof x === 'number' ? String(x).trim() : '')
const plain = (x: unknown) =>
  str(x)
    .replace(/<[a-z/!][^>]*>/gi, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()
const day = (x: unknown) => /^\d{4}-\d\d-\d\d/.exec(str(x))?.[0] ?? ''

async function contact(url: string, options: RequestInit) {
  let response: Response
  try {
    response = await fetch(url, {
      ...options,
      // A redirect could carry the password somewhere the student did not choose.
      redirect: 'error',
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(20000),
    })
  } catch {
    throw new Notice(
      navigator.onLine === false
        ? 'Jsi bez internetu. Připoj se a zkus to znovu.'
        : 'Server školy neodpovídá, nebo načítání z prohlížeče nepovoluje. Zkus to za chvíli, nebo známky zadej ručně.',
    )
  }
  if (response.status === 429) throw new Notice('Škola teď dostává moc požadavků. Počkej pár minut a zkus to znovu.')
  if (response.status >= 500) throw new Notice('Server školy hlásí chybu. Zkus to za chvíli znovu.')
  return response
}
async function json(response: Response): Promise<unknown> {
  try {
    return await response.json()
  } catch {
    throw new Notice('Server školy poslal odpověď, které nerozumíme. Zkontroluj adresu školy.')
  }
}

type Grant = { username: string; password: string } | { refresh_token: string }
async function grant(url: string, client: string, scope: string, values: Grant): Promise<Token & { user: string }> {
  const login = 'username' in values
  const body = new URLSearchParams({
    client_id: client,
    grant_type: login ? 'password' : 'refresh_token',
    ...values,
  })
  if (login && scope) body.set('scope', scope)
  const response = await contact(url, { method: 'POST', headers: { Accept: 'application/json' }, body })
  if (response.status === 404) throw new Notice('Na téhle adrese Bakaláře nevidíme. Zkontroluj adresu školy.')
  const data = row(await json(response))
  const access = str(data.access_token)
  if (!response.ok || !access) {
    if (!login) throw new Expired('Přihlášení vypršelo. Přihlas se znovu a známky se doplní.')
    if (str(data.error) === 'invalid_grant')
      throw new Notice('Jméno nebo heslo nesedí. Zkus stejné údaje jako na webu školy.')
    throw new Notice('Škola přihlášení odmítla. Pokud se přihlašuješ přes Microsoft nebo Google, zadej známky ručně.')
  }
  const seconds = Number(data.expires_in)
  return {
    access,
    refresh: str(data.refresh_token) || ('refresh_token' in values ? values.refresh_token : ''),
    expires: Date.now() + 1000 * (seconds > 0 ? seconds : 600),
    user: str(data['bak:UserId']),
  }
}
const bakaGrant = (base: string, values: Grant) => grant(base + '/api/login', 'ANDR', '', values)
const solGrant = (values: Grant) =>
  grant(solBase + '/api/connect/token', 'test_client', 'openid offline_access profile sol_api', values)

async function get(url: string, access: string, headers: Record<string, string> = {}) {
  const response = await contact(url, {
    headers: { Accept: 'application/json', Authorization: 'Bearer ' + access, ...headers },
  })
  if (response.status === 401) throw new Unauthorized()
  if (response.status === 403) throw new Notice('Škola u tohoto účtu známky nezpřístupnila.')
  if (!response.ok) throw new Notice('Známky se nepodařilo načíst. Zkus to za chvíli znovu.')
  return json(response)
}

/** Accepts whatever a student copies from the address bar. HTTPS only. */
export function schoolBase(input: string): string | null {
  const text = input.trim()
  if (!text) return null
  let url: URL
  try {
    url = new URL(/^[a-z][a-z\d+.-]*:/i.test(text) ? text : 'https://' + text)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || url.username || url.password || !url.hostname.includes('.')) return null
  const path = url.pathname.replace(/\/(login|next|dashboard|api|default\.aspx)(\/.*)?$/i, '').replace(/\/+$/, '')
  return url.origin + path
}

// ---- Bakaláři

export function bakalariSubjects(input: unknown): Subject[] {
  const list = row(input).Subjects
  if (!Array.isArray(list)) throw new Notice('Škola poslala neúplná data. Zkus to za chvíli znovu.')
  return rows(list).map((s, i) => {
    const info = row(s.Subject)
    const id = str(info.Id) || 'p' + i
    const marks = rows(s.Marks).map((m, n): Mark => {
      const raw = str(m.MarkText)
      const max = parseNumber(m.MaxPoints)
      const got = parseNumber(str(m.PointsText) || raw)
      const isPoints = m.IsPoints === true
      const points = isPoints
        ? got != null && max != null && max > 0
          ? { got, max }
          : undefined
        : raw.endsWith('%') && parseNumber(raw) != null
          ? { got: parseNumber(raw)!, max: 100 }
          : undefined
      const calculated = markValue(m.CalculatedMarkText)
      return {
        id: str(m.Id) || id + '-' + n,
        text: isPoints && points ? `${raw || str(m.PointsText)}/${max}` : raw || str(m.CalculatedMarkText) || '?',
        value: isPoints || points ? calculated : (markValue(raw) ?? calculated),
        points,
        weight: parseNumber(m.Weight) ?? 1,
        day: day(m.MarkDate),
        title: plain(m.Caption) || plain(m.Theme) || plain(m.TypeNote) || 'Známka',
      }
    })
    return settle(id, str(info.Name) || str(info.Abbrev) || 'Předmět', str(s.AverageText), marks)
  })
}

// ---- Škola Online

export function skolaOnlineSubjects(input: unknown): Subject[] {
  const list = row(input).subjects
  if (!Array.isArray(list)) throw new Notice('Škola poslala neúplná data. Zkus to za chvíli znovu.')
  return rows(list).map((s, i) => {
    const info = row(s.subject)
    const type = str(s.averageTextType).toLowerCase()
    const id = str(info.id) || 'p' + i
    const marks = rows(s.marks).map((m, n): Mark => {
      const raw = str(m.markText)
      const isPoints = m.isPoints === true
      const isPercents = m.isPercents === true
      const max = isPercents ? 100 : parseNumber(m.maxPoints)
      const got = parseNumber(raw)
      const points = (isPoints || isPercents) && got != null && max != null && max > 0 ? { got, max } : undefined
      // An explicit but unreadable value means the school does not average this mark.
      const counted = str(m.valueToAverage)
      const calculated = markValue(m.calculatedMarkText)
      const value = !counted
        ? isPoints || isPercents
          ? calculated
          : markValue(raw)
        : points && parseNumber(counted) === got
          ? // Raw points, unless this subject is averaged in marks and 3 of 5 points really is a three.
            type === 'marks'
            ? (calculated ?? markValue(counted))
            : null
          : markValue(counted)
      return {
        id: str(m.id) || id + '-' + n,
        text: isPoints && points ? `${raw}/${max}` : isPercents && raw && !raw.includes('%') ? raw + ' %' : raw || str(m.calculatedMarkText) || '?',
        value,
        points,
        weight: parseNumber(m.weight) ?? 1,
        day: day(m.markDate),
        title: plain(m.theme) || plain(m.type) || 'Známka',
      }
    })
    return settle(id, str(info.name) || str(info.abbrev) || 'Předmět', str(s.averageText), marks, type)
  })
}

/** Decides which scale a subject uses and puts the school's average on it. */
function settle(id: string, name: string, averageText: string, marks: Mark[], type = ''): Subject {
  marks.sort((a, b) => a.day.localeCompare(b.day))
  const shown = parseNumber(averageText)
  const inMarks = average(marks, 'marks')
  const inPoints = average(marks, 'points')
  // Bakaláři write point averages as a ratio: 0,85 is 85 %, and 1,05 is 105 % with bonus points.
  const percent = shown == null ? null : type || averageText.includes('%') ? shown : shown * 100

  let scale: Subject['scale'] = 'marks'
  if (inPoints != null && (type === 'points' || type === 'percentages' || inMarks == null)) scale = 'points'
  else if (inPoints != null && inMarks != null && !type) {
    const count = (test: (m: Mark) => boolean) => marks.filter(test).length
    const mostlyPoints = count((m) => !!m.points) * 2 > marks.length
    // Both readings are possible, so trust the one that reproduces the school's average.
    const offMarks = shown == null ? 0 : Math.abs(inMarks - shown)
    const offPoints = percent == null ? 0 : Math.abs(inPoints - percent) / 100
    if (shown == null) scale = count((m) => m.value != null) * 2 >= marks.length ? 'marks' : 'points'
    else if (Math.abs(offMarks - offPoints) < 0.011) scale = mostlyPoints ? 'points' : 'marks'
    else scale = offPoints < offMarks ? 'points' : 'marks'
  }

  if (scale === 'marks')
    return { id, name, scale, official: shown != null && shown >= 1 && shown <= 5 ? shown : null, marks }
  // The API does not say what unit a Škola Online point average has, so show it without comparing.
  if (type === 'points' && !averageText.includes('%'))
    return { id, name, scale, official: null, schoolText: averageText || undefined, marks }
  return { id, name, scale, official: percent, marks }
}

type Term = { id: string; from: string; to: string }
export function currentTerm(input: unknown, today: string): Term | null {
  const terms = rows(row(input).semester)
    .map((t) => ({ id: str(t.id), from: day(t.dateFrom), to: day(t.dateTo) }))
    .filter((t) => t.id && t.from && t.to)
    .sort((a, b) => a.from.localeCompare(b.from))
  return (
    terms.find((t) => t.from <= today && today <= t.to) ?? terms.filter((t) => t.from <= today).at(-1) ?? terms[0] ?? null
  )
}
const localDay = () => {
  const d = new Date()
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-')
}
const solHeaders = { 'app-lang': 'cs' }
const byName = (list: Subject[]) => list.sort((a, b) => a.name.localeCompare(b.name, 'cs'))

export async function signInBakalari(base: string, school: string, username: string, password: string): Promise<Link> {
  const { user, ...token } = await bakaGrant(base, { username, password })
  return { system: 'bakalari', base, school, user, token }
}
export async function signInSkolaOnline(username: string, password: string) {
  const { user: _, ...token } = await solGrant({ username, password })
  let info: Row
  try {
    info = row(await get(solBase + '/api/v1/user', token.access, solHeaders))
  } catch (e) {
    if (e instanceof Unauthorized) throw new Notice('Škola Online přihlášení nepotvrdila. Zkus to znovu.')
    throw e
  }
  const type = str(info.userType).toLowerCase()
  if (type !== 'student' && type !== 'parent') throw new Notice('Použij žákovský nebo rodičovský účet.')
  const students: Student[] = (
    type === 'parent'
      ? rows(info.children).map((c) => ({
          id: str(c.id),
          name: str(c.displayName) || [str(c.firstName), str(c.lastName)].filter(Boolean).join(' '),
          group: str(c.className),
        }))
      : [
          {
            id: str(info.personID || info.personId),
            name: str(info.fullName) || str(info.firstName),
            group: str(row(info.class).name),
          },
        ]
  ).filter((s) => s.id && !/^\.{1,2}$/.test(s.id))
  if (!students.length) throw new Notice('U tohoto účtu jsme nenašli žádného žáka.')
  return { token, students, school: str(info.schoolOrganizationName) }
}

async function read(link: Link, access: string): Promise<Imported> {
  if (link.system === 'bakalari') {
    const [marks, user] = await Promise.all([
      get(link.base + '/api/3/marks', access),
      // The name is a nicety. Grades should load even when this module is off.
      get(link.base + '/api/3/user', access).catch(() => ({})),
    ])
    const info = row(user)
    const group = str(row(info.Class).Abbrev) || str(row(info.Class).Name)
    return { who: str(info.FullName).replace(/,[^,]*$/, ''), group, subjects: byName(bakalariSubjects(marks)) }
  }
  const id = encodeURIComponent(link.student.id)
  const today = localDay()
  const lists = await get(`${solBase}/api/v1/marks/codeLists?studentId=${id}`, access, solHeaders).catch((e) => {
    if (e instanceof Unauthorized) throw e
    return {}
  })
  const term = currentTerm(lists, today)
  const year = Number(today.slice(0, 4)) - (today.slice(5) < '09-01' ? 1 : 0)
  const second = today.slice(5) >= '02-01' && today.slice(5) < '09-01'
  const range: Record<string, string> = term
    ? { SemesterId: term.id }
    : second
      ? { DateFrom: `${year + 1}-02-01T00:00:00`, DateTo: `${year + 1}-08-31T23:59:59` }
      : { DateFrom: `${year}-09-01T00:00:00`, DateTo: `${year + 1}-01-31T23:59:59` }
  const marks = await get(
    `${solBase}/api/v1/students/${id}/marks/bySubject?${new URLSearchParams(range)}`,
    access,
    solHeaders,
  )
  return { who: link.student.name, group: link.student.group, subjects: byName(skolaOnlineSubjects(marks)) }
}

const renew = async (link: Link): Promise<Token> => {
  if (!link.token.refresh) throw new Expired('Přihlášení vypršelo. Přihlas se znovu a známky se doplní.')
  const values = { refresh_token: link.token.refresh }
  const { user: _, ...token } = await (link.system === 'bakalari' ? bakaGrant(link.base, values) : solGrant(values))
  return token
}

/**
 * Loads grades, renewing the login when needed. `keep` runs as soon as a new token arrives,
 * because the school invalidates the old one even if the grades then fail to load.
 */
export async function load(link: Link, keep: (link: Link) => void): Promise<Imported> {
  let current = link
  const refresh = async () => {
    current = { ...current, token: await renew(current) }
    keep(current)
  }
  if (current.token.expires < Date.now() + 30000) await refresh()
  try {
    return await read(current, current.token.access)
  } catch (e) {
    if (!(e instanceof Unauthorized)) throw e
  }
  await refresh()
  try {
    return await read(current, current.token.access)
  } catch (e) {
    if (e instanceof Unauthorized) throw new Expired('Přihlášení vypršelo. Přihlas se znovu a známky se doplní.')
    throw e
  }
}

// ---- School search

export type School = { name: string; town: string; base: string; key: string }
export const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
export function toSchools(input: unknown): School[] {
  if (!Array.isArray(input)) return []
  return input.flatMap((item) => {
    if (!Array.isArray(item)) return []
    const [name, town, base] = item.map(str)
    return name && base?.startsWith('https://')
      ? [{ name, town: town ?? '', base, key: fold(`${name} ${town} ${base.slice(8)}`) }]
      : []
  })
}
export function findSchools(list: School[], query: string, limit = 8): School[] {
  const words = fold(query).split(/[\s,.]+/).filter(Boolean)
  if (!words.length) return []
  const hits: [number, School][] = []
  for (const s of list) {
    let score = 0
    for (const w of words) {
      const at = s.key.indexOf(w)
      if (at < 0) {
        score = -1
        break
      }
      score += at === 0 || /[^a-z0-9]/.test(s.key[at - 1]!) ? 2 : 0
    }
    if (score >= 0) hits.push([score + (fold(s.town) === words.join(' ') ? 3 : 0), s])
  }
  return hits
    .sort((a, b) => b[0] - a[0])
    .slice(0, limit)
    .map((h) => h[1])
}

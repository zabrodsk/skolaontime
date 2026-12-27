import { createHash } from 'node:crypto'
import { activeTerm, add, monday, prague, schoolDate, type Day, type Moment, type Term } from './model'
import {
  normalizeAccount,
  normalizeAttendance,
  normalizeGrades,
  normalizeMail,
  normalizeTasks,
  normalizeTerms,
  normalizeWeek,
  row,
  str,
} from './normalize'
import demoData from '../../Shared/Demo.json' with { type: 'json' }

export const base = 'https://aplikace.skolaonline.cz/solapi'
export class Notice extends Error {}
export const safeMessage = (e: unknown) =>
  e instanceof Notice
    ? e.message
    : 'This request could not be completed. Check the school connection and try again.'
export type Token = { access: string; refresh?: string; expires: number }
export type Link = { scope: string; student: string; token: Token; messages: boolean }
export type Transport = typeof fetch
export const digest = (data: unknown) => createHash('sha256').update(JSON.stringify(data)).digest('hex')
export function accountScope(account: string, student: string, messages: boolean) {
  return digest([account, student, messages])
}
export type Vault = {
  read: () => Promise<Link | null>
  write: (link: Link | null) => Promise<void>
  lock: <T>(fn: () => Promise<T>) => Promise<T>
}
const disconnected = () =>
  new Notice(
    'Sign in locally via option 1 in SkolaOnTime Agent.command. Never put school credentials in a chat or tool call.',
  )
const expired = () => new Notice('School login expired. Sign in again via option 1 in SkolaOnTime Agent.command.')
async function contact(url: URL, options: RequestInit, send: Transport) {
  try {
    return await send(url, {
      ...options,
      redirect: 'error',
      signal: AbortSignal.timeout(20000),
      credentials: 'omit',
      cache: 'no-store',
    })
  } catch {
    throw new Notice('Škola Online is unavailable. Try again later.')
  }
}
async function json(response: Response) {
  try {
    return (await response.json()) as unknown
  } catch {
    throw new Notice('Škola Online returned an unexpected response.')
  }
}
export async function grant(
  values: { username: string; password: string } | { refresh_token: string },
  send: Transport = fetch,
): Promise<Token> {
  const login = 'username' in values
  const body = new URLSearchParams({
    client_id: 'test_client',
    grant_type: login ? 'password' : 'refresh_token',
    ...values,
  })
  if (login) body.set('scope', 'openid offline_access profile sol_api')
  const result = await contact(
    new URL(base + '/api/connect/token'),
    { method: 'POST', headers: { Accept: 'application/json' }, body },
    send,
  )
  if (result.status === 429) throw new Notice('School rate limit. Retry later.')
  if (result.status >= 500) throw new Notice('School sign-in is unavailable.')
  const record = row(await json(result))
  if (['unauthorized_client', 'invalid_client', 'invalid_scope'].includes(str(record.error)))
    throw new Notice('Škola Online did not accept this application.')
  if (!result.ok || !str(record.access_token))
    throw login ? new Notice('Škola Online did not accept the sign-in.') : expired()
  return {
    access: str(record.access_token),
    refresh: str(record.refresh_token) || (!login ? values.refresh_token : undefined),
    expires: Date.now() + 1000 * (Number(record.expires_in) || 1800),
  }
}
type Params = Record<string, string>
const pages = (n: number): Params => ({ 'Pagination.PageNumber': String(n), 'Pagination.PageSize': '50' })
const dateRange = (start: Day, end: Day): Params => ({
  DateFrom: start + 'T00:00:00',
  DateTo: end + 'T23:59:59',
})
async function get(path: string, params: Params, access: string, send: Transport) {
  const url = new URL(base + '/api/v1/' + path)
  url.search = new URLSearchParams(params).toString()
  const response = await contact(
    url,
    {
      method: 'GET',
      headers: { 'app-lang': 'cs', Accept: 'application/json', Authorization: 'Bearer ' + access },
    },
    send,
  )
  if (response.status === 401) throw new Unauthorized()
  if (response.status === 403)
    throw new ModuleUnavailable('This school module is unavailable for this account.')
  if (response.status === 429) throw new Notice('School rate limit. Retry later.')
  if (!response.ok) throw new Notice('Škola Online could not load this section.')
  return json(response)
}
class Unauthorized extends Error {}
class ModuleUnavailable extends Notice {}
export async function login(username: string, password: string, send: Transport = fetch) {
  const token = await grant({ username, password }, send)
  const info = await get('user', {}, token.access, send)
  try {
    const account = normalizeAccount(info)
    return { token, account }
  } catch {
    throw new Notice('Use a Škola Online student or parent account with at least one available student.')
  }
}

export type Section = 'grades' | 'attendance' | 'homework' | 'timetable' | 'messages' | 'periods'
export type Reader = {
  mode: 'demo' | 'live'
  scope: string
  messages: boolean
  now: () => Moment
  read: (section: Section, options?: { day?: Day; page?: number; term?: Term }) => Promise<unknown>
}
export function sample(data: typeof demoData = demoData): Reader {
  return {
    mode: 'demo',
    scope: 'demo',
    messages: true,
    now: () => schoolDate(data.now),
    async read(section, options = {}) {
      const map = {
        grades: data.grades,
        homework: data.tasks,
        timetable: data.schedule,
        messages: data.messages,
        attendance: data.attendance,
        periods: data.terms,
      }
      if (section === 'timetable' && options.day && monday(options.day) !== monday(schoolDate(data.now).day))
        return { days: [] }
      if ((options.page ?? 1) > 1) return { messages: [], homeworks: [] }
      return structuredClone(map[section])
    },
  }
}
export function connected(link: Link, vault: Vault, send: Transport = fetch): Reader {
  // IDs are chosen once by the account owner from /user, never accepted as tool arguments.
  if (!link.student || /^\.{1,2}$/.test(link.student)) throw disconnected()
  const id = link.student
  const student = 'students/' + encodeURIComponent(id) + '/'
  let renewal: Promise<Token> | undefined
  async function current(rejected?: string): Promise<Token> {
    const item = await vault.read()
    if (!item || item.scope !== link.scope || item.student !== id || item.messages !== link.messages)
      throw disconnected()
    if (item.token.access !== rejected && item.token.expires > Date.now() + 60000) return item.token
    if (!renewal)
      renewal = vault
        .lock(async () => {
          const record = await vault.read()
          if (
            !record ||
            record.scope !== link.scope ||
            record.student !== id ||
            record.messages !== link.messages
          )
            throw disconnected()
          if (record.token.access !== rejected && record.token.expires > Date.now() + 60000)
            return record.token
          if (!record.token.refresh) throw expired()
          const fresh = await grant({ refresh_token: record.token.refresh }, send)
          await vault.write({ ...record, token: fresh })
          return fresh
        })
        .finally(() => {
          renewal = undefined
        })
    return renewal
  }
  async function request(path: string, params: Params) {
    const first = await current()
    // Drop late responses if the user signed out, switched students or disabled inbox access.
    async function readSelected(token: Token) {
      const data = await get(path, params, token.access, send)
      const owner = await vault.read()
      if (!owner || owner.scope !== link.scope || owner.student !== id || owner.messages !== link.messages)
        throw disconnected()
      return data
    }
    try {
      return await readSelected(first)
    } catch (e) {
      if (!(e instanceof Unauthorized)) throw e
      const fresh = await current(first.access)
      try {
        return await readSelected(fresh)
      } catch (err) {
        if (err instanceof Unauthorized) throw expired()
        throw err
      }
    }
  }
  return {
    mode: 'live',
    scope: link.scope,
    messages: link.messages,
    now: () => prague(),
    async read(section, options = {}) {
      const start = monday(options.day ?? prague().day)
      const page = options.page ?? 1
      const term = options.term ?? activeTerm([], prague().day)
      switch (section) {
        case 'periods':
          return request('marks/codeLists', { studentId: id })
        case 'grades':
          return request(
            student + 'marks/bySubject',
            term.id ? { SemesterId: term.id } : dateRange(term.from, term.to),
          )
        case 'timetable':
          return request('timeTable', { StudentId: id, ...dateRange(start, add(start, 6)) })
        case 'homework':
          return request(student + 'homeworks', { Filter: 'all', ...pages(page) })
        case 'attendance':
          return request('absences/inSubject', {
            studentId: id,
            ...dateRange(term.from, prague().day < term.to ? prague().day : term.to),
          })
        case 'messages':
          if (!link.messages)
            throw new Notice(
              'Inbox access is off. Only the owner can enable it via option 1 in SkolaOnTime Agent.command.',
            )
          return request('messages/received', pages(page))
      }
    },
  }
}
export class School {
  constructor(readonly reader: Reader) {}
  get now() {
    return this.reader.now()
  }
  async term() {
    let terms: Term[]
    try {
      terms = normalizeTerms(await this.reader.read('periods'))
    } catch (e) {
      if (!(e instanceof ModuleUnavailable)) throw e
      terms = []
    }
    return activeTerm(terms, this.now.day)
  }
  async week(day = this.now.day) {
    return normalizeWeek(await this.reader.read('timetable', { day }))
  }
  async grades(term?: Term) {
    return normalizeGrades(await this.reader.read('grades', { term: term ?? (await this.term()) }))
  }
  async absences(term?: Term) {
    return normalizeAttendance(await this.reader.read('attendance', { term: term ?? (await this.term()) }))
  }
  async tasks(page = 1) {
    return normalizeTasks(await this.reader.read('homework', { page }))
  }
  async mail(page = 1) {
    if (!this.reader.messages) throw new Notice('Account inbox is disabled.')
    return normalizeMail(await this.reader.read('messages', { page }))
  }
}
export async function openSchool(vault: Vault) {
  const link = await vault.read()
  if (!link) throw disconnected()
  return new School(connected(link, vault))
}

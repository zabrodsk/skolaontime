import { useCallback, useEffect, useRef, useState } from 'preact/hooks'
import { emptyPlan, type Plan, type Subject } from './grades.ts'
import { Expired, load, Notice, type Link } from './schools.ts'

export type Data = {
  source: 'bakalari' | 'skolaonline' | 'manual'
  who: string
  group: string
  school: string
  updated: number
  subjects: Subject[]
}
type Saved = { v: 1; remember: boolean; link: Link | null; data: Data; plans: Record<string, Plan>; fresh: string[] }

// A remembered login and hand-typed grades have separate records, so an import never replaces typed grades.
// A login that is not remembered stays in memory only: browsers bring sessionStorage back with a reopened tab.
const keys = { school: 'znamky-skola-v1', manual: 'znamky-rucne-v1' }
const slot = (s: Saved) =>
  s.data.source === 'manual' ? keys.manual : s.remember ? keys.school : null

/** The record, null when there is none, or undefined when the browser blocks storage. */
function read(key: string): Saved | null | undefined {
  let raw: string | null
  try {
    raw = localStorage.getItem(key)
  } catch {
    return undefined
  }
  try {
    const s = JSON.parse(raw ?? 'null') as Saved | null
    const sound =
      s?.v === 1 &&
      Array.isArray(s.fresh) &&
      typeof s.plans === 'object' &&
      s.data?.subjects.every((x) => x.id && typeof x.name === 'string' && Array.isArray(x.marks)) &&
      (key === keys.manual ? s.data.source === 'manual' : !!s.link?.token)
    return sound ? s : null
  } catch {
    return null
  }
}
function write(key: string, saved: Saved | null) {
  try {
    if (saved) localStorage.setItem(key, JSON.stringify(saved))
    else localStorage.removeItem(key)
  } catch {
    // The page still works for this visit.
  }
}
const same = (a: Link | null, b: Link | null) =>
  !!a &&
  !!b &&
  (a.system === 'bakalari' && b.system === 'bakalari'
    ? a.base === b.base && !!a.user && a.user === b.user
    : a.system === 'skolaonline' && b.system === 'skolaonline' && a.student.id === b.student.id)

const blank = (source: Data['source'], subjects: Subject[] = []): Saved => ({
  v: 1,
  remember: false,
  link: null,
  data: { source, who: '', group: '', school: '', updated: Date.now(), subjects },
  plans: {},
  fresh: [],
})
export const emptySubject = (): Subject => ({
  id: 'r' + Date.now().toString(36),
  name: '',
  scale: 'marks',
  official: null,
  marks: [],
})
/** Where the student lands without a login: the calculator, with whatever they typed last time. */
const home = () => {
  const typed = read(keys.manual)
  return typed?.data.subjects.length ? typed : blank('manual', [emptySubject()])
}
export const hasTyped = () => !!read(keys.manual)?.data.subjects.some((s) => s.marks.length)

export type Store = ReturnType<typeof useStore>
export function useStore() {
  const [saved, setSaved] = useState<Saved>(() => read(keys.school) ?? home())
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<{ text: string; expired: boolean } | null>(null)
  const latest = useRef(saved)
  // Bumped on sign-out, cancel and account changes so that late responses are dropped.
  const session = useRef(0)
  const importing = useRef(false)

  const show = useCallback((next: Saved) => {
    latest.current = next
    setSaved(next)
  }, [])
  const leave = useCallback(() => {
    session.current++
    importing.current = false
    setBusy(false)
    setProblem(null)
    show(home())
  }, [show])

  /** Brings in what another tab saved. Returns null when that tab signed out or deleted it. */
  const current = useCallback((): Saved | null => {
    const mine = latest.current
    const key = slot(mine)
    const stored = key ? read(key) : undefined
    // Typed grades are first saved on the first edit, so nothing stored yet is not a deletion.
    return stored === undefined || (stored === null && key === keys.manual) ? mine : stored
  }, [])
  const update = useCallback(
    (change: (now: Saved) => Saved) => {
      const now = current()
      if (!now) return leave()
      // Another account took over in a different tab. Show it and drop this edit.
      const swapped = latest.current.link && !same(latest.current.link, now.link) && now !== latest.current
      const next = swapped ? now : change(now)
      const key = slot(next)
      if (key && !swapped) write(key, next)
      show(next)
    },
    [current, leave, show],
  )
  useEffect(() => {
    const listen = (e: StorageEvent) => {
      const key = slot(latest.current)
      if (!key || (e.key !== null && e.key !== key)) return
      const stored = read(key)
      if (stored) show(stored)
      else if (stored === null) leave()
    }
    addEventListener('storage', listen)
    return () => removeEventListener('storage', listen)
  }, [leave, show])

  const locked = <T>(run: () => Promise<T>): Promise<T> =>
    navigator.locks ? (navigator.locks.request('znamky-token', run) as Promise<T>) : run()

  /** Loads grades for a login that was just made. Throws so the dialog can explain what went wrong. */
  const adopt = useCallback(
    async (link: Link, remember: boolean) => {
      const mine = ++session.current
      importing.current = true
      setBusy(true)
      setProblem(null)
      let used = link
      try {
        const result = await load(link, (renewed) => (used = renewed))
        if (session.current !== mine) return false
        const before = latest.current
        const again = same(before.link, used)
        const next: Saved = {
          v: 1,
          remember,
          link: used,
          data: { source: used.system, school: used.school, updated: Date.now(), ...result },
          plans: again ? before.plans : {},
          fresh: again ? added(before, result.subjects) : [],
        }
        // Whoever was remembered here before is replaced, also when the new login is not remembered.
        write(keys.school, remember ? next : null)
        show(next)
        return true
      } catch (e) {
        if (session.current !== mine) return false
        throw e
      } finally {
        if (session.current === mine) {
          importing.current = false
          setBusy(false)
        }
      }
    },
    [show],
  )
  const cancelImport = useCallback(() => {
    if (!importing.current) return
    importing.current = false
    session.current++
    setBusy(false)
  }, [])

  const refresh = useCallback(async () => {
    if (!latest.current.link || importing.current) return
    const mine = session.current
    const alive = () => session.current === mine
    setBusy(true)
    setProblem(null)
    try {
      const result = await locked(async () => {
        // Another tab may have renewed the login while this one waited.
        const now = current()
        if (!alive() || !now?.link) return null
        return load(now.link, (renewed) => {
          if (alive()) update((s) => ({ ...s, link: renewed }))
        })
      })
      if (!alive()) return
      if (!result) return leave()
      update((s) => {
        const news = added(s, result.subjects)
        return { ...s, data: { ...s.data, ...result, updated: Date.now() }, fresh: news.length ? news : s.fresh }
      })
    } catch (e) {
      if (alive())
        setProblem({
          text: e instanceof Notice ? e.message : 'Známky se nepodařilo načíst. Zkus to za chvíli znovu.',
          expired: e instanceof Expired,
        })
    } finally {
      if (alive()) setBusy(false)
    }
  }, [current, leave, update])

  // Grades update themselves on open and when the student returns to the tab.
  const busyRef = useRef(false)
  busyRef.current = busy
  useEffect(() => {
    const maybe = () => {
      if (document.visibilityState !== 'visible' || busyRef.current) return
      const { link, data } = latest.current
      if (link && Date.now() - data.updated > 10 * 60000) void refresh()
    }
    maybe()
    document.addEventListener('visibilitychange', maybe)
    return () => document.removeEventListener('visibilitychange', maybe)
  }, [refresh])

  const plan = (id: string) => saved.plans[id] ?? emptyPlan()
  const setPlan = (id: string, change: Partial<Plan>) =>
    update((s) => ({ ...s, plans: { ...s.plans, [id]: { ...(s.plans[id] ?? emptyPlan()), ...change } } }))
  const setSubjects = (change: (list: Subject[]) => Subject[]) =>
    update((s) => ({ ...s, data: { ...s.data, subjects: change(s.data.subjects) } }))
  /** Signs out, or deletes the typed grades when that is what is open. */
  const signOut = () => {
    write(latest.current.data.source === 'manual' ? keys.manual : keys.school, null)
    leave()
  }
  return { ...saved, busy, problem, plan, setPlan, setSubjects, adopt, cancelImport, refresh, signOut }
}

function added(before: Saved, subjects: Subject[]) {
  const list = (all: Subject[]) => all.flatMap((s) => s.marks.map((m) => s.id + '/' + m.id))
  const known = new Set(list(before.data.subjects))
  return list(subjects).filter((id) => !known.has(id))
}

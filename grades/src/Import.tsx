import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import {
  findSchools,
  Notice,
  schoolBase,
  signInBakalari,
  signInSkolaOnline,
  toSchools,
  type Link,
  type School,
  type Student,
  type Token,
} from './schools.ts'
import { hasTyped, type Store } from './store.ts'

let directory: Promise<School[]> | undefined
const schools = () =>
  (directory ??= fetch('./schools.json')
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
    .then(toSchools)
    .catch((e) => {
      directory = undefined
      throw e
    }))

function PickSchool({ choose }: { choose: (s: School) => void }) {
  const [query, setQuery] = useState('')
  const [list, setList] = useState<School[] | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    schools().then(setList, () => setFailed(true))
  }, [])
  const hits = list ? findSchools(list, query) : []
  const looksLikeAddress = /^https?:\/\//i.test(query.trim()) || /^[^\s]+\.[a-z]{2,}(\/\S*)?$/i.test(query.trim())
  const typed = looksLikeAddress ? schoolBase(query) : null
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (hits[0] && !typed) choose(hits[0])
        else if (typed) choose({ name: new URL(typed).host, town: '', base: typed, key: '' })
      }}
    >
      <label class="field">
        <span>Tvoje škola</span>
        <input
          data-focus
          type="search"
          autoComplete="off"
          placeholder="Název, město nebo adresa Bakalářů"
          value={query}
          onInput={(e) => setQuery(e.currentTarget.value)}
        />
      </label>
      {hits.length > 0 && (
        <ul class="schools">
          {hits.map((s) => (
            <li key={s.base + s.name}>
              <button type="button" onClick={() => choose(s)}>
                <b>{s.name}</b>
                <span>{[s.town, new URL(s.base).host].filter(Boolean).join(' · ')}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {typed && !hits.some((h) => h.base === typed) && (
        <button type="submit" class="primary wide">
          Použít {new URL(typed).host}
        </button>
      )}
      {query.trim() && !hits.length && !typed && (list || failed) && (
        <p class="hint">
          {failed ? 'Seznam škol se nenačetl.' : 'Takovou školu v seznamu nemáme.'} Vlož sem adresu, na které se do
          Bakalářů přihlašuješ.
        </p>
      )}
    </form>
  )
}

export function Import({ store, close, system }: { store: Store; close: (done: boolean) => void; system: 'bakalari' | 'skolaonline' }) {
  const box = useRef<HTMLDialogElement>(null)
  const [school, setSchool] = useState<School | null>(() =>
    system === 'bakalari' && store.link?.system === 'bakalari'
      ? { name: store.link.school, town: '', base: store.link.base, key: '' }
      : null,
  )
  const [family, setFamily] = useState<{ token: Token; students: Student[]; school: string } | null>(null)
  const [remember, setRemember] = useState(store.remember)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const open = useRef(true)
  const cancel = useRef(store.cancelImport)
  cancel.current = store.cancelImport
  useLayoutEffect(() => {
    box.current?.showModal()
    return () => {
      open.current = false
      // Closing the dialog also stops an import that is still loading.
      cancel.current()
    }
  }, [])
  // Every step replaces the controls, so focus has to follow. It moves before the step is painted:
  // any later and it could pull a password that is being typed into the visible name field.
  useLayoutEffect(() => {
    const next = box.current?.querySelector<HTMLElement>('[data-focus]') ?? box.current?.querySelector('h2')
    next?.focus()
  }, [school, family])

  const attempt = async (work: () => Promise<void>) => {
    setBusy(true)
    setError('')
    try {
      await work()
    } catch (e) {
      if (open.current) {
        setError(e instanceof Notice ? e.message : 'Něco se nepovedlo. Zkus to znovu.')
        box.current?.querySelector<HTMLInputElement>('[name=password]')?.focus()
      }
    } finally {
      if (open.current) setBusy(false)
    }
  }
  const finish = async (link: Link) => {
    if (!open.current) return
    if (await store.adopt(link, remember)) close(true)
  }
  const submit = (e: SubmitEvent) => {
    e.preventDefault()
    const form = e.currentTarget as HTMLFormElement
    const data = new FormData(form)
    const username = String(data.get('username') ?? '').trim()
    const password = String(data.get('password') ?? '')
    if (!username || !password) return setError('Vyplň jméno i heslo.')
    void attempt(async () => {
      if (system === 'bakalari') await finish(await signInBakalari(school!.base, school!.name, username, password))
      else {
        const account = await signInSkolaOnline(username, password)
        if (account.students.length > 1) setFamily(account)
        else
          await finish({ system: 'skolaonline', student: account.students[0]!, school: account.school, token: account.token })
      }
    })
  }
  const back = () => {
    setError('')
    if (family) setFamily(null)
    else setSchool(null)
  }
  const heading = family
    ? 'Čí známky chceš?'
    : system === 'bakalari'
      ? school
        ? 'Přihlášení do Bakalářů'
        : 'Najdi svou školu'
      : 'Přihlášení do Školy Online'

  return (
    <dialog
      ref={box}
      aria-labelledby="import-title"
      onClose={() => close(false)}
      onClick={(e) => e.target === box.current && !busy && box.current?.close()}
    >
      <div class="dialog">
        <header>
          {(school || family) && (
            <button type="button" class="quiet" disabled={busy} onClick={back}>
              ← Zpět
            </button>
          )}
          <button type="button" class="quiet end" onClick={() => box.current?.close()}>
            Zavřít
          </button>
        </header>
        <h2 id="import-title" tabIndex={-1}>{heading}</h2>

        {system === 'bakalari' && !school && <PickSchool choose={setSchool} />}

        {family && (
          <div class="systems">
            {family.students.map((s) => (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  attempt(() => finish({ system: 'skolaonline', student: s, school: family.school, token: family.token }))
                }
              >
                <b>{s.name || 'Žák'}</b>
                <span>{s.group}</span>
              </button>
            ))}
          </div>
        )}

        {!family && (system === 'skolaonline' || school) && (
          <form onSubmit={submit}>
            {school && (
              <p class="where">
                <b>{school.name}</b> {new URL(school.base).host}
              </p>
            )}
            <label class="field">
              <span>Uživatelské jméno</span>
              <input name="username" autoComplete="username" autoCapitalize="none" spellcheck={false} data-focus required />
            </label>
            <label class="field">
              <span>Heslo</span>
              <input name="password" type="password" autoComplete="current-password" required />
            </label>
            <label class="check">
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.currentTarget.checked)} />
              Pamatovat si mě na tomhle zařízení
            </label>
            <p class="hint">
              {remember
                ? 'Příště se nové známky načtou samy. Na společném počítači tohle nezapínej.'
                : 'Po zavření nebo obnovení stránky se přihlášení i známky smažou.'}
            </p>
            {error && (
              <p class="error" role="alert">
                {error}
              </p>
            )}
            <button type="submit" class="primary wide" disabled={busy}>
              {busy ? 'Načítám známky…' : 'Načíst známky'}
            </button>
            <p class="hint">
              Heslo jde z prohlížeče rovnou na server {system === 'bakalari' ? 'Bakalářů tvojí školy' : 'Školy Online'}. My
              ho nevidíme a nikam ho neukládáme.
            </p>
            {hasTyped() && <p class="hint">Ručně zadané známky zůstanou uložené. Po odhlášení se k nim vrátíš.</p>}
          </form>
        )}
        {error && family && (
          <p class="error" role="alert">
            {error}
          </p>
        )}
      </div>
    </dialog>
  )
}

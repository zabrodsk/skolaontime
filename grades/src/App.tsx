import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { Calculator, ReportSettings } from './Calculator.tsx'
import { decimal, plural, report, showAverage, view, type Subject } from './grades.ts'
import { Import } from './Import.tsx'
import { emptySubject, useStore, type Store } from './store.ts'

type System = 'bakalari' | 'skolaonline'

/** `only` limits the page to one school system, for the guides about Bakaláři and Škola Online. */
export function App({ only }: { only?: System }) {
  const store = useStore()
  const [dialog, setDialog] = useState<System | null>(null)
  const landed = useRef(false)
  const close = (done: boolean) => {
    landed.current = done
    setDialog(null)
  }
  // Runs once the dialog is gone, because the page behind an open dialog cannot take focus.
  useLayoutEffect(() => {
    if (dialog || !landed.current) return
    landed.current = false
    document.getElementById('account')?.focus()
  }, [dialog])
  const manual = store.data.source === 'manual'
  return (
    <>
      {manual ? <Manual store={store} open={setDialog} only={only} /> : <Workspace store={store} open={setDialog} />}
      {dialog && <Import store={store} system={dialog} close={close} />}
    </>
  )
}

const written = (s: Subject) => s.marks.filter((m) => m.text.trim()).length

function Manual({ store, open, only }: { store: Store; open: (s: System) => void; only?: System }) {
  const { subjects } = store.data
  const [active, setActive] = useState(0)
  const [focusName, setFocusName] = useState(false)
  const name = useRef<HTMLInputElement>(null)
  const index = Math.min(active, subjects.length - 1)
  const subject = subjects[index]!
  const several = subjects.length > 1
  useLayoutEffect(() => {
    if (!focusName) return
    name.current?.focus()
    setFocusName(false)
  }, [focusName])
  const edit = (patch: Partial<Subject>) =>
    store.setSubjects((list) => list.map((s) => (s.id === subject.id ? { ...s, ...patch } : s)))
  const addSubject = () => {
    store.setSubjects((list) => [...list, emptySubject()])
    setActive(subjects.length)
    setFocusName(true)
  }
  const label = (s: Subject, i: number) => s.name || `Předmět ${i + 1}`
  const marks = subjects.reduce((n, s) => n + written(s), 0)
  return (
    <>
      <div class="sources">
        {only !== 'skolaonline' && (
          <button type="button" class="source" onClick={() => open('bakalari')}>
            Načíst z Bakalářů
          </button>
        )}
        {only !== 'bakalari' && (
          <button type="button" class="source" onClick={() => open('skolaonline')}>
            Načíst ze Školy Online
          </button>
        )}
      </div>
      {several && (
        <div class="tabs" role="group" aria-label="Předměty">
          {subjects.map((s, i) => (
            <button type="button" key={s.id} aria-pressed={i === index} onClick={() => setActive(i)}>
              {label(s, i)} <span>{showAverage(view(s, store.plan(s.id)).next)}</span>
            </button>
          ))}
        </div>
      )}
      <Calculator
        key={subject.id}
        manual
        subject={subject}
        plan={store.plan(subject.id)}
        setPlan={(c) => store.setPlan(subject.id, c)}
        setMarks={(list) => edit({ marks: list })}
        heading={
          several && (
            <input
              ref={name}
              class="name"
              aria-label="Název předmětu"
              placeholder={label({ ...subject, name: '' }, index)}
              maxLength={60}
              value={subject.name}
              onInput={(e) => edit({ name: e.currentTarget.value })}
            />
          )
        }
        footer={
          <div class="links">
            <button type="button" class="link" onClick={addSubject}>
              + Další předmět
            </button>
            {several ? (
              <button
                type="button"
                class="link"
                onClick={() => {
                  if (written(subject) && !confirm(`Smazat ${label(subject, index)} i se známkami?`)) return
                  store.setSubjects((list) => list.filter((s) => s.id !== subject.id))
                  setActive(Math.max(0, index - 1))
                }}
              >
                Smazat předmět
              </button>
            ) : (
              marks > 0 && (
                <button type="button" class="link" onClick={() => confirm('Smazat všechny známky?') && store.signOut()}>
                  Smazat vše
                </button>
              )
            )}
          </div>
        }
      />
    </>
  )
}

const ago = (time: number) => {
  const minutes = Math.floor((Date.now() - time) / 60000)
  if (minutes < 1) return 'právě teď'
  if (minutes < 60) return `před ${minutes} min`
  return new Date(time).toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', hour: 'numeric', minute: '2-digit' })
}

function Report({ store }: { store: Store }) {
  const result = report(
    store.data.subjects.map((s) => {
      const plan = store.plan(s.id)
      return { name: s.name, final: view(s, plan).final, skip: plan.skip }
    }),
  )
  if (!result) return null
  const names = result.blockers.map((b) => b.name)
  const partial = result.missing.length > 0
  const more = names.length - 3
  return (
    <section class="report" aria-live="polite">
      <h2>
        Vysvědčení <b>{decimal(result.average)}</b>
      </h2>
      <p>
        {result.honours ? (
          <>
            {partial ? 'Zatím to vychází' : 'Vychází to'} na vyznamenání. Ještě k tomu potřebuješ jedničku z chování.
          </>
        ) : (
          <>
            Na vyznamenání potřebuješ{' '}
            {names.length === 1 && `aspoň dvojku z předmětu ${names[0]}.`}
            {names.length > 1 &&
              `aspoň dvojku z každého z těchto předmětů: ${names.slice(0, 3).join(', ')}${more > 0 ? ` a ${more} ${plural(more, 'další', 'další', 'dalších')}` : ''}.`}
            {result.toOnes > 0 &&
              `${names.length ? ' K tomu ještě ' : ''}zlepšit ${result.toOnes} ${plural(result.toOnes, 'dvojku', 'dvojky', 'dvojek')} na jedničku.`}
          </>
        )}
      </p>
      {partial && <p>Bez předmětů: {result.missing.join(', ')}. Známku na vysvědčení u nich vyber ručně.</p>}
    </section>
  )
}

function Workspace({ store, open }: { store: Store; open: (s: System) => void }) {
  const { data } = store
  const [active, setActive] = useState<string | null>(null)
  const [, tick] = useState(0)
  const detail = useRef<HTMLDivElement>(null)
  const side = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 60000)
    return () => clearInterval(timer)
  }, [])
  // On a phone the subject opens as its own screen, so the system back button has to close it.
  useEffect(() => {
    const read = () => {
      // Other fragments, such as the skip link, are not ours.
      if (!location.hash) setActive(null)
      else if (location.hash.startsWith('#p=')) setActive(decodeURIComponent(location.hash.slice(3)))
    }
    read()
    addEventListener('popstate', read)
    return () => {
      removeEventListener('popstate', read)
      if (location.hash.startsWith('#p=')) history.replaceState(null, '', location.pathname + location.search)
    }
  }, [])
  // Phones swap the list for the subject, so move focus along and return to the same place afterwards.
  const from = useRef<{ id: string; y: number } | null>(null)
  useLayoutEffect(() => {
    if (!matchMedia('(max-width: 860px)').matches) return
    if (active) {
      scrollTo(0, 0)
      detail.current?.querySelector('h2')?.focus({ preventScroll: true })
    } else if (from.current) {
      const { id, y } = from.current
      from.current = null
      scrollTo(0, y)
      side.current?.querySelector<HTMLElement>(`[data-subject="${CSS.escape(id)}"]`)?.focus({ preventScroll: true })
    }
  }, [active])
  const go = (id: string | null) => {
    if (id) from.current = { id, y: scrollY }
    setActive(id)
    const url = id ? '#p=' + encodeURIComponent(id) : location.pathname + location.search
    if (id && !active) history.pushState(null, '', url)
    else history.replaceState(null, '', url)
  }
  const current = data.subjects.find((s) => s.id === active) ?? null
  const shown = current ?? data.subjects[0] ?? null
  const fresh = new Set(store.fresh)
  const freshCount = (s: Subject) => s.marks.filter((m) => fresh.has(s.id + '/' + m.id)).length

  return (
    <div class={`workspace${current ? ' has-active' : ''}`}>
      <div class="side" ref={side}>
        <div class="account">
          <b id="account" tabIndex={-1}>
            {data.who || 'Moje známky'}
          </b>
          <span>{[data.group, store.busy ? 'načítám…' : 'aktuální ' + ago(data.updated)].filter(Boolean).join(', ')}</span>
          <div class="links">
            <button type="button" class="link" disabled={store.busy} onClick={() => void store.refresh()}>
              Aktualizovat
            </button>
            <button type="button" class="link" onClick={store.signOut}>
              Odhlásit
            </button>
          </div>
        </div>
        {store.problem && (
          <div class="error" role="alert">
            {store.problem.text}{' '}
            {store.problem.expired && store.link && (
              <button type="button" class="link" onClick={() => open(store.link!.system)}>
                Přihlásit se
              </button>
            )}
          </div>
        )}
        {data.subjects.length ? (
          <ul class="subjects">
            {data.subjects.map((s) => {
              const v = view(s, store.plan(s.id))
              const news = freshCount(s)
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    data-subject={s.id}
                    aria-current={shown?.id === s.id ? 'true' : undefined}
                    onClick={() => go(s.id)}
                  >
                    <span>
                      {s.name}
                      {news > 0 && <i>{news === 1 ? 'nová známka' : `${news} ${plural(news, 'nová', 'nové', 'nových')}`}</i>}
                    </span>
                    <b class={v.changed ? 'trying' : ''}>{showAverage(v.next, s.scale)}</b>
                  </button>
                </li>
              )
            })}
          </ul>
        ) : (
          <p class="hint">Škola zatím za tohle pololetí žádné známky neposlala.</p>
        )}
        <Report store={store} />
      </div>
      {shown && (
        <div class="detail" ref={detail}>
          {current && (
            <button type="button" class="link back" onClick={() => go(null)}>
              ← Předměty
            </button>
          )}
          <Calculator
            key={shown.id}
            manual={false}
            subject={shown}
            plan={store.plan(shown.id)}
            fresh={fresh}
            setPlan={(c) => store.setPlan(shown.id, c)}
            setMarks={() => {}}
            heading={
              <h2 class="subject" tabIndex={-1}>
                {shown.name}
              </h2>
            }
            footer={<ReportSettings subject={shown} plan={store.plan(shown.id)} setPlan={(c) => store.setPlan(shown.id, c)} />}
          />
        </div>
      )}
    </div>
  )
}

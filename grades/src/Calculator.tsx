import type { ComponentChildren } from 'preact'
import { useEffect, useId, useRef, useState } from 'preact/hooks'
import {
  average,
  markValue,
  need,
  needPoints,
  parseNumber,
  short,
  showAverage,
  usualWeights,
  view,
  type Mark,
  type Plan,
  type Subject,
} from './grades.ts'

const dayLabel = (day: string) => {
  const [, m, d] = day.split('-').map(Number)
  return m && d ? `${d}. ${m}.` : ''
}
export const uid = () => 'x' + Array.from(crypto.getRandomValues(new Uint32Array(3)), (n) => n.toString(36)).join('')
const today = () => new Date().toLocaleDateString('sv-SE')
const markWord = ['', 'jedničku', 'dvojku', 'trojku', 'čtyřku', 'pětku']
const written = (v: number) => (v % 1 ? Math.floor(v) + '-' : String(v))
const spoken = (v: number) => (v % 1 ? Math.floor(v) + ' minus' : String(v))
const blankMark = (id: string): Mark => ({ id, text: '', value: null, weight: 1, day: today(), title: '' })

/** A number input that keeps what is being typed and reports only readable values. */
export function Num(props: {
  label: string
  value: number | null
  set: (n: number | null) => void
  min?: number
  max?: number
  placeholder?: string
  /** The value an empty field stands for. It shows as a hint, so typing never adds to it. */
  fallback?: number
}) {
  const { min = 0, max = 1000, value, fallback } = props
  const print = (n: number | null) => (n == null || n === fallback ? '' : short(n))
  const [text, setText] = useState(print(value))
  const shown = useRef(value)
  useEffect(() => {
    if (value !== shown.current) setText(print(value))
    shown.current = value
  }, [value])
  const read = (raw: string) => {
    const n = parseNumber(raw)
    return n != null && n >= min && n <= max ? n : null
  }
  return (
    <input
      class="num"
      inputMode="decimal"
      autoComplete="off"
      aria-label={props.label}
      aria-invalid={text.trim() !== '' && read(text) == null}
      placeholder={fallback != null ? short(fallback) : props.placeholder}
      onFocus={(e) => e.currentTarget.select()}
      value={text}
      onInput={(e) => {
        const raw = e.currentTarget.value
        setText(raw)
        const n = raw.trim() === '' ? (fallback ?? null) : read(raw)
        if (raw.trim() !== '' && n == null) return
        shown.current = n
        props.set(n)
      }}
    />
  )
}

function EditableRow(props: {
  mark: Mark
  index: number
  points: boolean
  max: number
  blank: boolean
  hint?: string
  change: (patch: Partial<Mark>) => void
  remove: () => void
}) {
  const { mark, points } = props
  const n = props.index + 1
  const setPoints = (got: number | null, max: number | null) => {
    const top = max ?? props.max
    props.change(
      got == null
        ? { text: '', points: undefined }
        : { text: `${short(got)}/${short(top)}`, points: { got, max: top }, value: null },
    )
  }
  return (
    <li class={props.hint ? 'row try' : 'row'}>
      {props.hint && <span class="what">{props.hint}</span>}
      {points ? (
        <span class="pair">
          <Num label={`Body ${n}`} value={mark.points?.got ?? null} placeholder="body" set={(g) => setPoints(g, mark.points?.max ?? null)} />
          <Num label={`Z kolika bodů ${n}`} value={mark.points?.max ?? null} min={1} placeholder={'z ' + short(props.max)} set={(m) => mark.points && setPoints(mark.points.got, m)} />
        </span>
      ) : (
        <input
          inputMode="decimal"
          autoComplete="off"
          maxLength={5}
          aria-label={`Známka ${n}`}
          aria-invalid={mark.text.trim() !== '' && mark.value == null}
          placeholder={props.index === 0 ? '1' : ''}
          value={mark.text}
          onInput={(e) => props.change({ text: e.currentTarget.value, value: markValue(e.currentTarget.value) })}
        />
      )}
      <Num
        label={`Váha ${n}`}
        value={mark.weight}
        max={100}
        fallback={1}
        set={(w) => props.change({ weight: w ?? 1 })}
      />
      <button type="button" class="x" aria-label={`Smazat řádek ${n}`} disabled={props.blank} onClick={props.remove}>
        ×
      </button>
    </li>
  )
}

export function Calculator(props: {
  subject: Subject
  plan: Plan
  manual: boolean
  fresh?: Set<string>
  heading?: ComponentChildren
  footer?: ComponentChildren
  setPlan: (change: Partial<Plan>) => void
  setMarks: (marks: Mark[]) => void
}) {
  const { subject, plan, setPlan, manual } = props
  const points = subject.scale === 'points'
  const v = view(subject, plan)
  // School marks stay as they are. Trial marks are typed into rows of their own.
  const own = manual ? subject.marks : plan.guesses
  const save = (marks: Mark[]) => (manual ? props.setMarks(marks) : setPlan({ guesses: marks }))
  const filled = (m: Mark) => m.text.trim() !== '' || m.weight !== 1

  // Empty rows already have the id they will be saved under, so typing never rebuilds the input.
  const pool = useRef<string[]>([])
  const taken = new Set(own.map((m) => m.id))
  const spare = manual ? Math.max(5 - own.length, own.length && !filled(own.at(-1)!) ? 0 : 1) : own.length && !filled(own.at(-1)!) ? 0 : 1
  pool.current = pool.current.filter((id) => !taken.has(id))
  while (pool.current.length < spare) pool.current.push(uid())
  const rows = [...own, ...pool.current.slice(0, spare).map(blankMark)]
  const change = (index: number, patch: Partial<Mark>) =>
    save(rows.slice(0, Math.max(own.length, index + 1)).map((m, i) => (i === index ? { ...m, ...patch } : m)))

  const { usual } = usualWeights([...subject.marks, ...plan.guesses].filter((m) => m.text.trim()))
  const [chosen, setWeight] = useState<number | null>(null)
  const weight = chosen ?? usual
  const lastMax = [...subject.marks].reverse().find((m) => m.points)?.points?.max ?? 20
  const [max, setMax] = useState(lastMax)
  const goal = plan.goal ?? (points ? 85 : Math.max(1, (v.estimate ?? 2) - 1))
  const wants = need(v.counted, goal, weight)
  const wantsPoints = points ? needPoints(v.counted, goal, max, weight) : null

  const add = (value: number) => {
    const mark = { ...blankMark(uid()), text: written(value), value, weight }
    const gap = own.findIndex((m) => !filled(m))
    save(gap < 0 ? [...own, mark] : own.map((m, i) => (i === gap ? mark : m)))
  }
  const nextRow = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' || !(e.target instanceof HTMLInputElement)) return
    e.preventDefault()
    const all = [...(e.currentTarget as HTMLElement).querySelectorAll('input')]
    all[all.indexOf(e.target) + 1]?.focus()
  }
  const wrong = !points && own.some((m) => m.text.trim() !== '' && m.value == null)

  return (
    <div class="calc-box">
      <section class="calc" aria-label={subject.name || 'Kalkulačka'}>
        <div class="answer">
          {props.heading}
          <output class={v.next == null ? 'average empty' : 'average'} aria-label="Průměr">
            {v.next == null ? (points ? '– %' : '–,––') : showAverage(v.next, subject.scale)}
          </output>
          <p class="sub">
            {v.next == null
              ? 'Vážený průměr'
              : [
                  !manual && v.changed && v.now != null
                    ? `bez zkoušení ${showAverage(v.now, subject.scale)}`
                    : points
                      ? 'úspěšnost ze všech bodů'
                      : 'vážený průměr',
                  v.estimate != null && `vychází na ${v.estimate}`,
                ]
                  .filter(Boolean)
                  .join(', ')}
          </p>
        </div>

        <div class="table">
          <div class={manual ? 'row head' : 'row head named'} aria-hidden="true">
            {!manual && <span />}
            <span>{points ? 'Body' : 'Známka'}</span>
            <span>Váha</span>
            <span />
          </div>
          <ul class={manual ? '' : 'named'} onKeyDown={nextRow}>
            {rows.map((m, i) => (
              <EditableRow
                key={m.id}
                mark={m}
                index={i}
                points={points}
                max={lastMax}
                blank={!own.some((o) => o.id === m.id && filled(o))}
                hint={manual ? undefined : points ? 'Zkusit' : 'Zkusit známku'}
                change={(patch) => change(i, patch)}
                remove={() => save(own.filter((o) => o.id !== m.id))}
              />
            ))}
            {!manual &&
              [...subject.marks].reverse().map((m) => {
                const off = plan.off.includes(m.id)
                const silent = points ? !m.points : m.value == null
                return (
                  <li key={m.id} class={off || silent || !(m.weight > 0) ? 'row school off' : 'row school'}>
                    <span class="what">
                      {m.title}
                      <small>
                        {props.fresh?.has(subject.id + '/' + m.id) && <b>nová </b>}
                        {dayLabel(m.day)}
                      </small>
                    </span>
                    <span class="given">{m.text}</span>
                    <span class="given light">{short(m.weight)}</span>
                    <button
                      type="button"
                      class="x"
                      aria-label={off ? `Zase počítat ${m.title}` : `Nepočítat ${m.title}`}
                      title={off ? 'Zase počítat' : 'Zkusit bez ní'}
                      onClick={() => setPlan({ off: off ? plan.off.filter((id) => id !== m.id) : [...plan.off, m.id] })}
                    >
                      {off ? '↺' : '×'}
                    </button>
                  </li>
                )
              })}
          </ul>
          {wrong && <p class="hint wrong">Piš známky od 1 do 5. Mínus jako 2- nebo 2,5.</p>}
          {!manual && v.changed && (
            <button type="button" class="link" onClick={() => setPlan({ guesses: [], off: [] })}>
              Vrátit skutečné známky
            </button>
          )}
          {props.footer}
        </div>

        {v.next != null && (
          <div class="next">
            {!points && (
              <>
                <div class="next-head">
                  <h2>Když dostanu</h2>
                  <label>
                    s váhou <Num label="Váha další známky" value={weight} min={0.1} max={100} set={setWeight} />
                  </label>
                </div>
                <div class="choices">
                  {[1, 2, 3, 4, 5].map((n) => {
                    const result = average([...v.counted, { ...blankMark(''), value: n, weight }], 'marks')
                    return (
                      <button type="button" aria-label={`Přidat ${spoken(n)}, průměr bude ${showAverage(result)}`} onClick={() => add(n)}>
                        <b>{n}</b>
                        <span>{showAverage(result)}</span>
                      </button>
                    )
                  })}
                </div>
              </>
            )}
            <div class="next-head">
              <h2>{points ? 'Chci aspoň' : 'Chci mít'}</h2>
              {points ? (
                <label>
                  <Num label="Cíl v procentech" value={goal} min={1} max={100} set={(n) => n && setPlan({ goal: n })} /> %
                </label>
              ) : (
                <div class="goals" role="group" aria-label="Známka, kterou chceš">
                  {[1, 2, 3, 4].map((n) => (
                    <button type="button" aria-pressed={goal === n} onClick={() => setPlan({ goal: n })}>
                      {n}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {points && (
              <p class="setup">
                <label>
                  Písemka za <Num label="Maximum bodů" value={max} min={1} set={(n) => n && setMax(n)} /> b.
                </label>
                <label>
                  s váhou <Num label="Váha další písemky" value={weight} min={0.1} max={100} set={setWeight} />
                </label>
              </p>
            )}
            <p class="goal-text" aria-live="polite">
              {points ? (
                wantsPoints == null ? (
                  'Tahle písemka nestačí ani s plným počtem.'
                ) : wantsPoints === 0 ? (
                  'Vyjde to i s nulou.'
                ) : (
                  <>
                    Potřebuješ aspoň <b>{short(wantsPoints)} b.</b>
                  </>
                )
              ) : wants.kind === 'any' ? (
                <>
                  Stačí <b>jakákoli známka</b>.
                </>
              ) : wants.kind === 'mark' ? (
                <>
                  Potřebuješ{' '}
                  <b>
                    {wants.worst === 1
                      ? 'jedničku'
                      : `${wants.worst % 1 ? written(wants.worst) : markWord[wants.worst]} nebo lepší`}
                  </b>
                  .
                </>
              ) : wants.kind === 'ones' ? (
                <>
                  Potřebuješ <b>{wants.count}× jedničku</b>.
                </>
              ) : (
                'S touhle váhou to nevychází. Zkus větší.'
              )}
            </p>
          </div>
        )}
        {(v.mismatch || subject.schoolText) && (
          <p class="note">
            {v.mismatch
              ? `Škola ukazuje ${showAverage(subject.official, subject.scale)}, nám vychází ${showAverage(v.now, subject.scale)}. Učitel nejspíš některou známku počítá jinak.`
              : `Škola uvádí ${subject.schoolText}. My počítáme procenta ze všech bodů.`}
          </p>
        )}
      </section>
    </div>
  )
}

export function ReportSettings({ subject, plan, setPlan }: { subject: Subject; plan: Plan; setPlan: (c: Partial<Plan>) => void }) {
  const id = useId()
  return (
    <div class="settings">
      <label for={id}>Na vysvědčení čekám</label>
      <select id={id} value={plan.final ?? ''} onChange={(e) => setPlan({ final: Number(e.currentTarget.value) || undefined })}>
        <option value="">{subject.scale === 'points' ? 'vyber' : 'podle průměru'}</option>
        {[1, 2, 3, 4, 5].map((n) => (
          <option value={n}>{n}</option>
        ))}
      </select>
      <label class="check">
        <input type="checkbox" checked={!plan.skip} onChange={(e) => setPlan({ skip: !e.currentTarget.checked })} />
        Počítat do vysvědčení
      </label>
    </div>
  )
}

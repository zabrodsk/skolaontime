import { useState } from 'preact/hooks'
import { Num } from './Calculator.tsx'
import { decimal, gradeFor, plural, pointsFor, report, short, type Limits } from './grades.ts'

const key = 'znamky-stupnice-v1'
const example: Limits = [90, 75, 50, 25]
function readLimits(): Limits {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (Array.isArray(saved) && saved.length === 4 && saved.every((n) => typeof n === 'number' && n >= 0 && n <= 100))
      return saved as unknown as Limits
  } catch {
    // Blocked or broken storage. The example scale works too.
  }
  return example
}

export function Percent() {
  const [got, setGot] = useState<number | null>(null)
  const [max, setMax] = useState<number | null>(null)
  const [limits, setLimits] = useState(readLimits)
  const percent = got != null && max ? (got / max) * 100 : null
  const ordered = limits.every((n, i) => i === 0 || n < limits[i - 1]!)
  const mark = percent == null || !ordered ? null : gradeFor(percent, limits)
  const change = (i: number, n: number | null) => {
    if (n == null) return
    const next = limits.map((old, j) => (j === i ? n : old)) as Limits
    setLimits(next)
    try {
      localStorage.setItem(key, JSON.stringify(next))
    } catch {
      // It still applies to this visit.
    }
  }
  return (
    <div class="calc-box">
      <section class="calc" aria-label="Převod procent na známky">
        <div class="answer">
          <output class={percent == null ? 'average empty' : 'average'} aria-label="Procenta">
            {percent == null ? '– %' : short(Math.round(percent * 10) / 10) + ' %'}
          </output>
          <p class="sub">{mark == null ? 'Úspěšnost a známka' : `známka ${mark}`}</p>
        </div>
        <div class="table">
          <div class="row two head" aria-hidden="true">
            <span>Body</span>
            <span>Z kolika</span>
          </div>
          <div class="row two">
            <Num label="Získané body" value={got} placeholder="17" set={setGot} />
            <Num label="Maximum bodů" value={max} min={1} placeholder="20" set={setMax} />
          </div>
          <div class="next-head">
            <h2>Hranice známek</h2>
          </div>
          <table class="limits">
            <thead>
              <tr>
                <th>Známka</th>
                <th>Od</th>
                <th>Bodů</th>
              </tr>
            </thead>
            <tbody>
              {limits.map((limit, i) => (
                <tr class={mark === i + 1 ? 'hit' : ''}>
                  <th scope="row">{i + 1}</th>
                  <td>
                    <Num label={`Od kolika procent je ${i + 1}`} value={limit} max={100} set={(n) => change(i, n)} /> %
                  </td>
                  <td>{max && ordered ? `aspoň ${short(pointsFor(limit, max))}` : '–'}</td>
                </tr>
              ))}
              <tr class={mark === 5 ? 'hit' : ''}>
                <th scope="row">5</th>
                <td>méně</td>
                <td />
              </tr>
            </tbody>
          </table>
          {!ordered && <p class="hint wrong">Lepší známka musí mít vyšší hranici.</p>}
        </div>
      </section>
    </div>
  )
}

const names = ['Jedničky', 'Dvojky', 'Trojky', 'Čtyřky', 'Pětky']
export function Honours() {
  const [counts, setCounts] = useState([0, 0, 0, 0, 0])
  const [behaved, setBehaved] = useState(true)
  const result = report(counts.flatMap((n, i) => Array.from({ length: n }, () => ({ name: '', final: i + 1 }))))
  const worse = counts[2]! + counts[3]! + counts[4]!
  const ones = result?.toOnes ?? 0
  return (
    <div class="calc-box">
      <section class="calc" aria-label="Průměr vysvědčení">
        <div class="answer">
          <output class={result ? 'average' : 'average empty'} aria-label="Průměr vysvědčení">
            {result ? decimal(result.average) : '–,––'}
          </output>
          <p class="sub">Průměr vysvědčení</p>
        </div>
        <div class="table">
          <ul>
            {names.map((name, i) => (
              <li class="row count">
                <span>{name}</span>
                <Num
                  label={name}
                  value={counts[i]!}
                  max={30}
                  fallback={0}
                  set={(n) => setCounts(counts.map((old, j) => (j === i ? Math.round(n ?? 0) : old)))}
                />
              </li>
            ))}
          </ul>
          <label class="check">
            <input type="checkbox" checked={behaved} onChange={(e) => setBehaved(e.currentTarget.checked)} />
            Chování velmi dobré
          </label>
        </div>
        {result && (
          <div class="next">
            <p class="verdict" aria-live="polite">
              {result.honours && behaved ? (
                <b>Vychází to na vyznamenání.</b>
              ) : (
                <>
                  <b>Na vyznamenání to nevychází.</b>{' '}
                  {worse > 0 && 'Žádná známka nesmí být horší než 2. '}
                  {ones > 0 &&
                    `${worse > 0 ? 'K tomu ještě potřebuješ' : 'Potřebuješ'} zlepšit ${ones} ${plural(ones, 'dvojku', 'dvojky', 'dvojek')} na jedničku. `}
                  {!behaved && 'Chování musí být velmi dobré.'}
                </>
              )}
            </p>
          </div>
        )}
      </section>
    </div>
  )
}

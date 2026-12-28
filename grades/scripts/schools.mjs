// Rebuilds public/schools.json from the public Bakaláři directory.
// The directory does not allow cross-origin reads, so the site ships a snapshot.
import { Resolver } from 'node:dns/promises'
import { writeFile } from 'node:fs/promises'

const root = 'https://sluzby.bakalari.cz/api/v1/municipality'
async function read(url, attempt = 0) {
  try {
    const res = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(20000) })
    if (!res.ok) throw new Error(String(res.status))
    return await res.json()
  } catch (e) {
    if (attempt === 3) throw new Error(`${url}: ${e.message}`)
    await new Promise((r) => setTimeout(r, 800 * 2 ** attempt))
    return read(url, attempt + 1)
  }
}
const towns = await read(root)
const queue = [...towns]
const found = new Map()
const failed = []
let insecure = 0
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let town; (town = queue.shift()); ) {
      // The service truncates names at a dot, so ask for the part before it.
      const path = town.name ? '/' + encodeURIComponent(town.name.split('.')[0]) : '/%20'
      let list
      try {
        list = (await read(root + path)).schools ?? []
      } catch (e) {
        failed.push(e.message)
        continue
      }
      for (const s of list) {
        let url
        try {
          url = new URL(s.schoolUrl.trim())
        } catch {
          continue
        }
        if (url.protocol !== 'https:') {
          insecure++
          continue
        }
        const base = (url.origin + url.pathname).replace(/\/+$/, '')
        const name = s.name.replace(/\s+/g, ' ').trim()
        found.set(base + '|' + name, [name, town.name, base])
      }
    }
  }),
)
// Students type passwords into these addresses, so leave out any we cannot vouch for.
// A lapsed domain can be bought by anyone, and one address listed for schools in
// different towns means that at least one of them is wrong. Those students paste their own.
const dropped = { unresolved: [], shared: [] }
const resolver = new Resolver({ timeout: 4000, tries: 3 })
const hosts = [...new Set([...found.values()].map((s) => new URL(s[2]).hostname))]
const alive = new Set()
await Promise.all(
  Array.from({ length: 12 }, async () => {
    for (let host; (host = hosts.pop()); )
      for (const kind of ['resolve4', 'resolve6'])
        if (!alive.has(host) && (await resolver[kind](host).catch(() => [])).length) alive.add(host)
  }),
)
const townsAt = new Map()
for (const [, town, base] of found.values()) townsAt.set(base, (townsAt.get(base) ?? new Set()).add(town))
for (const [key, [name, , base]] of found) {
  const reason = !alive.has(new URL(base).hostname) ? 'unresolved' : townsAt.get(base).size > 1 ? 'shared' : null
  if (!reason) continue
  dropped[reason].push(`${name} (${base})`)
  found.delete(key)
}
const schools = [...found.values()].sort((a, b) => a[0].localeCompare(b[0], 'cs') || a[2].localeCompare(b[2]))
if (schools.length < 1500) throw new Error(`Only ${schools.length} schools, keeping the old file`)
await writeFile(new URL('../public/schools.json', import.meta.url), JSON.stringify(schools))
const expected = towns.reduce((n, t) => n + t.schoolCount, 0)
console.log({ towns: towns.length, expected, saved: schools.length, insecure, failed, dropped })

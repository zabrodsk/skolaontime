// Test-only transport. This runs in an isolated copy of the bundled CLI.
import { readFileSync, existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
const root = fileURLToPath(new URL('.', import.meta.url)).replace(/\/$/, '')
if (homedir() !== root || process.cwd() !== root || !existsSync(join(root, 'fixture-only')))
  throw Error('Missing fixture sandbox')
const sample = JSON.parse(readFileSync(join(root, 'demo.json'), 'utf8'))
globalThis.fetch = async (input, init) => {
  const request = new Request(input, init)
  const url = new URL(request.url)
  if (url.origin !== 'https://aplikace.skolaonline.cz') throw Error('Unexpected non-school request')
  if (url.pathname.endsWith('/connect/token')) {
    const form = new URLSearchParams(await request.text())
    if (form.get('username') !== 'fixture' || form.get('password') !== 'test-only-xyz')
      return Response.json({ error: 'invalid_grant' }, { status: 400 })
    return Response.json({ access_token: 'fixture-token', expires_in: 3600 })
  }
  if (request.headers.get('authorization') !== 'Bearer fixture-token')
    return new Response(null, { status: 401 })
  if (url.pathname.endsWith('/user')) return Response.json(sample.profile)
  if (url.pathname.endsWith('/marks/codeLists')) return Response.json(sample.terms)
  if (url.pathname.endsWith('/marks/bySubject')) {
    if (existsSync(join(root, 'change'))) sample.grades.subjects[0].marks[0].theme = 'PRIVATE DEMO'
    return Response.json(sample.grades)
  }
  if (url.pathname.endsWith('/homeworks')) return Response.json(sample.tasks)
  if (url.pathname.endsWith('/absences/inSubject')) return Response.json(sample.attendance)
  if (url.pathname.endsWith('/timeTable')) return Response.json({ days: [] })
  throw Error('Unexpected test request')
}

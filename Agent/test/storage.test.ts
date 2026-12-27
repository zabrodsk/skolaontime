import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, stat, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { digest } from '../src/api'
import { merge, prints, type Feed } from '../src/updates'

test('disk state is private, atomic, isolated and serialized across independent readers', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'skolaontime-test-'))
  const prev = process.env.HOME
  try {
    process.env.HOME = tmp
    const { disk } = await import('../src/storage')
    const scope = digest(['fictional', 'student'])
    const other = digest(['other'])
    assert.throws(() => disk('invalid'))
    const root = join(tmp, 'Library', 'Application Support', 'SkolaOnTime')
    const write = (value: string) =>
      disk(scope).transact(async (feed) => {
        merge(feed, [prints('homework', 'recent', [['fictionalid', value]])], Date.now())
      })
    await write('Fictional assignment')
    await Promise.all([write('title A'), write('title B'), write('title C')])
    await disk(other).transact(async (state) => assert.equal(state.seq, 0))
    const path = join(root, scope + '.json')
    const content = await readFile(path, 'utf8')
    assert.equal((JSON.parse(content) as Feed).seq, 3)
    assert.ok(!/fictionalid|Fictional assignment|title [ABC]/.test(content))
    assert.equal((await stat(path)).mode & 0o777, 0o600)
    assert.equal((await stat(root)).mode & 0o777, 0o700)
    assert.equal((await readdir(root)).length, 2)
    await assert.rejects(
      disk(scope).transact(async (state) => {
        state.seq = 99
        throw new Error('test')
      }),
    )
    assert.equal(await readFile(path, 'utf8'), content)
  } finally {
    if (prev == null) delete process.env.HOME
    else process.env.HOME = prev
    await rm(tmp, { recursive: true, force: true })
  }
})

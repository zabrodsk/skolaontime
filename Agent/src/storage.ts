import { mkdir, readFile, rename, writeFile, chmod } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { lock } from 'proper-lockfile'
import { Notice, type Link, type Vault } from './api'
import { emptyFeed, type Feed, type Repository } from './updates'

const root = join(homedir(), 'Library', 'Application Support', 'SkolaOnTime')
async function locked<T>(name: string, fn: () => Promise<T>): Promise<T> {
  await mkdir(root, { mode: 0o700, recursive: true })
  const release = await lock(root, {
    lockfilePath: join(root, name + '.lock'),
    stale: 60000,
    retries: { retries: 120, minTimeout: 150, maxTimeout: 500 },
  })
  try {
    return await fn()
  } finally {
    await release()
  }
}
export async function credential<T>(
  kind: 'school' | 'webhook' | 'grok' | 'muse',
  save?: T | null,
): Promise<T | null> {
  try {
    const { AsyncEntry } = await import('@napi-rs/keyring')
    const entry = new AsyncEntry('cz.skolaontime.mcp.v1', kind)
    if (save === null) {
      await entry.deleteCredential()
      return null
    }
    if (save !== undefined) {
      await entry.setPassword(JSON.stringify(save))
      return save
    }
    const value = await entry.getPassword()
    return value ? (JSON.parse(value) as T) : null
  } catch {
    throw new Notice('Could not access the Škola OnTime entry in the local Keychain. Unlock it and try again.')
  }
}
export const vault: Vault = {
  read: () => credential<Link>('school'),
  async write(link) {
    await credential<Link>('school', link)
  },
  lock: (fn) => locked('account', fn),
}
export function disk(scope: string): Repository {
  if (!/^[a-f0-9]{64}$/.test(scope)) throw new Error('Invalid scope')
  const file = join(root, scope + '.json')
  return {
    transact: (fn) =>
      locked('feed-' + scope, async () => {
        let feed: Feed
        try {
          feed = JSON.parse(await readFile(file, 'utf8'))
          if (feed.version !== 1) throw new Error()
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code !== 'ENOENT')
            throw new Notice('Could not read the change log. No alerts were sent.')
          feed = emptyFeed()
        }
        const result = await fn(feed)
        const temp = file + '.' + randomUUID() + '.tmp'
        await writeFile(temp, JSON.stringify(feed), { mode: 0o600, flag: 'wx' })
        await rename(temp, file)
        await chmod(file, 0o600)
        return result
      }),
  }
}

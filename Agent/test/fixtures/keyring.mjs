import { readFileSync, writeFileSync, existsSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
export class AsyncEntry {
  constructor(service, kind) {
    if (
      service !== 'cz.skolaontime.mcp.v1' ||
      !existsSync('fixture-only') ||
      !['school', 'grok', 'muse', 'webhook'].includes(kind)
    )
      throw Error('Unexpected mock storage')
    this.path = join(process.cwd(), kind + '.qa')
  }
  async setPassword(value) {
    writeFileSync(this.path, value, { mode: 0o600 })
  }
  async getPassword() {
    return existsSync(this.path) ? readFileSync(this.path, 'utf8') : null
  }
  async deleteCredential() {
    if (existsSync(this.path)) unlinkSync(this.path)
  }
}

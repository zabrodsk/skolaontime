import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { copyFile, mkdir, mkdtemp, rm, writeFile, readFile, realpath } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'

test(
  'Mac onboarding, activation, real child-process protocol and disconnect against offline doubles',
  { timeout: 15000, skip: process.platform !== 'darwin' },
  async () => {
    const root = await realpath(await mkdtemp(join(tmpdir(), 'skolaontime-cli-')))
    const from = (path: string) => fileURLToPath(new URL(path, import.meta.url))
    const options = {
      cwd: root,
      env: { SKOLAONTIME_GROK: '@fixture-grok', SKOLAONTIME_MUSE: '@fixture-muse', HOME: root, PATH: '/usr/bin:/bin', LANG: 'en_US.UTF-8', TERM: 'xterm-256color' },
    }
    const args = ['--import', join(root, 'fake-school.mjs'), join(root, 'dist', 'skolaontime.mjs')]
    const invoke = (command: string) =>
      promisify(execFile)(process.execPath, [...args, command], { ...options, timeout: 6000 })
    try {
      await mkdir(join(root, 'dist'))
      await mkdir(join(root, 'bin'))
      const storage = join(root, 'node_modules', '@napi-rs', 'keyring')
      await mkdir(storage, { recursive: true })
      await writeFile(join(root, 'fixture-only'), '')
      await copyFile(from('../dist/skolaontime.mjs'), join(root, 'dist', 'skolaontime.mjs'))
      await copyFile(from('../../Shared/Demo.json'), join(root, 'demo.json'))
      await copyFile(from('fixtures/school.mjs'), join(root, 'fake-school.mjs'))
      await copyFile(from('fixtures/bridge.mjs'), join(root, 'bin', 'b2b.mjs'))
      await copyFile(from('fixtures/keyring.mjs'), join(storage, 'index.mjs'))
      await writeFile(join(storage, 'package.json'), JSON.stringify({ type: 'module', main: 'index.mjs' }))
      // A real PTY exercises the hidden prompt. On macOS Python 3.9, pty.spawn
      // needs the same end-of-terminal signal that Unix PTYs normally raise.
      const runInTerminal = `import os, pty, sys
def read(fd):
    data = os.read(fd, 4096)
    if not data:
        raise OSError()
    return data
sys.exit(os.waitstatus_to_exitcode(pty.spawn(sys.argv[1:], master_read=read)))`
      const shell = spawn('/usr/bin/python3', ['-c', runInTerminal, process.execPath, ...args, 'connect'], {
        ...options,
        timeout: 7500,
      })
      const replies = [
        ['Uživatelské jméno:', 'fixture'],
        ['Heslo (skryté):', 'test-only-xyz'],
        ['účtu? [a/N]', 'n'],
        ['k MCP? [a/N]', 'a'],
        ['a Muse? [a/N]', 'a'],
        ['Enter zruší nastavení:', '1'],
        ['Výchozí [', 'grades'],
        ['Napiš ANO:', 'ANO'],
      ]
      let output = ''
      shell.stderr.on('data', (text: Buffer) => {
        output += text.toString()
      })
      shell.stdout.setEncoding('utf8')
      shell.stdout.on('data', (text: string) => {
        output += text
        if (replies.length && output.includes(replies[0][0])) {
          const [, value] = replies.shift()!
          shell.stdin.write(value + '\r')
        }
      })
      const [exit] = await once(shell, 'close')
      assert.equal(exit, 0, output.replaceAll('test-only-xyz', '*****').slice(-650))
      assert.equal(replies.length, 0)
      assert.ok(!output.includes('test-only-xyz'))
      const state = JSON.parse(await readFile(join(root, 'school.qa'), 'utf8'))
      assert.equal(state.messages, false)
      assert.equal(state.token.access, 'fixture-token')
      assert.ok(!JSON.stringify(state).includes('test-only-xyz'))
      assert.ok(existsSync(join(root, 'grok.qa')) && existsSync(join(root, 'muse.qa')))
      assert.equal(existsSync(join(root, 'events.txt')), false)
      await writeFile(join(root, 'change'), '')
      await invoke('check')
      const watcher = spawn(process.execPath, [...args, 'watch'], { ...options, timeout: 4500 })
      let result = ''
      watcher.stderr.on('data', (text: Buffer) => {
        result += text.toString()
      })
      watcher.stdout.setEncoding('utf8')
      watcher.stdout.on('data', (chunk: string) => {
        result += chunk
        if (result.includes('Muse · bot2bot přijal změnu.')) watcher.kill('SIGTERM')
      })
      await once(watcher, 'exit')
      assert.ok(
        result.includes('Grok Bot · bot2bot přijal změnu.') &&
          result.includes('Muse · bot2bot přijal změnu.'),
        result,
      )
      const evidence = await readFile(join(root, 'events.txt'), 'utf8')
      const sent = evidence
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line))
      assert.deepEqual(
        sent.map((s) => s.recipient),
        ['@fixture-grok', '@fixture-muse'],
      )
      assert.deepEqual(sent[0].data.topics, ['grades'])
      assert.equal(sent[0].data.eventId, sent[1].data.eventId)
      assert.ok(!/PRIVATE|fixture-token|Matematika|Alex/.test(evidence))
      for (const kind of ['grok', 'muse']) {
        const recipient = JSON.parse(await readFile(join(root, kind + '.qa'), 'utf8'))
        assert.equal(recipient.after, state.scope.slice(0, 12) + '.1')
      }
      await invoke('alerts-off')
      assert.equal(existsSync(join(root, 'school.qa')), true)
      for (const kind of ['grok', 'muse']) assert.equal(existsSync(join(root, kind + '.qa')), false)
      await invoke('disconnect')
      for (const entry of ['school', 'grok', 'muse'])
        assert.equal(existsSync(join(root, entry + '.qa')), false)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  },
)

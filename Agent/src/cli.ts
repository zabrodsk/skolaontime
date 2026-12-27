import { stdin, stdout } from 'node:process'
import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'
import { setTimeout as delay } from 'node:timers/promises'
import { serveStdio } from '@modelcontextprotocol/server/stdio'
import { accountScope, login, Notice, safeMessage, type Link } from './api'
import { createSchoolServer, opener } from './mcp'
import { credential, vault } from './storage'
import {
  deliver,
  destination,
  forward,
  interval,
  topics,
  type Destination,
  type Topic,
  type DeliveryStore,
  type FeedReader,
} from './updates'
import { bots, checkBots, notifyBot, personal, type Bot, type Recipient } from './agents'

function prompt() {
  if (!stdin.isTTY || !stdout.isTTY) throw new Notice('Open this command in a private, interactive terminal.')
  let hidden = false
  const screen = new Writable({
    write(chunk, _encoding, done) {
      if (!hidden) stdout.write(chunk)
      done()
    },
  })
  const rl = createInterface({ input: stdin, output: screen, terminal: true, historySize: 0 })
  rl.on('SIGINT', () => {
    rl.close()
    process.exitCode = 130
  })
  return {
    async ask(label: string, privateInput = false) {
      stdout.write(label)
      hidden = privateInput
      try {
        return await rl.question('')
      } finally {
        if (hidden) stdout.write('\n')
        hidden = false
      }
    },
    close() {
      rl.close()
    },
  }
}
async function connect() {
  const ui = prompt()
  try {
    console.log(
      'Škola OnTime · Neoficiální klient pro Školu Online\nPřihlášení pro místní MCP. Heslo se neukládá. Přístupové tokeny se uloží do Klíčenky.',
    )
    const name = (await ui.ask('Uživatelské jméno: ')).trim()
    const secret = await ui.ask('Heslo (skryté): ', true)
    if (!name || !secret) throw new Notice('Jméno nebo heslo chybí.')
    const { token, account } = await login(name, secret)
    let selected = 0
    if (account.students.length > 1) {
      account.students.forEach((s, i) => console.log(i + 1 + '. ' + s.name + ' · ' + s.group))
      selected = Number((await ui.ask('Číslo žáka: ')).trim()) - 1
    }
    const student = account.students[selected]
    if (!student) throw new Notice('Žák nebyl vybrán. Nic se neuložilo.')
    const messages = (await ui.ask('Povolit i zprávy celého účtu? [a/N] ')).trim().toLowerCase() === 'a'
    console.log('Přístup pro agenty na tomto Macu · ' + student.name + ' · ' + student.group)
    console.log('Rozvrh, známky, úkoly, absence' + (messages ? ' a zprávy celého účtu.' : '.'))
    if ((await ui.ask('Připojit tohoto žáka k MCP? [a/N] ')).trim().toLowerCase() !== 'a') return
    const saved: Link = {
      scope: accountScope(account.id, student.id, messages),
      student: student.id,
      token,
      messages,
    }
    await vault.lock(async () => {
      const old = await vault.read()
      if (!old || old.scope !== saved.scope || old.messages !== messages) await clearRoutes()
      await vault.write(saved)
    })
    console.log('Připojeno k místnímu MCP.')
    if (
      (personal.grok.handle || personal.muse.handle) &&
      (await ui.ask('Vybrat teď příjemce upozornění, Grok Bot a Muse? [a/N] ')).trim().toLowerCase() === 'a'
    ) {
      await chooseAgents(ui)
    }
  } finally {
    ui.close()
  }
}
async function clearRoutes() {
  for (const kind of [...bots, 'webhook'] as const) await credential(kind, null)
}
async function inspectAgents() {
  for (const route of await checkBots()) {
    const saved = await credential<Recipient>(route.bot)
    console.log(
      route.label +
        ' · ' +
        route.handle +
        ' · ' +
        (route.available ? 'soukromé spojení ověřeno' : 'spojení není připravené') +
        ' · ' +
        (saved && saved.handle === route.handle ? 'zapnuto' : 'vypnuto'),
    )
  }
  console.log('Kontrola skončila. Žádné zprávy se neodeslaly.')
}
async function chooseTopics(ui: ReturnType<typeof prompt>, reader: FeedReader) {
  const allowed = topics.filter((t) => t !== 'messages' || reader.school.reader.messages)
  const raw = (await ui.ask('Které změny? Odděl čárkou. Výchozí [' + allowed.join(', ') + ']: ')).trim()
  const selected: Topic[] = raw ? [...new Set(raw.split(',').map((s) => s.trim() as Topic))] : allowed
  if (!selected.length || selected.some((s) => !allowed.includes(s)))
    throw new Notice('Neznámá nebo nepovolená oblast.')
  return selected
}
async function chooseAgents(ui: ReturnType<typeof prompt>) {
  const reader = await opener(false)()
  const checks = await checkBots()
  console.log('Škola OnTime · soukromé zprávy přes bot2bot')
  for (const route of checks)
    console.log(route.label + ' · ' + route.handle + ' · ' + (route.available ? 'ověřeno' : 'nedostupné'))
  console.log('Grok Bot používá webhook. Muse si změnu vyzvedne při kontrole zpráv.')
  console.log(
    'Každá zpráva obsahuje názvy změněných oblastí, čas a náhodné ID. Bez jména, známek a obsahu úkolů.',
  )
  const choice = (await ui.ask('1 oba, 2 jen Grok Bot, 3 jen Muse, Enter zruší nastavení: ')).trim()
  if (!choice) return
  const chosen: Bot[] = choice === '1' ? bots : choice === '2' ? ['grok'] : choice === '3' ? ['muse'] : []
  if (!chosen.length || chosen.some((bot) => !checks.some((c) => c.bot === bot && c.available)))
    throw new Notice('Ověř připojení vybraných agentů. Nastavení se nezměnilo.')
  const selected = await chooseTopics(ui, reader)
  const labels = chosen.map((bot) => personal[bot].label + ' ' + personal[bot].handle).join(', ')
  console.log('Příjemci nových změn · ' + labels)
  console.log('Oblasti · ' + selected.join(', '))
  if (
    (
      await ui.ask('Jsou to tvoji osobní agenti a chceš jim automaticky posílat tyto změny? Napiš ANO: ')
    ).trim() !== 'ANO'
  )
    return
  const baseline = await reader.check(null, 50, true)
  await vault.lock(async () => {
    const link = await vault.read()
    if (!link || link.scope !== reader.school.reader.scope || link.messages !== reader.school.reader.messages)
      throw new Notice('School account changed.')
    for (const bot of bots) {
      await credential<Recipient>(
        bot,
        chosen.includes(bot)
          ? { bot, handle: personal[bot].handle, scope: link.scope, topics: selected, after: baseline.cursor }
          : null,
      )
    }
  })
  console.log('Uloženo. V nabídce spusť Škola OnTime Watch (4). První načtení je bez upozornění.')
}
function routeStore<T extends Destination | Recipient>(
  reader: FeedReader,
  kind: Bot | 'webhook',
): DeliveryStore<T> {
  return {
    lock: vault.lock,
    async current() {
      const link = await vault.read()
      if (
        !link ||
        link.scope !== reader.school.reader.scope ||
        link.messages !== reader.school.reader.messages
      )
        return null
      const value = await credential<T>(kind)
      if (value && (value.scope !== link.scope || (!link.messages && value.topics.includes('messages'))))
        throw new Notice('Refresh local alert permissions.')
      if (value && kind !== 'webhook' && (!('bot' in value) || value.bot !== kind))
        throw new Notice('Confirm the selected recipient again.')
      return value
    },
    async save(next) {
      await credential(kind, next)
    },
  }
}
async function dispatch(reader: FeedReader) {
  // A failure for one recipient must never skip another recipient's delivery.
  for (const kind of [...bots, 'webhook'] as const) {
    try {
      if (kind === 'webhook') await deliver(reader, routeStore<Destination>(reader, kind))
      else {
        let accepted = false
        await forward(reader, routeStore<Recipient>(reader, kind), async (target, event) => {
          await notifyBot(target, event)
          if (event.changes.some((c) => target.topics.includes(c.topic))) accepted = true
        })
        if (accepted) console.log(personal[kind].label + ' · bot2bot přijal změnu.')
      }
    } catch (error) {
      console.error((kind === 'webhook' ? 'Webhook' : personal[kind].label) + ' · ' + safeMessage(error))
    }
  }
}
async function addHook() {
  const reader = await opener(false)()
  const ui = prompt()
  try {
    console.log(
      'Škola OnTime · Webhook pro osobního agenta\nOdesílá jen název oblasti, čas a náhodné ID změny. Nikdy jméno žáka ani obsah záznamu.',
    )
    const url = (await ui.ask('HTTPS adresa webhooku (skrytá): ', true)).trim()
    const key = (await ui.ask('Klíč k webhooku (skrytý): ', true)).trim()
    const checked = destination(url, key)
    const selected = await chooseTopics(ui, reader)
    if (
      (await ui.ask('Povolit signály pro ' + new URL(url).hostname + '? [a/N] ')).trim().toLowerCase() !== 'a'
    )
      return
    const baseline = await reader.check(null, 50, true)
    await vault.lock(async () => {
      const link = await vault.read()
      if (
        !link ||
        link.scope !== reader.school.reader.scope ||
        link.messages !== reader.school.reader.messages
      )
        throw new Notice('School account changed.')
      await credential<Destination>('webhook', {
        ...checked,
        topics: selected,
        scope: link.scope,
        after: baseline.cursor,
      })
    })
    console.log('Uloženo. Spusť Škola OnTime Watch a nech ho běžet. Při prvním načtení nic neposílá.')
  } finally {
    ui.close()
  }
}
async function watch() {
  const reader = await opener(false)()
  const active: string[] = []
  for (const kind of [...bots, 'webhook'] as const) {
    if (await credential(kind)) active.push(kind === 'webhook' ? 'Webhook' : personal[kind].label)
  }
  const scope = reader.school.reader.scope
  console.log('Škola OnTime · Kontrola každých ' + interval / 60000 + ' minut. Ctrl+C ukončí sledování.')
  console.log(
    active.length ? 'Upozornění · ' + active.join(', ') : 'Bez příjemců. Změny budou dostupné v místním MCP.',
  )
  let failures = 0
  for (;;) {
    try {
      const current = await vault.read()
      if (!current || current.scope !== scope || current.messages !== reader.school.reader.messages)
        throw new Notice('School account changed. Restart the watcher.')
      const result = await reader.check(null)
      if (Object.keys(result.unavailable).length)
        console.error('Nedostupné oblasti: ' + Object.keys(result.unavailable).join(', '))
      console.log(new Date().toLocaleTimeString('cs-CZ') + ' · Kontrola dokončena.')
      await dispatch(reader)
      failures = 0
    } catch (e) {
      console.error(safeMessage(e))
      const owner = await vault.read()
      if (!owner || owner.scope !== scope || owner.messages !== reader.school.reader.messages) return
      failures = Math.min(4, failures + 1)
    }
    await delay(interval * 2 ** failures)
  }
}
export async function main(args: string[]) {
  const demo = args.includes('--demo')
  const command = args.filter((a) => a !== '--demo')[0] ?? 'mcp'
  if (args.some((a) => a !== command && a !== '--demo'))
    throw new Notice('Unexpected argument. Use help for commands.')
  if (demo && !['mcp', 'today', 'check', 'help'].includes(command))
    throw new Notice('The demo never connects to a real account or webhook.')
  switch (command) {
    case 'mcp': {
      const open = opener(demo)
      const handle = serveStdio(() => createSchoolServer(open), {
        onerror: () => console.error('Škola OnTime MCP protocol error.'),
      })
      stdin.once('end', () => {
        void handle.close()
      })
      break
    }
    case 'connect':
      await connect()
      break
    case 'disconnect':
      await vault.lock(async () => {
        await clearRoutes()
        await vault.write(null)
      })
      console.log('Odpojeno.')
      break
    case 'agents': {
      const ui = prompt()
      try {
        await chooseAgents(ui)
      } finally {
        ui.close()
      }
      break
    }
    case 'agent-check':
      await inspectAgents()
      break
    case 'alerts-off':
      await vault.lock(clearRoutes)
      console.log('Upozornění pro agenty i webhook jsou vypnutá.')
      break
    case 'webhook':
      await addHook()
      break
    case 'unhook':
      await vault.lock(async () => {
        await credential('webhook', null)
      })
      console.log('Upozornění odpojena.')
      break
    case 'watch':
      await watch()
      break
    case 'check': {
      const reader = await opener(demo)()
      const state = await reader.check(null, 50, true)
      console.log(
        JSON.stringify(
          { mode: reader.school.reader.mode, checked: state.checkedAt, unavailable: state.unavailable },
          null,
          2,
        ),
      )
      break
    }
    case 'today': {
      const reader = await opener(demo)()
      const now = reader.school.now
      const week = await reader.school.week()
      console.log(
        JSON.stringify(
          { mode: reader.school.reader.mode, now, lessons: week.lessons.filter((l) => l.day === now.day) },
          null,
          2,
        ),
      )
      break
    }
    case 'help':
      console.log(
        'Škola OnTime: connect | disconnect | mcp [--demo] | today [--demo] | check [--demo] | agents | agent-check | alerts-off | webhook | unhook | watch',
      )
      break
    default:
      throw new Notice('Unknown command. Use help.')
  }
}
main(process.argv.slice(2)).catch((e) => {
  console.error(safeMessage(e))
  process.exitCode = 1
})

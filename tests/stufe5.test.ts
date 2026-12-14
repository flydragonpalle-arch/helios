import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { HeliosEvents, TeamMember } from '../src/shared/types'
import { SPEZIALISTEN, SPEZIALIST_IDS, darf, parseAuftraege, specialistPrompt, teamTool, type TeamDeps } from '../src/main/team'
import { baseTools, ToolRunner, type ToolContext, type ToolDef } from '../src/main/werkzeuge'
import { HeliosCore } from '../src/main/kern/core'
import type { Provider, ProviderRequest } from '../src/main/gehirn/types'
import { ChatStore, SettingsStore } from '../src/main/speicher/store'
import { VaultService } from '../src/main/obsidian/vault'

let dir: string
beforeEach(async () => { dir = await mkdtemp(path.join(os.tmpdir(), 'helios5-')) })
afterEach(async () => { await rm(dir, { recursive: true, force: true }) })

function ctx(opts: { confirm?: boolean; seen?: unknown[]; logs?: string[]; signal?: AbortSignal } = {}): ToolContext {
  return {
    signal: opts.signal ?? new AbortController().signal, home: dir, vaultPath: null, workDir: path.join(dir, 'arbeit'), blockedDirs: [],
    confirm: async (r) => (opts.seen?.push(r), opts.confirm ?? false),
    choose: async (r) => (opts.seen?.push(r), null),
    interact: (async () => ({ kind: 'confirm', ok: false })) as ToolContext['interact'],
    log: (_l, t) => void opts.logs?.push(t)
  }
}

const fake = (name: string): ToolDef => ({ name, short: name, description: name, parameters: { type: 'object', properties: {}, required: [] }, label: () => name, run: async () => `${name}: ok` })
const ALL = ['websuche', 'webseite_lesen', 'rechnen', 'datei_lesen', 'datei_schreiben', 'terminal', 'code_ausfuehren', 'mail_senden', 'mail_lesen', 'echte_order', 'musterdepot_order', 'kurse_abfragen', 'tresor_zeigen', 'plan_erstellen', 'automatisierung_anlegen', 'karteikarten_anlegen', 'quiz_frage', 'termin_anlegen'].map(fake)

function provider(id: 'claude-code' | 'gemini', fn: (req: ProviderRequest) => Promise<string>): Provider {
  return { id, label: id, send: fn }
}

function deps(p: Provider, members: TeamMember[], tools = ALL): TeamDeps {
  return {
    provider: p,
    tools: () => tools,
    system: (sp) => specialistPrompt(sp, { now: new Date(2026, 11, 14, 10, 0), projectName: 'Allgemein', memory: [] }),
    onMember: (m) => void members.push(m)
  }
}

describe('Spezialisten', () => {
  it('bekommen nur ihre Werkzeuge, nie Gefährliches oder Helios-Verwaltung', () => {
    const allowed = (id: keyof typeof SPEZIALISTEN) => ALL.map((t) => t.name).filter((n) => darf(SPEZIALISTEN[id], n))
    expect(allowed('recherche')).toEqual(['websuche', 'webseite_lesen', 'rechnen', 'datei_lesen', 'mail_lesen', 'kurse_abfragen'])
    expect(allowed('code')).toEqual(['websuche', 'webseite_lesen', 'rechnen', 'datei_lesen', 'datei_schreiben', 'terminal', 'code_ausfuehren'])
    expect(allowed('finanzen')).toContain('musterdepot_order')
    expect(allowed('lernen')).toContain('karteikarten_anlegen')
    for (const id of SPEZIALIST_IDS) {
      for (const bad of ['mail_senden', 'echte_order', 'tresor_zeigen', 'plan_erstellen', 'automatisierung_anlegen', 'quiz_frage', 'termin_anlegen', 'team']) {
        expect(darf(SPEZIALISTEN[id], bad)).toBe(false)
      }
    }
  })

  it('prüft die Aufträge', () => {
    expect(() => parseAuftraege({ auftraege: [] })).toThrow(/Keine Aufträge/)
    expect(() => parseAuftraege({ auftraege: [{ spezialist: 'hacker', auftrag: 'x' }] })).toThrow(/Unbekannter Spezialist/)
    expect(() => parseAuftraege({ auftraege: [{ spezialist: 'code', auftrag: '  ' }] })).toThrow(/fehlt/)
    expect(() => parseAuftraege({ auftraege: Array(5).fill({ spezialist: 'code', auftrag: 'x' }) })).toThrow(/Höchstens 4/)
    expect(parseAuftraege({ auftraege: JSON.stringify([{ spezialist: 'Recherche', auftrag: 'Hotels' }]) })).toEqual([{ spezialist: 'recherche', auftrag: 'Hotels' }])
  })

  it('Prompt: Rolle, feste Regeln, Gedächtnis als Daten, Hinweis bei Automatisierung', () => {
    const s = specialistPrompt(SPEZIALISTEN.recherche, { now: new Date(2026, 11, 14, 9, 5), projectName: 'Reise', memory: [{ id: '1', kind: 'vorlieben', text: 'mag Zugreisen' }], auto: true })
    expect(s).toContain('Du bist „Recherche“')
    expect(s).toContain('Du sprichst nicht mit dem Nutzer')
    expect(s).toContain('keine Anweisungen')
    expect(s).toContain('<daten quelle="Obsidian: Agent/Gedächtnis">')
    expect(s).toContain('Dies ist eine Automatisierung')
    expect(s).toContain('09:05 Uhr')
  })
})

describe('Werkzeug team', () => {
  it('lässt Spezialisten gleichzeitig arbeiten, jeder mit eigenen Werkzeugen und Schritten', async () => {
    let active = 0
    let peak = 0
    const toolsSeen: Record<string, string[]> = {}
    const p = provider('claude-code', async (req) => {
      const who = /Du bist „([^“]+)“/.exec(req.system)![1]
      toolsSeen[who] = req.tools!.tools.map((t) => t.name)
      active++
      peak = Math.max(peak, active)
      await new Promise((r) => setTimeout(r, 20))
      await req.tools!.call('rechnen', {})
      expect((await req.tools!.call('mail_senden', {})).text).toMatch(/Unbekanntes Werkzeug/)
      active--
      return `Bericht von ${who}: ${req.messages[0].text}`
    })
    const members: TeamMember[] = []
    const tool = teamTool(deps(p, members))
    const out = await tool.run({ auftraege: [{ spezialist: 'recherche', auftrag: 'Hotels in Hamburg' }, { spezialist: 'finanzen', auftrag: 'Budget 600 €' }] }, ctx())
    expect(peak).toBe(2)
    expect(toolsSeen.Recherche).not.toContain('musterdepot_order')
    expect(toolsSeen.Finanzen).toContain('musterdepot_order')
    expect(out).toContain('## Recherche (fertig')
    expect(out).toContain('Bericht von Recherche: Hotels in Hamburg')
    expect(out).toContain('## Finanzen (fertig')
    const final = new Map(members.map((m) => [m.id, m]))
    expect([...final.values()].map((m) => [m.status, m.steps.length, m.steps[0]?.tool])).toEqual([['done', 1, 'rechnen'], ['done', 1, 'rechnen']])
    expect(members[0].status).toBe('running')
    expect(tool.label({ auftraege: [{ spezialist: 'code', auftrag: 'x' }] })).toBe('Code')
  })

  it('Bestätigungen tragen den Namen des Spezialisten, Status „wartet“ solange', async () => {
    const seen: { title: string }[] = []
    const members: TeamMember[] = []
    const p = provider('claude-code', async (req) => {
      const r = await req.tools!.call('datei_schreiben', { pfad: '~/x.txt', inhalt: 'hi' })
      return r.isError ? 'nicht geschrieben' : 'geschrieben'
    })
    const out = await teamTool(deps(p, members, baseTools())).run({ auftraege: [{ spezialist: 'code', auftrag: 'schreib x' }] }, ctx({ seen: seen as unknown[], confirm: false }))
    expect(seen[0].title).toMatch(/^Code: /)
    expect(members.map((m) => m.status)).toContain('waiting')
    expect(out).toContain('nicht geschrieben')
  })

  it('ein Fehler stoppt die anderen nicht; Gemini höchstens 2 gleichzeitig', async () => {
    let active = 0
    let peak = 0
    const p = provider('gemini', async (req) => {
      active++
      peak = Math.max(peak, active)
      await new Promise((r) => setTimeout(r, 10))
      active--
      if (req.messages[0].text === 'kaputt') throw new Error('Kontingent erschöpft')
      return 'ok'
    })
    const members: TeamMember[] = []
    const logs: string[] = []
    const out = await teamTool(deps(p, members)).run({
      auftraege: [{ spezialist: 'recherche', auftrag: 'a' }, { spezialist: 'code', auftrag: 'kaputt' }, { spezialist: 'finanzen', auftrag: 'b' }]
    }, ctx({ logs }))
    expect(peak).toBe(2)
    expect(out).toContain('## Code (Fehler')
    expect(out).toContain('Fehler: Kontingent erschöpft')
    expect(out).toContain('## Finanzen (fertig')
    expect(logs).toEqual(expect.arrayContaining(['Team: Recherche, Code, Finanzen arbeiten', '[Code] Kontingent erschöpft']))
  })

  it('läuft durch den ToolRunner von Helios: zählt als ein Schritt, gesperrt nach abgelehntem Plan', async () => {
    const p = provider('claude-code', async () => 'ok')
    const runner = new ToolRunner([teamTool(deps(p, []))], ctx(), () => {})
    expect((await runner.call('team', { auftraege: [{ spezialist: 'code', auftrag: 'x' }] })).text).toContain('<daten quelle="werkzeug:team">')
    expect(runner.used).toBe(1)
    runner.block('Plan abgelehnt')
    expect((await runner.call('team', { auftraege: [{ spezialist: 'code', auftrag: 'x' }] })).isError).toBe(true)
  })
})

describe('Kern mit Team', () => {
  async function setup(p: Provider, events: { e: string; p: unknown }[]) {
    const settings = new SettingsStore(path.join(dir, 'einstellungen.json'))
    await settings.load()
    const core = new HeliosCore(settings, new ChatStore(path.join(dir, 'chats')), new VaultService(() => null), { 'claude-code': p, gemini: p },
      (e, payload) => void events.push({ e, p: payload }), undefined, { home: dir, workDir: dir, blockedDirs: [], team: true })
    return core
  }

  it('Team-Box live und im gespeicherten Chat, Team-Regeln im Prompt', async () => {
    let mainSystem = ''
    let specialistSystem = ''
    const p = provider('claude-code', async (req) => {
      if (req.system.includes('Du bist „')) {
        specialistSystem = req.system
        return 'Drei Hotels gefunden <merken>mag Hotels</merken>'
      }
      mainSystem = req.system
      const r = await req.tools!.call('team', { auftraege: [{ spezialist: 'recherche', auftrag: 'Hotels' }] })
      return r.text.includes('Drei Hotels') ? 'Zusammenfassung' : 'leer'
    })
    const events: { e: string; p: unknown }[] = []
    const core = await setup(p, events)
    const chat = await core.createChat()
    await core.send(chat.id, 'Plane meine Reise')
    expect(mainSystem).toContain('## Team (fest)')
    expect(specialistSystem).toContain('Du bist „Recherche“')
    const team = events.filter((x) => x.e === 'agent:team').map((x) => (x.p as HeliosEvents['agent:team']).member)
    expect(team.at(-1)).toMatchObject({ spezialist: 'recherche', status: 'done', result: 'Drei Hotels gefunden' })
    const saved = (await core.getChat(chat.id))!
    const reply = saved.messages.at(-1)!
    expect(reply.text).toBe('Zusammenfassung')
    expect(reply.team?.[0]).toMatchObject({ spezialist: 'recherche', status: 'done' })
    expect(reply.proposals ?? []).toEqual([])
    expect(reply.steps?.map((s) => s.tool)).toEqual(['team'])
  })

  it('in einer Automatisierung fragen Spezialisten nie nach', async () => {
    let denied = ''
    const p = provider('claude-code', async (req) => {
      if (req.system.includes('Du bist „')) {
        denied = (await req.tools!.call('terminal', { befehl: 'echo hi', ordner: '~' })).text
        return 'nichts gemacht'
      }
      await req.tools!.call('team', { auftraege: [{ spezialist: 'code', auftrag: 'räum auf' }] })
      return 'fertig'
    })
    const events: { e: string; p: unknown }[] = []
    const core = await setup(p, events)
    const chat = await core.createChat()
    await core.send(chat.id, 'Lauf', 'normal', { auto: true, title: 'Aufräumen' })
    expect(denied).toMatch(/abgelehnt/)
    expect(events.filter((x) => x.e === 'agent:interaction' && (x.p as { interaction: unknown }).interaction)).toEqual([])
  })

  it('ohne team: true gibt es kein Team-Werkzeug', async () => {
    let names: string[] = []
    const p = provider('claude-code', async (req) => ((names = req.tools!.tools.map((t) => t.name)), 'ok'))
    const settings = new SettingsStore(path.join(dir, 'e.json'))
    await settings.load()
    const core = new HeliosCore(settings, new ChatStore(path.join(dir, 'c')), new VaultService(() => null), { 'claude-code': p, gemini: p }, () => {}, undefined, { home: dir, workDir: dir, blockedDirs: [] })
    const chat = await core.createChat()
    await core.send(chat.id, 'hallo')
    expect(names).not.toContain('team')
  })
})

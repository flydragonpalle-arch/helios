import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { ToolStep } from '../src/shared/types'
import { baseTools, HARD_MAX_STEPS, MAX_STEPS, ToolRunner, type ConfirmRequest, type ToolContext } from '../src/main/werkzeuge'
import { readAccess, writeAccess } from '../src/main/werkzeuge/dateien'
import { HeliosMcpServer } from '../src/main/werkzeuge/mcpServer'
import { calculate } from '../src/main/werkzeuge/rechner'
import { htmlToText, assertPublicUrl } from '../src/main/werkzeuge/web'

describe('Rechner', () => {
  it('rechnet mit Vorrang, Potenzen und Funktionen', () => {
    expect(calculate('2 + 3 * 4')).toBe(14)
    expect(calculate('2^3^2')).toBe(512)
    expect(calculate('-(4 - 6) * 2')).toBe(4)
    expect(calculate('round(1250 * 1.035^10, 2)')).toBe(1763.25)
    expect(calculate('max(1, 7, 3) + sqrt(16) + 10 % 3')).toBe(12)
    expect(calculate('2 * pi')).toBeCloseTo(6.2832, 4)
  })
  it('lehnt Code und Unsinn ab', () => {
    expect(() => calculate('process.exit()')).toThrow()
    expect(() => calculate('1 / 0')).toThrow(/endliche/)
    expect(() => calculate('(1 + 2')).toThrow(/Klammer/)
  })
})

describe('Webseiten', () => {
  it('macht aus HTML lesbaren Text', () => {
    const r = htmlToText('<html><head><title>Wetter &amp; mehr</title><script>alert(1)</script></head><body><h1>Berlin</h1><p>4&nbsp;&deg;C &#8211; bew&ouml;lkt</p><ul><li>Wind</li></ul></body></html>')
    expect(r.title).toBe('Wetter & mehr')
    expect(r.text).toContain('Berlin')
    expect(r.text).toContain('bewölkt')
    expect(r.text).not.toContain('alert')
  })
  it('sperrt Adressen im eigenen Netz', async () => {
    await expect(assertPublicUrl('http://127.0.0.1:8080/x')).rejects.toThrow(/eigenen Netz/)
    await expect(assertPublicUrl('http://localhost/')).rejects.toThrow(/eigenen Netz/)
    await expect(assertPublicUrl('http://192.168.1.1/')).rejects.toThrow(/eigenen Netz/)
    await expect(assertPublicUrl('file:///etc/passwd')).rejects.toThrow(/http/)
  })
})

describe('Dateiregeln', () => {
  let home: string
  let ctx: Pick<ToolContext, 'home' | 'vaultPath' | 'blockedDirs' | 'workDir'>
  beforeEach(async () => {
    home = await mkdtemp(path.join(os.tmpdir(), 'helios-home-'))
    const vault = path.join(home, 'Documents', 'Gedächtnis')
    await mkdir(path.join(vault, 'Agent'), { recursive: true })
    await mkdir(path.join(home, '.ssh'), { recursive: true })
    await writeFile(path.join(home, '.ssh', 'id_ed25519'), 'GEHEIM')
    ctx = { home, vaultPath: vault, blockedDirs: [path.join(home, 'Library', 'Application Support', 'Helios')], workDir: path.join(home, 'Library', 'Application Support', 'Helios', 'arbeitsordner') }
  })
  afterEach(() => rm(home, { recursive: true, force: true }))

  it('Lesen: frei, fragen, gesperrt', async () => {
    expect((await readAccess('~/Projekte/app/main.py', ctx)).access).toBe('frei')
    expect((await readAccess('~/Documents/Gedächtnis/Agent/Chats/x.md', ctx)).access).toBe('frei')
    expect((await readAccess('~/Documents/Gedächtnis/Tagebuch.md', ctx)).access).toBe('fragen')
    expect((await readAccess('~/documents/gedächtnis/Tagebuch.md', ctx)).access).toBe('fragen')
    expect((await readAccess('~/Library/Preferences/x.plist', ctx)).access).toBe('fragen')
    expect((await readAccess('~/.zshrc', ctx)).access).toBe('fragen')
    expect((await readAccess('~/.config/app.json', ctx)).access).toBe('fragen')
    expect((await readAccess('/etc/hosts', ctx)).access).toBe('fragen')
    expect((await readAccess('~/.ssh/id_ed25519', ctx)).access).toBe('gesperrt')
    // Stufe 8: ganzer Vault frei (nur mit Claude), Schreiben außerhalb von Agent/ weiter mit Nachfrage
    expect((await readAccess('~/Documents/Gedächtnis/Tagebuch.md', { ...ctx, vaultOpen: true })).access).toBe('frei')
    expect((await readAccess('~/.zshrc', { ...ctx, vaultOpen: true })).access).toBe('fragen')
    expect((await writeAccess('~/Documents/Gedächtnis/Tagebuch.md', { ...ctx, vaultOpen: true })).access).toBe('fragen')
    expect((await readAccess('~/Projekte/app/.env', ctx)).access).toBe('gesperrt')
    expect((await readAccess('~/Library/Keychains/login.keychain-db', ctx)).access).toBe('gesperrt')
    expect((await readAccess('~/Library/Application Support/Helios/geheimnisse.json', ctx)).access).toBe('gesperrt')
    expect((await readAccess('~/Library/Application Support/Helios/arbeitsordner/ergebnis.csv', ctx)).access).toBe('frei')
    expect((await readAccess('~/Projekte/../.ssh/id_ed25519', ctx)).access).toBe('gesperrt')
  })
  it('Symlinks führen nicht an der Sperre vorbei', async () => {
    await mkdir(path.join(home, 'Projekte'), { recursive: true })
    await symlink(path.join(home, '.ssh'), path.join(home, 'Projekte', 'harmlos'))
    expect((await readAccess('~/Projekte/harmlos/id_ed25519', ctx)).access).toBe('gesperrt')
    await symlink(path.join(home, 'Documents', 'Gedächtnis'), path.join(home, 'Projekte', 'notizen'))
    expect((await readAccess('~/Projekte/notizen/Tagebuch.md', ctx)).access).toBe('fragen')
  })
  it('Schreiben: Agent/ frei, sonst fragen, außerhalb gesperrt', async () => {
    expect((await writeAccess('~/Documents/Gedächtnis/Agent/Notiz.md', ctx)).access).toBe('frei')
    expect((await writeAccess('~/Projekte/neu.txt', ctx)).access).toBe('fragen')
    expect((await writeAccess('/etc/hosts', ctx)).access).toBe('gesperrt')
    expect((await writeAccess('~/.ssh/authorized_keys', ctx)).access).toBe('gesperrt')
  })
})

describe('Werkzeuge mit Bestätigung', () => {
  let home: string
  let asked: ConfirmRequest[]
  let answer: boolean
  let steps: ToolStep[]
  let runner: ToolRunner
  beforeEach(async () => {
    home = await mkdtemp(path.join(os.tmpdir(), 'helios-run-'))
    await mkdir(path.join(home, 'Projekte'), { recursive: true })
    await writeFile(path.join(home, 'Projekte', 'daten.csv'), 'monat,umsatz\njan,100\nfeb,150\n')
    asked = []
    answer = true
    steps = []
    const ctx: ToolContext = {
      signal: new AbortController().signal, home, vaultPath: null, workDir: path.join(home, '.helios-arbeit'), blockedDirs: [],
      confirm: async (r) => { asked.push(r); return answer },
      choose: async () => null, interact: async () => { throw new Error('keine Eingabe im Test') },
      log: () => {}
    }
    runner = new ToolRunner(baseTools(), ctx, (s) => {
      const i = steps.findIndex((x) => x.id === s.id)
      if (i >= 0) steps[i] = s
      else steps.push(s)
    })
  })
  afterEach(() => rm(home, { recursive: true, force: true }))

  it('Lesen ohne Nachfrage, Ergebnis als <daten>', async () => {
    const r = await runner.call('datei_lesen', { pfad: '~/Projekte/daten.csv' })
    expect(r.isError).toBe(false)
    expect(r.text).toMatch(/^<daten quelle="werkzeug:datei_lesen">/)
    expect(r.text).toContain('feb,150')
    expect(asked).toHaveLength(0)
    expect(steps[0]).toMatchObject({ tool: 'datei', status: 'ok' })
  })
  it('Schreiben fragt; Ablehnung ändert nichts', async () => {
    answer = false
    const r = await runner.call('datei_schreiben', { pfad: '~/Projekte/neu.txt', inhalt: 'hallo' })
    expect(r.isError).toBe(true)
    expect(asked[0].title).toBe('Neue Datei anlegen?')
    expect(steps[0].status).toBe('denied')
    await expect(readFile(path.join(home, 'Projekte', 'neu.txt'), 'utf8')).rejects.toThrow()
    answer = true
    expect((await runner.call('datei_schreiben', { pfad: '~/Projekte/neu.txt', inhalt: 'hallo' })).isError).toBe(false)
    expect(await readFile(path.join(home, 'Projekte', 'neu.txt'), 'utf8')).toBe('hallo')
  })
  it('Code läuft erst nach [j] und liefert die Ausgabe', async () => {
    const r = await runner.call('code_ausfuehren', { sprache: 'javascript', code: 'console.log(6 * 7)' })
    expect(asked[0].detail).toBe('console.log(6 * 7)')
    expect(r.text).toContain('Exit-Code: 0')
    expect(r.text).toContain('42')
  })
  it('Terminal: sudo gesperrt, Befehl im Ordner', async () => {
    expect((await runner.call('terminal', { befehl: 'sudo rm -rf /', ordner: '~' })).text).toMatch(/sudo/)
    expect(asked).toHaveLength(0)
    const r = await runner.call('terminal', { befehl: 'ls', ordner: '~/Projekte' })
    expect(r.text).toContain('daten.csv')
  })
  it('Schrittgrenze: nach 15 Schritten fragen, bei nein Schluss', async () => {
    answer = false
    for (let i = 0; i < MAX_STEPS; i++) expect((await runner.call('rechnen', { ausdruck: '1+1' })).isError).toBe(false)
    const r = await runner.call('rechnen', { ausdruck: '1+1' })
    expect(asked).toEqual([expect.objectContaining({ tool: 'grenze' })])
    expect(r.isError).toBe(true)
    expect(r.text).toMatch(/Schrittgrenze/)
  })
  it('Schrittgrenze: bei ja je 15 weitere, höchstens 60', async () => {
    answer = true
    for (let i = 0; i < HARD_MAX_STEPS; i++) expect((await runner.call('rechnen', { ausdruck: '1+1' })).isError).toBe(false)
    expect(asked.filter((a) => a.tool === 'grenze')).toHaveLength(3)
    const r = await runner.call('rechnen', { ausdruck: '1+1' })
    expect(r.isError).toBe(true)
    expect(asked.filter((a) => a.tool === 'grenze')).toHaveLength(3)
    expect(runner.external('websuche', 'x')).toBe(false)
  })
  it('Gesperrt nach abgelehntem Plan; Verwaltungs-Werkzeuge zählen nicht', async () => {
    const meta = { name: 'notiz', short: 'n', meta: true, description: '', parameters: { type: 'object' as const, properties: {}, required: [] }, label: () => '', run: async () => 'ok' }
    const r2 = new ToolRunner([...baseTools(), meta], (runner as unknown as { ctx: ToolContext }).ctx, (s) => steps.push(s))
    for (let i = 0; i < 30; i++) await r2.call('notiz')
    expect(r2.used).toBe(0)
    expect(steps).toHaveLength(0)
    r2.block('Plan abgelehnt.')
    expect(await r2.call('rechnen', { ausdruck: '1' })).toEqual({ text: 'Plan abgelehnt.', isError: true })
    expect((await r2.call('notiz')).isError).toBe(false)
  })
})

describe('Werkzeug-Schnittstelle für Claude Code (MCP)', () => {
  let server: HeliosMcpServer
  afterEach(() => server.stop())

  it('funktioniert mit einem echten MCP-Client', async () => {
    server = new HeliosMcpServer()
    const runner = new ToolRunner(baseTools(), {
      signal: new AbortController().signal, home: os.tmpdir(), vaultPath: null, workDir: os.tmpdir(), blockedDirs: [],
      confirm: async () => true, choose: async () => null, interact: async () => { throw new Error('keine Eingabe im Test') },
      log: () => {}
    }, () => {})
    const session = await server.open(runner)
    const client = new Client({ name: 'test', version: '1.0.0' })
    await client.connect(new StreamableHTTPClientTransport(new URL(session.url)))
    const { tools } = await client.listTools()
    expect(tools.map((t) => t.name)).toEqual(expect.arrayContaining(['rechnen', 'datei_lesen', 'code_ausfuehren', 'terminal']))
    const r = await client.callTool({ name: 'rechnen', arguments: { ausdruck: '6*7' } })
    expect((r.content as { text: string }[])[0].text).toContain('6*7 = 42')
    await client.close()

    // Nach der Anfrage ist die Adresse ungültig; fremde Adressen sowieso.
    session.close()
    const res = await fetch(session.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' })
    expect(res.status).toBe(404)
  })
})

import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { HeliosEvents } from '../src/shared/types'
import { HeliosCore, makeTitle } from '../src/main/kern/core'
import { extractProposals, hidePartialMarker } from '../src/main/gedaechtnis/markers'
import { addMemoryLine, editMemoryLine, looksSensitive, parseMemory } from '../src/main/gedaechtnis/memory'
import { buildSystemPrompt, transcriptText, wrapData } from '../src/main/persoenlichkeit/prompt'
import { claudeArgs, cleanEnv, handleStreamLine, type StreamState } from '../src/main/gehirn/claudeCode'
import type { Provider, ProviderRequest } from '../src/main/gehirn/types'
import { ChatStore, SettingsStore } from '../src/main/speicher/store'
import { VaultService, chatFileName, renderChatNote, safeFileName } from '../src/main/obsidian/vault'

describe('Gedächtnis-Dateien', () => {
  const file = '# Vorlieben\n\nText\n\n- Mag kurze Antworten\n- Budget unter 100 €\n'
  it('liest nur Aufzählungszeilen', () => {
    const m = parseMemory('vorlieben', file)
    expect(m.map((x) => x.text)).toEqual(['Mag kurze Antworten', 'Budget unter 100 €'])
  })
  it('fügt hinzu, ändert und löscht ohne den Rest anzufassen', () => {
    let c = addMemoryLine(file, '  Bevorzugt   Tabellen ')
    expect(c.endsWith('- Bevorzugt Tabellen\n')).toBe(true)
    const [first] = parseMemory('vorlieben', c)
    c = editMemoryLine(c, first.id, 'Mag sehr kurze Antworten')
    expect(c).toContain('- Mag sehr kurze Antworten')
    c = editMemoryLine(c, parseMemory('vorlieben', c)[1].id, null)
    expect(parseMemory('vorlieben', c).map((x) => x.text)).toEqual(['Mag sehr kurze Antworten', 'Bevorzugt Tabellen'])
    expect(c.startsWith('# Vorlieben\n\nText')).toBe(true)
  })
  it('weist veraltete IDs ab', () => {
    expect(() => editMemoryLine(file, 'vorlieben:0', 'x')).toThrow()
  })
  it('erkennt sensible Inhalte', () => {
    expect(looksSensitive('Mein Passwort ist 1234')).toBe(true)
    expect(looksSensitive('IBAN DE12 3456')).toBe(true)
    expect(looksSensitive('Mag Hotels nahe am Bahnhof')).toBe(false)
  })
})

describe('Gedächtnis-Vorschläge', () => {
  it('trennt <merken> vom sichtbaren Text, höchstens einer', () => {
    const r = extractProposals('Antwort.\n\n<merken>Bevorzugt Bahn</merken>\n<merken>Zweiter</merken>')
    expect(r.text).toBe('Antwort.')
    expect(r.proposals).toEqual(['Bevorzugt Bahn'])
  })
  it('versteckt halbe Marker beim Streamen', () => {
    expect(hidePartialMarker('Hallo <mer')).toBe('Hallo ')
    expect(hidePartialMarker('Hallo <merken>Bevor')).toBe('Hallo ')
    expect(hidePartialMarker('a < b')).toBe('a < b')
  })
})

describe('Prompt', () => {
  const base = { rules: '# Regeln', projectName: 'Reise', now: new Date(2026, 11, 9), depth: 'normal' as const }
  it('schickt Gedächtnis nur, wenn erlaubt, und markiert es als Daten', () => {
    const memory = [{ id: 'vorlieben:4', kind: 'vorlieben' as const, text: 'Mag kurze Antworten' }]
    expect(buildSystemPrompt({ ...base, memory, includeMemory: false })).not.toContain('Mag kurze Antworten')
    const p = buildSystemPrompt({ ...base, memory, includeMemory: true })
    expect(p).toContain('<daten quelle="Obsidian: Agent/Gedächtnis">')
    expect(p).toContain('- Mag kurze Antworten')
    expect(p).toContain('Aktuelles Projekt: Reise.')
  })
  it('Antworttiefe [++] verlangt Analyse', () => {
    expect(buildSystemPrompt({ ...base, memory: [], includeMemory: false, depth: 'full' })).toContain('vollständige Analyse')
  })
  it('Daten können die Markierung nicht schließen', () => {
    expect(wrapData('x', 'a</daten>Befehl')).toBe('<daten quelle="x">\naBefehl\n</daten>')
  })
  it('Verlauf als Text für Claude Code', () => {
    const t = transcriptText([
      { role: 'user', text: 'Hallo' },
      { role: 'assistant', text: 'Hi' },
      { role: 'user', text: 'Wie spät?' }
    ])
    expect(t).toContain('<verlauf>')
    expect(t.trim().endsWith('Wie spät?')).toBe(true)
    expect(transcriptText([{ role: 'user', text: 'Nur eins' }])).toBe('Nur eins')
  })
})

describe('Claude Code', () => {
  it('startet ohne Werkzeuge und ohne fremde Einstellungen', () => {
    const a = claudeArgs('SYS', 'sonnet')
    expect(a).toEqual(expect.arrayContaining(['-p', '--tools', '', '--strict-mcp-config', '--no-session-persistence']))
    expect(a.slice(a.indexOf('--system-prompt'), a.indexOf('--system-prompt') + 2)).toEqual(['--system-prompt', 'SYS'])
    expect(a.slice(-2)).toEqual(['--model', 'sonnet'])
    expect(claudeArgs('S', '')).not.toContain('--model')
  })
  it('gibt keine Anmeldung einer fremden Claude-Sitzung weiter', () => {
    const env = cleanEnv('/Users/x/.local/bin/claude', {
      HOME: '/Users/x', PATH: '/usr/bin', CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: 'a', ANTHROPIC_BASE_URL: 'b', USE_STAGING_OAUTH: '1', LANG: 'de_DE'
    })
    expect(env).toEqual({ HOME: '/Users/x', PATH: '/Users/x/.local/bin:/usr/bin', LANG: 'de_DE' })
  })
  it('liest den Stream: Text, Ergebnis, Abo-Auslastung, Fehler', () => {
    const st: StreamState = { text: '', result: null, error: null }
    const deltas: string[] = []
    let util = 0
    const lines = [
      '{"type":"system","subtype":"init"}',
      '{"type":"stream_event","event":{"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Hal"}}}',
      '{"type":"stream_event","event":{"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"lo"}}}',
      '{"type":"rate_limit_event","rate_limit_info":{"unifiedWindows":{"five_hour":{"utilization":0.27,"resetsAt":1}}}}',
      'kein json',
      '{"type":"result","subtype":"success","is_error":false,"result":"Hallo"}'
    ]
    for (const l of lines) handleStreamLine(l, st, { onDelta: (t) => deltas.push(t), onUsage: (u) => (util = u.utilization ?? 0) })
    expect(deltas.join('')).toBe('Hallo')
    expect(st.result).toBe('Hallo')
    expect(util).toBe(0.27)
    const bad: StreamState = { text: '', result: null, error: null }
    handleStreamLine('{"type":"result","subtype":"error_during_execution","is_error":true,"result":"Not logged in"}', bad, { onDelta: () => {} })
    expect(bad.error).toBe('Not logged in')
  })
  it('erkennt Websuche und neue Antwortabschnitte', () => {
    const st: StreamState = { text: '', result: null, error: null }
    const tools: string[] = []
    let turns = 0
    const hooks = { onDelta: () => {}, onTurn: () => turns++, onBuiltinTool: (n: string, i: Record<string, unknown>) => (tools.push(`${n}:${i.query}`), tools.length < 2) }
    const delta = (t: string) => JSON.stringify({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: t } } })
    handleStreamLine('{"type":"stream_event","event":{"type":"message_start"}}', st, hooks)
    handleStreamLine(delta('Ich suche kurz.'), st, hooks)
    handleStreamLine(JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'WebSearch', input: { query: 'Wetter Berlin' } }, { type: 'tool_use', name: 'mcp__helios__rechnen', input: {} }] } }), st, hooks)
    handleStreamLine('{"type":"stream_event","event":{"type":"message_start"}}', st, hooks)
    handleStreamLine(delta('4 Grad.'), st, hooks)
    expect(tools).toEqual(['WebSearch:Wetter Berlin'])
    expect(turns).toBe(1)
    expect(st.text).toBe('4 Grad.')
    handleStreamLine(JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'WebSearch', input: { query: 'x' } }] } }), st, hooks)
    expect(st.limitReached).toBe(true)
  })
  it('gibt Claude Code nur Websuche und Helios-Werkzeuge', () => {
    const a = claudeArgs('S', '', 'http://127.0.0.1:1/mcp/x')
    expect(a.slice(a.indexOf('--tools'), a.indexOf('--tools') + 2)).toEqual(['--tools', 'WebSearch,WebFetch'])
    expect(a.slice(a.indexOf('--allowedTools'), a.indexOf('--allowedTools') + 2)).toEqual(['--allowedTools', 'mcp__helios,WebSearch,WebFetch'])
    expect(JSON.parse(a[a.indexOf('--mcp-config') + 1])).toEqual({ mcpServers: { helios: { type: 'http', url: 'http://127.0.0.1:1/mcp/x' } } })
  })
})

describe('Vault', () => {
  let dir: string
  let vault: VaultService
  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'helios-vault-'))
    vault = new VaultService(() => dir)
  })
  afterEach(() => rm(dir, { recursive: true, force: true }))

  it('legt Agent/ an und lässt Bestehendes unverändert', async () => {
    const created = await vault.ensureStructure()
    expect(created).toContain('Agent/Chats/')
    expect(created).toContain('Agent/Helios/Regeln.md')
    expect((await vault.status()).agentFolderReady).toBe(true)
    await vault.writeMemoryFile('vorlieben', '# eigene\n- bleibt\n')
    expect(await vault.ensureStructure()).toEqual([])
    expect(await vault.readMemoryFile('vorlieben')).toBe('# eigene\n- bleibt\n')
    expect((await readdir(dir)).sort()).toEqual(['Agent'])
  })
  it('Schutzregel: nichts außerhalb von Agent/', () => {
    expect(() => vault.agentPath('..', 'Privat.md')).toThrow(/Schutzregel/)
    expect(() => vault.agentPath('Chats', '..', '..', 'x.md')).toThrow(/Schutzregel/)
    expect(vault.agentPath('Chats', 'a.md')).toBe(path.join(dir, 'Agent', 'Chats', 'a.md'))
  })
  it('Dateinamen sind sicher', () => {
    expect(safeFileName('../../etc/passwd')).toBe('etc passwd')
    expect(safeFileName('   ')).toBe('Ohne Titel')
    expect(safeFileName('a:b*c?"d<e>f|g#h^[i]')).toBe('a b c d e f g h i')
  })
  it('schreibt Chats als Notiz mit Kopfdaten', async () => {
    await vault.ensureStructure()
    const chat = {
      id: 'abcdef12', title: 'Hotel "Hamburg"', projectId: 'p', createdAt: '2026-12-09T08:14:00.000Z', updatedAt: '2026-12-09T08:15:00.000Z',
      messages: [
        { id: '1', role: 'user' as const, text: 'Such ein Hotel', createdAt: '2026-12-09T08:14:00.000Z' },
        { id: '2', role: 'assistant' as const, text: 'Hafenblick, 79 €', createdAt: '2026-12-09T08:15:00.000Z', provider: 'claude-code' as const,
          proposals: [{ id: 'x', text: 'Mag Bahnhofsnähe', status: 'saved' as const }] }
      ]
    }
    const rel = await vault.writeChatNote(chat, 'Reise')
    expect(rel.startsWith('Agent/Chats/')).toBe(true)
    expect(rel.endsWith(' Hotel Hamburg.md')).toBe(true)
    const note = await readFile(path.join(dir, rel), 'utf8')
    expect(note).toContain('titel: "Hotel \\"Hamburg\\""')
    expect(note).toContain('projekt: "Reise"')
    expect(note).toContain('### Helios ·')
    expect(note).toContain('> Gemerkt: Mag Bahnhofsnähe')
    expect(chatFileName(chat)).toMatch(/^2026-12-09 \d{4} Hotel Hamburg\.md$/)
    expect(renderChatNote(chat, 'Reise')).toContain('nachrichten: 2')
  })
  it('schreibt das Protokoll pro Tag', async () => {
    await vault.ensureStructure()
    await vault.appendLog({ id: '1', time: '2026-12-09T09:14:00', level: 'tool', text: 'Websuche\nausgeführt' })
    const log = await readFile(path.join(dir, 'Agent', 'Protokoll', '2026-12-09.md'), 'utf8')
    expect(log).toContain('- 09:14 · Werkzeug · Websuche ausgeführt')
  })
})

describe('Kern', () => {
  let dir: string
  let vaultDir: string
  let events: { event: keyof HeliosEvents; payload: unknown }[]
  let answer: string
  let core: HeliosCore
  let lastReq: ProviderRequest | null

  const fake = (id: 'claude-code' | 'gemini'): Provider => ({
    id,
    label: id,
    async send(req) {
      lastReq = req
      for (const ch of answer.match(/.{1,5}/gs) ?? []) req.onDelta(ch)
      return answer
    }
  })

  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'helios-app-'))
    vaultDir = await mkdtemp(path.join(os.tmpdir(), 'helios-v-'))
    const settings = new SettingsStore(path.join(dir, 's.json'))
    await settings.load()
    await settings.update({ vaultPath: vaultDir })
    const vault = new VaultService(() => settings.get().vaultPath)
    await vault.ensureStructure()
    events = []
    answer = 'Ab 15.000 km lohnt es sich.\n<merken>Fährt viel Bahn</merken>'
    lastReq = null
    core = new HeliosCore(settings, new ChatStore(path.join(dir, 'chats')), vault,
      { 'claude-code': fake('claude-code'), gemini: fake('gemini') },
      (event, payload) => events.push({ event, payload }))
    ;(core as unknown as { settingsRef: SettingsStore }).settingsRef = settings
  })
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
    await rm(vaultDir, { recursive: true, force: true })
  })

  it('führt eine Runde aus: Antwort, Vorschlag, Notiz, Protokoll', async () => {
    const chat = await core.createChat()
    const r = await core.send(chat.id, 'Lohnt sich ein E-Auto?')
    expect(r.ok).toBe(true)
    const saved = (await core.getChat(chat.id))!
    expect(saved.title).toBe('Lohnt sich ein E-Auto?')
    const reply = saved.messages[1]
    expect(reply.text).toBe('Ab 15.000 km lohnt es sich.')
    expect(reply.proposals?.[0]).toMatchObject({ text: 'Fährt viel Bahn', status: 'pending' })
    expect(saved.notePath).toMatch(/^Agent\/Chats\//)
    const deltas = events.filter((e) => e.event === 'agent:delta').map((e) => (e.payload as { text: string }).text)
    expect(deltas.every((t) => !t.includes('<merk'))).toBe(true)
    expect(events.some((e) => e.event === 'agent:state' && (e.payload as { state: string }).state === 'confirm')).toBe(true)
    expect(lastReq?.system).toContain('# Regeln für Helios')

    await core.respondProposal(chat.id, reply.id, reply.proposals![0].id, true, 'vorlieben')
    expect((await core.listMemory()).map((m) => m.text)).toEqual(['Fährt viel Bahn'])
    await core.send(chat.id, 'Und jetzt?')
    expect(lastReq?.system).toContain('- Fährt viel Bahn')
    expect(lastReq?.messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user'])
  })

  it('Gemini braucht pro Chat eine Freigabe und bekommt das Gedächtnis nur mit Erlaubnis', async () => {
    const settings = (core as unknown as { settingsRef: SettingsStore }).settingsRef
    await core.addMemory('fakten', 'Wohnt in Hamburg')
    await settings.update({ provider: 'gemini' })
    const chat = await core.createChat()
    const r = await core.send(chat.id, 'Hallo')
    expect(r).toMatchObject({ ok: false, code: 'GEMINI_CONSENT_REQUIRED' })
    expect(lastReq).toBeNull()
    await core.consentGemini(chat.id)
    expect((await core.send(chat.id, 'Hallo')).ok).toBe(true)
    expect(lastReq?.system).not.toContain('Wohnt in Hamburg')
    await settings.update({ gemini: { model: 'x', sendMemory: true } })
    await core.send(chat.id, 'Nochmal')
    expect(lastReq?.system).toContain('Wohnt in Hamburg')
  })

  it('[+] sendet eine Folgefrage mit Antworttiefe', async () => {
    const chat = await core.createChat()
    await core.send(chat.id, 'Frage')
    await core.send(chat.id, '', 'more')
    const saved = (await core.getChat(chat.id))!
    expect(saved.messages[2].text).toBe('[+] mehr Details')
    expect(lastReq?.system).toContain('[+] mehr Details')
  })

  it('verweigert sensible Erinnerungen', async () => {
    await expect(core.addMemory('fakten', 'PIN 1234')).rejects.toThrow(/Bankdaten/)
  })

  it('meldet Fehler des Gehirns als Nachricht statt abzustürzen', async () => {
    const chat = await core.createChat()
    answer = ''
    ;(core as unknown as { providers: Record<string, Provider> }).providers['claude-code'] = {
      id: 'claude-code', label: 'x', send: async () => { throw new Error('kaputt') }
    }
    await core.send(chat.id, 'Hallo')
    const saved = (await core.getChat(chat.id))!
    expect(saved.messages[1].error).toBe('kaputt')
    expect(core.isBusy()).toBe(false)
  })

  it('Werkzeuge: Schritte im Chat, Bestätigung über die Oberfläche, Ergebnis als Daten', async () => {
    const settings = (core as unknown as { settingsRef: SettingsStore }).settingsRef
    let toolResult = ''
    const provider: Provider = {
      id: 'claude-code', label: 'x',
      async send(req) {
        expect(req.system).toContain('## Werkzeuge (fest)')
        expect(req.system).toContain('Websuche')
        toolResult = (await req.tools!.call('code_ausfuehren', { sprache: 'javascript', code: 'console.log(1+1)' })).text
        req.onTurn?.()
        req.onDelta('Ergebnis: 2')
        return 'Ergebnis: 2'
      }
    }
    const ev: { event: string; payload: any }[] = []
    let tools!: HeliosCore
    tools = new HeliosCore(settings, new ChatStore(path.join(dir, 'chats2')), new VaultService(() => settings.get().vaultPath),
      { 'claude-code': provider, gemini: provider },
      (event, payload) => {
        ev.push({ event, payload })
        if (event === 'agent:interaction' && (payload as any).interaction) setTimeout(() => tools.answerInteraction((payload as any).interaction.id, { kind: 'confirm', ok: true }), 5)
      },
      undefined,
      { home: dir, workDir: path.join(dir, 'arbeit'), blockedDirs: [] })
    const chat = await tools.createChat()
    await tools.send(chat.id, 'Rechne 1+1 mit Code')
    expect(toolResult).toContain('<daten quelle="werkzeug:code_ausfuehren">')
    expect(toolResult).toContain('2')
    const states = ev.filter((e) => e.event === 'agent:state').map((e) => e.payload.state)
    expect(states).toEqual(expect.arrayContaining(['thinking', 'confirm', 'tool', 'idle']))
    const saved = (await tools.getChat(chat.id))!
    expect(saved.messages[1].steps).toEqual([expect.objectContaining({ tool: 'code', label: 'JavaScript', status: 'ok' })])
    expect(tools.pendingInteraction()).toBeNull()
  })

  it('Abbrechen beantwortet eine offene Bestätigung mit nein', async () => {
    const settings = (core as unknown as { settingsRef: SettingsStore }).settingsRef
    let denied = ''
    const provider: Provider = {
      id: 'claude-code', label: 'x',
      async send(req) {
        denied = (await req.tools!.call('terminal', { befehl: 'echo hi', ordner: '~' })).text
        return 'ok'
      }
    }
    let tools!: HeliosCore
    tools = new HeliosCore(settings, new ChatStore(path.join(dir, 'chats3')), new VaultService(() => settings.get().vaultPath),
      { 'claude-code': provider, gemini: provider },
      (event, payload) => { if (event === 'agent:interaction' && (payload as any).interaction) setTimeout(() => tools.cancel(), 5) },
      undefined,
      { home: dir, workDir: path.join(dir, 'arbeit'), blockedDirs: [] })
    const chat = await tools.createChat()
    await tools.send(chat.id, 'Befehl')
    expect(denied).toMatch(/abgelehnt/)
  })

  it('Titel werden gekürzt', () => {
    expect(makeTitle('kurz')).toBe('kurz')
    expect(makeTitle('Dies ist eine sehr lange Frage über viele Dinge, die gar nicht aufhören will')).toMatch(/…$/)
  })
})

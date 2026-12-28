// Stufe 8: ganzer Vault, Volltextsuche, Archiv-Import (Claude, ChatGPT)
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { chatFileName, parseChatGpt, parseClaude, parseExport, writeArchive } from '../src/main/obsidian/archiv'
import { VAULT_SEARCH_TOOL, searchVault } from '../src/main/obsidian/suche'
import { parseCommand } from '../src/renderer/src/befehle/befehle'

const CLAUDE = [{
  uuid: 'abc12345-0000', name: 'Immich auf dem NAS', created_at: '2026-11-02T10:00:00Z', updated_at: '2026-11-03T08:00:00Z',
  chat_messages: [
    { sender: 'human', text: 'Wie richte ich Immich ein?', content: [{ type: 'text', text: 'Wie richte ich Immich ein?' }], created_at: '2026-11-02T10:00:00Z', attachments: [], files: [{ file_name: 'foto.jpg' }] },
    { sender: 'assistant', text: '', content: [{ type: 'text', text: 'Mit Docker Compose.' }, { type: 'tool_use', name: 'x' }], created_at: '2026-11-02T10:00:05Z' }
  ]
}, { uuid: 'leer', name: '', created_at: '2026-01-01T00:00:00Z', chat_messages: [] }]

const GPT = [{
  title: 'Steuer 2025', create_time: 1764000000, update_time: 1764003600, conversation_id: 'gpt-999', current_node: 'c',
  mapping: {
    root: { id: 'root', message: null, parent: null, children: ['s'] },
    s: { id: 's', parent: 'root', message: { author: { role: 'system' }, content: { content_type: 'text', parts: [''] } } },
    a: { id: 'a', parent: 's', message: { author: { role: 'user' }, create_time: 1764000000, content: { content_type: 'text', parts: ['Was kann ich absetzen?'] } } },
    alt: { id: 'alt', parent: 'a', message: { author: { role: 'assistant' }, content: { content_type: 'text', parts: ['verworfene Antwort'] } } },
    c: { id: 'c', parent: 'a', message: { author: { role: 'assistant' }, create_time: 1764000060, content: { content_type: 'text', parts: ['Arbeitszimmer und Fahrtkosten.'] } } }
  }
}]

let dir = ''
beforeEach(async () => { dir = await mkdtemp(path.join(os.tmpdir(), 'helios-s8-')) })
afterEach(() => rm(dir, { recursive: true, force: true }))

describe('Archiv-Import', () => {
  it('liest den Claude-Export', () => {
    const [c] = parseClaude(CLAUDE)
    expect(c).toMatchObject({ id: 'abc12345-0000', title: 'Immich auf dem NAS', source: 'Claude' })
    expect(c.messages.map((m) => m.role)).toEqual(['du', 'ki'])
    expect(c.messages[0].text).toContain('_Anhänge: foto.jpg_')
    expect(c.messages[1].text).toBe('Mit Docker Compose.')
  })

  it('liest den ChatGPT-Export entlang des gewählten Zweigs', () => {
    const [c] = parseChatGpt(GPT)
    expect(c.messages.map((m) => m.text)).toEqual(['Was kann ich absetzen?', 'Arbeitszimmer und Fahrtkosten.'])
    expect(c.created.slice(0, 10)).toBe('2025-11-24')
    expect(parseExport(GPT)[0].source).toBe('ChatGPT')
    expect(parseExport([{ foo: 1 }])).toEqual([])
  })

  it('schreibt jeden Chat als Notiz, zweiter Import ändert nichts', async () => {
    const agent = path.join(dir, 'Agent')
    const r = await writeArchive(agent, parseExport(CLAUDE))
    expect(r).toMatchObject({ source: 'Claude', total: 1, written: 1, unchanged: 0 })
    const file = path.join(agent, 'Archiv', 'Claude', '2026', chatFileName(parseClaude(CLAUDE)[0]))
    const note = await readFile(file, 'utf8')
    expect(note).toContain('quelle: Claude')
    expect(note).toContain('### Du')
    expect(note).toContain('Mit Docker Compose.')
    expect(await readFile(path.join(agent, 'Archiv', 'Claude.md'), 'utf8')).toContain('[[2026-11-02 Immich auf dem NAS (abc123)]]')
    expect((await writeArchive(agent, parseExport(CLAUDE))).unchanged).toBe(1)
  })
})

describe('Ganzer Vault', () => {
  it('Volltextsuche: alle Wörter, mit Gemini nur Agent/', async () => {
    await mkdir(path.join(dir, 'Privat'), { recursive: true })
    await mkdir(path.join(dir, 'Agent', 'Archiv'), { recursive: true })
    await mkdir(path.join(dir, '.obsidian'), { recursive: true })
    await writeFile(path.join(dir, 'Privat', 'Server.md'), 'Mein Immich läuft über Tailscale auf dem NAS.')
    await writeFile(path.join(dir, 'Agent', 'Archiv', 'Alt.md'), 'Immich Backup ohne das andere Wort')
    await writeFile(path.join(dir, '.obsidian', 'x.md'), 'Immich Tailscale')
    const all = await searchVault(dir, 'immich tailscale')
    expect(all.hits.map((h) => h.rel)).toEqual([path.join('Privat', 'Server.md')])
    expect((await searchVault(dir, 'immich', { onlyAgent: true })).hits.map((h) => h.title)).toEqual(['Alt'])
    const ctx = { vaultPath: dir, vaultOpen: false } as never
    expect(await VAULT_SEARCH_TOOL.run({ anfrage: 'Tailscale' }, ctx)).toMatch(/Keine Notiz.*nur Agent/)
    expect(await VAULT_SEARCH_TOOL.run({ anfrage: 'Tailscale' }, { vaultPath: dir, vaultOpen: true } as never)).toContain('Server.md')
    expect(await readdir(dir)).toContain('Privat')
  })

  it('Befehl /import', () => {
    expect(parseCommand('/import')?.cmd.id).toBe('import')
    expect(parseCommand('/chatgpt')?.cmd.id).toBe('import')
  })
})

// Anhänge
import { attachmentLine, attachmentPath, kindOf, saveAttachment } from '../src/main/obsidian/anhaenge'
import { claudeInput } from '../src/main/gehirn/claudeCode'
import { conversationFor } from '../src/main/persoenlichkeit/prompt'

describe('Anhänge', () => {
  it('speichert in Agent/Anhänge/<Monat>/ und lässt nichts außerhalb zu', async () => {
    const a = await saveAttachment(path.join(dir, 'Agent'), '../../Foto Urlaub.JPG', 'image/jpeg', Buffer.from('jpegdaten').toString('base64'), new Date('2026-12-28T10:00:00Z'))
    expect(a).toMatchObject({ kind: 'bild', mime: 'image/jpeg', size: 9 })
    expect(a.rel).toMatch(/^Agent\/Anhänge\/2026-12\/2026-12-28 Foto Urlaub [0-9a-f]{6}\.jpg$/)
    expect(await readFile(attachmentPath(dir, a.rel), 'utf8')).toBe('jpegdaten')
    expect(() => attachmentPath(dir, 'Agent/Anhänge/../Privat/x.md')).toThrow()
    expect(() => attachmentPath(dir, 'Privat/x.md')).toThrow()
    await expect(saveAttachment(path.join(dir, 'Agent'), 'x', 'image/png', '')).rejects.toThrow(/Leer/)
    expect(kindOf('audio/mp4')).toBe('audio')
    expect(kindOf('video/quicktime')).toBe('video')
    expect(attachmentLine(a)).toContain('Foto/Bild')
  })

  it('Claude bekommt Fotos als Bild, sonst bleibt alles Text', async () => {
    const img = path.join(dir, 'a.png')
    await writeFile(img, Buffer.from([137, 80, 78, 71]))
    const r = await claudeInput('Was siehst du?', [{ path: img, mime: 'image/png', kind: 'bild', name: 'a.png' }, { path: img, mime: 'image/heic', kind: 'bild', name: 'b.heic' }])
    expect(r.json).toBe(true)
    const line = JSON.parse(r.stdin)
    expect(line.message.content[0]).toMatchObject({ type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'iVBORw==' } })
    expect(line.message.content[1].text).toContain('b.heic: Bildformat image/heic')
    expect(await claudeInput('Hallo')).toEqual({ stdin: 'Hallo', json: false, notes: [] })
  })

  it('Verlauf nennt Anhänge, auch ohne Text', () => {
    const att = { name: 'Sprachnotiz.m4a', mime: 'audio/mp4', size: 2048, kind: 'audio' as const, rel: 'Agent/Anhänge/2026-12/x.m4a' }
    const conv = conversationFor([{ id: '1', role: 'user', text: '', createdAt: '', attachments: [att] }])
    expect(conv).toHaveLength(1)
    expect(conv[0].text).toBe('[Anhang: Audio „Sprachnotiz.m4a“, 2 KB, gespeichert in Obsidian unter Agent/Anhänge/2026-12/x.m4a]')
  })
})

// Automatischer KI-Wechsel
import { HeliosCore, SWITCH_AT } from '../src/main/kern/core'
import { ChatStore, SettingsStore } from '../src/main/speicher/store'
import { VaultService } from '../src/main/obsidian/vault'
import type { Provider, ProviderRequest } from '../src/main/gehirn/types'

describe('KI-Wechsel bei knappem Claude-Limit', () => {
  async function setup(opts: { claude: (req: ProviderRequest) => Promise<string>; geminiKey?: boolean }) {
    const settings = new SettingsStore(path.join(dir, 's.json'))
    await settings.load()
    const used: string[] = []
    const claude: Provider = { id: 'claude-code', label: 'C', send: async (r) => { used.push('claude'); return opts.claude(r) } }
    const gemini = { id: 'gemini' as const, label: 'G', available: () => opts.geminiKey !== false, send: async () => { used.push('gemini'); return 'Antwort von Gemini' } }
    const core = new HeliosCore(settings, new ChatStore(path.join(dir, 'chats')), new VaultService(() => null), { 'claude-code': claude, gemini }, () => {})
    const chat = await core.createChat()
    return { core, chat, used, settings }
  }

  it('fast leeres Abo: nächste Antwort von Gemini, nach dem Zurücksetzen wieder Claude', async () => {
    let reset = Date.now() + 3600_000
    const t = await setup({ claude: async (r) => { r.onUsage?.({ provider: 'claude-code', utilization: SWITCH_AT + 0.01, resetsAt: reset }); return 'Antwort von Claude' } })
    expect(await t.core.send(t.chat.id, 'Eins')).toEqual({ ok: true })
    // Gemini braucht im Chat einmal die Zustimmung (Google darf Eingaben nutzen)
    const r = await t.core.send(t.chat.id, 'Zwei')
    expect(r).toMatchObject({ ok: false, code: 'GEMINI_CONSENT_REQUIRED' })
    expect((r as { message: string }).message).toMatch(/fast aufgebraucht/)
    await t.core.consentGemini(t.chat.id)
    expect(await t.core.send(t.chat.id, 'Zwei')).toEqual({ ok: true })
    expect(t.used).toEqual(['claude', 'gemini'])
    const chat = await t.core.getChat(t.chat.id)
    expect(chat!.messages.at(-1)).toMatchObject({ provider: 'gemini', text: 'Antwort von Gemini' })
    reset = Date.now() - 1
    ;(t.core as unknown as { usage: { resetsAt: number } }).usage.resetsAt = reset
    await t.core.send(t.chat.id, 'Drei')
    expect(t.used.at(-1)).toBe('claude')
  })

  it('Limit-Fehler: dieselbe Nachricht geht gleich an Gemini, ohne doppelte Nachricht', async () => {
    const t = await setup({ claude: async () => { throw new (await import('../src/main/gehirn/types')).ProviderError('Abo-Limit erreicht: usage limit') } })
    await t.core.consentGemini(t.chat.id)
    expect(await t.core.send(t.chat.id, 'Hallo')).toEqual({ ok: true })
    expect(t.used).toEqual(['claude', 'gemini'])
    const msgs = (await t.core.getChat(t.chat.id))!.messages
    expect(msgs.map((m) => `${m.role}:${m.text}`)).toEqual(['user:Hallo', 'assistant:Antwort von Gemini'])
  })

  it('aus oder ohne Gemini-Schlüssel: bleibt bei Claude', async () => {
    const t = await setup({ claude: async (r) => { r.onUsage?.({ provider: 'claude-code', utilization: 0.99 }); return 'C' }, geminiKey: false })
    await t.core.send(t.chat.id, 'Eins')
    await t.core.send(t.chat.id, 'Zwei')
    expect(t.used).toEqual(['claude', 'claude'])
    const u = await setup({ claude: async (r) => { r.onUsage?.({ provider: 'claude-code', utilization: 0.99 }); return 'C' } })
    await u.settings.update({ autoSwitch: false })
    await u.core.send(u.chat.id, 'Eins')
    await u.core.send(u.chat.id, 'Zwei')
    expect(u.used).toEqual(['claude', 'claude'])
  })
})

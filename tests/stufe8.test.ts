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

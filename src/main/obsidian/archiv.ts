// Stufe 8: Alte Chats aus Claude (claude.ai) und ChatGPT nach Obsidian.
// Eingabe ist der offizielle Datenexport (ZIP oder conversations.json).
// Jeder Chat wird eine eigene Notiz unter Agent/Archiv/<Quelle>/<Jahr>/, dazu eine Übersicht.

import { execFile } from 'node:child_process'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { safeFileName } from './vault'

export type ArchiveSource = 'Claude' | 'ChatGPT'

export interface ArchiveMessage { role: 'du' | 'ki'; text: string; time: string | null }
export interface ArchiveChat { id: string; title: string; created: string; updated: string; messages: ArchiveMessage[]; source: ArchiveSource }

const iso = (v: unknown): string | null => {
  if (typeof v === 'number') return new Date(v * 1000).toISOString()
  if (typeof v === 'string' && !isNaN(Date.parse(v))) return new Date(v).toISOString()
  return null
}

type Obj = Record<string, unknown>
const arr = (v: unknown): Obj[] => (Array.isArray(v) ? (v as Obj[]) : [])

/** Export von claude.ai (conversations.json) */
export function parseClaude(data: unknown): ArchiveChat[] {
  return arr(data).filter((c) => Array.isArray(c.chat_messages)).map((c) => {
    const messages: ArchiveMessage[] = arr(c.chat_messages).map((m) => {
      const parts = arr(m.content).filter((p) => p.type === 'text' && typeof p.text === 'string').map((p) => String(p.text))
      let text = parts.length ? parts.join('\n\n') : String(m.text ?? '')
      const files = [...arr(m.attachments), ...arr(m.files)].map((a) => String(a.file_name ?? a.name ?? '')).filter(Boolean)
      if (files.length) text += `\n\n_Anhänge: ${files.join(', ')}_`
      return { role: (m.sender === 'human' ? 'du' : 'ki') as ArchiveMessage['role'], text: text.trim(), time: iso(m.created_at) }
    }).filter((m) => m.text)
    const created = iso(c.created_at) ?? messages[0]?.time ?? new Date(0).toISOString()
    return { id: String(c.uuid ?? ''), title: String(c.name ?? '').trim() || 'Ohne Titel', created, updated: iso(c.updated_at) ?? created, messages, source: 'Claude' as const }
  })
}

/** Export von ChatGPT (conversations.json): Baum aus mapping, gelesen vom letzten Knoten zurück */
export function parseChatGpt(data: unknown): ArchiveChat[] {
  return arr(data).filter((c) => c.mapping && typeof c.mapping === 'object').map((c) => {
    const map = c.mapping as Record<string, Obj>
    let node = typeof c.current_node === 'string' ? c.current_node : Object.keys(map).at(-1)
    const chain: Obj[] = []
    const seen = new Set<string>()
    while (node && map[node] && !seen.has(node)) {
      seen.add(node)
      chain.unshift(map[node])
      node = map[node].parent as string | undefined
    }
    const messages: ArchiveMessage[] = []
    for (const n of chain) {
      const m = n.message as Obj | null
      if (!m) continue
      const role = (m.author as Obj | undefined)?.role
      if (role !== 'user' && role !== 'assistant') continue
      const content = m.content as Obj | undefined
      if (!content || (content.content_type !== 'text' && content.content_type !== 'multimodal_text')) continue
      const text = (Array.isArray(content.parts) ? content.parts : []).filter((p) => typeof p === 'string').join('\n').trim()
      if (!text || (m.metadata as Obj | undefined)?.is_visually_hidden_from_conversation) continue
      messages.push({ role: role === 'user' ? 'du' : 'ki', text, time: iso(m.create_time) })
    }
    const created = iso(c.create_time) ?? messages[0]?.time ?? new Date(0).toISOString()
    return { id: String(c.conversation_id ?? c.id ?? ''), title: String(c.title ?? '').trim() || 'Ohne Titel', created, updated: iso(c.update_time) ?? created, messages, source: 'ChatGPT' as const }
  })
}

/** Erkennt Claude oder ChatGPT am Aufbau */
export function parseExport(data: unknown): ArchiveChat[] {
  const first = arr(data)[0]
  if (!first) return []
  return 'chat_messages' in first ? parseClaude(data) : 'mapping' in first ? parseChatGpt(data) : []
}

const clock = (t: string | null) => (t ? new Date(t).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Berlin' }) : '')
const yaml = (s: string) => JSON.stringify(s)

export function chatFileName(c: ArchiveChat): string {
  return `${c.created.slice(0, 10)} ${safeFileName(c.title).slice(0, 80)} (${(c.id || 'x').replace(/[^\w]/g, '').slice(0, 6)}).md`
}

export function chatNote(c: ArchiveChat): string {
  const head = ['---', `quelle: ${c.source}`, `id: ${yaml(c.id)}`, `titel: ${yaml(c.title)}`, `erstellt: ${c.created}`, `geaendert: ${c.updated}`, `nachrichten: ${c.messages.length}`, `tags: [archiv, ${c.source.toLowerCase()}]`, '---', '', `# ${c.title}`, '', `${c.source} · ${clock(c.created)} · ${c.messages.length} Nachrichten`, '']
  const body = c.messages.map((m) => `### ${m.role === 'du' ? 'Du' : c.source}${m.time ? ` · ${clock(m.time)}` : ''}\n\n${m.text}\n`)
  return [...head, ...body].join('\n')
}

export interface ImportResult { source: ArchiveSource | null; total: number; written: number; unchanged: number; folder: string }

/** Schreibt alle Chats in Agent/Archiv/<Quelle>/<Jahr>/ und die Übersicht Agent/Archiv/<Quelle>.md */
export async function writeArchive(agentDir: string, chats: ArchiveChat[]): Promise<ImportResult> {
  const source = chats[0]?.source ?? null
  let written = 0
  let unchanged = 0
  const index: string[] = []
  for (const c of [...chats].sort((a, b) => b.updated.localeCompare(a.updated))) {
    if (!c.messages.length) continue
    const name = chatFileName(c)
    const rel = path.join('Archiv', c.source, c.created.slice(0, 4), name)
    const abs = path.join(agentDir, rel)
    const note = chatNote(c)
    const old = await fs.readFile(abs, 'utf8').catch(() => null)
    if (old === note) unchanged++
    else {
      await fs.mkdir(path.dirname(abs), { recursive: true })
      await fs.writeFile(abs, note)
      written++
    }
    index.push(`- ${c.updated.slice(0, 10)} [[${name.slice(0, -3)}]] · ${c.messages.length} Nachrichten`)
  }
  if (source) {
    await fs.mkdir(path.join(agentDir, 'Archiv'), { recursive: true })
    await fs.writeFile(path.join(agentDir, 'Archiv', `${source}.md`), `# Archiv ${source}\n\nAus dem Datenexport, neueste zuerst. ${index.length} Chats, Stand ${clock(new Date().toISOString())}.\n\n${index.join('\n')}\n`)
  }
  return { source, total: index.length, written, unchanged, folder: `Agent/Archiv/${source ?? ''}` }
}

const run = promisify(execFile)

/** Liest einen Export: ZIP, Ordner oder conversations.json */
export async function loadExport(file: string): Promise<ArchiveChat[]> {
  const st = await fs.stat(file)
  let json: string
  if (st.isDirectory()) json = await fs.readFile(path.join(file, 'conversations.json'), 'utf8')
  else if (file.toLowerCase().endsWith('.zip')) {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'helios-export-'))
    try {
      // nur die Chat-Datei auspacken (Fotos und Anhänge im Export bleiben im ZIP)
      await run('/usr/bin/unzip', ['-o', '-q', file, '*conversations.json', '-d', tmp], { maxBuffer: 1 << 20 })
      const found = await findFile(tmp, 'conversations.json')
      if (!found) throw new Error('Im ZIP ist keine conversations.json. Ist das der Datenexport von Claude oder ChatGPT?')
      json = await fs.readFile(found, 'utf8')
    } finally {
      await fs.rm(tmp, { recursive: true, force: true })
    }
  } else json = await fs.readFile(file, 'utf8')
  const chats = parseExport(JSON.parse(json))
  if (!chats.length) throw new Error('Keine Chats erkannt. Erwartet wird der Datenexport von Claude oder ChatGPT.')
  return chats
}

async function findFile(dir: string, name: string, depth = 0): Promise<string | null> {
  if (depth > 3) return null
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name)
    if (e.isFile() && e.name === name) return full
    if (e.isDirectory()) { const f = await findFile(full, name, depth + 1); if (f) return f }
  }
  return null
}

/** Neueste Export-ZIPs im Download-Ordner (Claude: data-…zip, ChatGPT: lange Kennung .zip) */
export async function findExports(downloads: string): Promise<{ name: string; modified: string }[]> {
  const entries = await fs.readdir(downloads, { withFileTypes: true }).catch(() => [])
  const out: { name: string; modified: string; t: number }[] = []
  for (const e of entries) {
    if (!e.isFile() || !/\.zip$/i.test(e.name)) continue
    if (!/^data-|^[0-9a-f]{40,}|chatgpt|claude|export/i.test(e.name)) continue
    const st = await fs.stat(path.join(downloads, e.name)).catch(() => null)
    if (st) out.push({ name: e.name, modified: st.mtime.toISOString(), t: st.mtimeMs })
  }
  return out.sort((a, b) => b.t - a.t).slice(0, 5).map(({ name, modified }) => ({ name, modified }))
}

// Stufe 8: Volltextsuche im ganzen Obsidian-Vault (Notizen, alte Chats, Projekte).
// Mit Claude der ganze Vault, mit Gemini nur Agent/ (private Notizen gingen sonst an Google).

import { promises as fs } from 'node:fs'
import path from 'node:path'
import type { ToolDef } from '../werkzeuge/types'
import { str } from '../werkzeuge/types'

interface Hit { rel: string; score: number; title: string; snippet: string; mtime: number }

const words = (q: string) => q.toLowerCase().split(/[\s,;]+/).filter((w) => w.length > 1)

export async function searchVault(root: string, query: string, opts: { onlyAgent?: boolean; max?: number; deadlineMs?: number } = {}): Promise<{ hits: Hit[]; files: number; partial: boolean }> {
  const ws = words(query)
  const hits: Hit[] = []
  const deadline = Date.now() + (opts.deadlineMs ?? 8000)
  let files = 0
  let partial = false
  const start = opts.onlyAgent ? path.join(root, 'Agent') : root
  const walk = async (dir: string): Promise<void> => {
    if (Date.now() > deadline) { partial = true; return }
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => [])
    for (const e of entries) {
      if (e.name.startsWith('.') || e.name === 'node_modules') continue
      const full = path.join(dir, e.name)
      if (e.isDirectory()) { await walk(full); continue }
      if (!e.name.endsWith('.md')) continue
      files++
      const text = await fs.readFile(full, 'utf8').catch(() => '')
      const low = text.toLowerCase()
      const name = e.name.slice(0, -3)
      let score = 0
      for (const w of ws) {
        const inName = name.toLowerCase().includes(w)
        let n = 0
        for (let i = low.indexOf(w); i >= 0 && n < 50; i = low.indexOf(w, i + w.length)) n++
        if (!n && !inName) { score = 0; break }
        score += n + (inName ? 10 : 0)
      }
      if (!score) continue
      const first = Math.max(0, low.indexOf(ws[0] ?? ''))
      const snippet = text.slice(Math.max(0, first - 120), first + 220).replace(/\s+/g, ' ').trim()
      const st = await fs.stat(full).catch(() => null)
      hits.push({ rel: path.relative(root, full), score, title: name, snippet, mtime: st?.mtimeMs ?? 0 })
    }
  }
  if (ws.length) await walk(start)
  hits.sort((a, b) => b.score - a.score || b.mtime - a.mtime)
  return { hits: hits.slice(0, opts.max ?? 12), files, partial }
}

export const VAULT_SEARCH_TOOL: ToolDef = {
  name: 'obsidian_suchen',
  short: 'obsidian',
  description: 'Volltextsuche im Obsidian-Vault des Nutzers: alle Notizen, alte Chats (Claude, ChatGPT, Helios) und Projekte. Alle Wörter müssen vorkommen. Liefert Pfad, Datum und Textstelle; ganze Notiz danach mit datei_lesen.',
  parameters: {
    type: 'object',
    properties: { anfrage: { type: 'string', description: 'Suchwörter, z. B. "Steuer 2025" oder "Immich Server"' } },
    required: ['anfrage']
  },
  label: (a) => String(a.anfrage ?? ''),
  async run(args, ctx) {
    if (!ctx.vaultPath) return 'Kein Obsidian-Vault eingerichtet (Einstellungen › Obsidian).'
    const q = str(args, 'anfrage')
    const r = await searchVault(ctx.vaultPath, q, { onlyAgent: !ctx.vaultOpen })
    const scope = ctx.vaultOpen ? 'ganzer Vault' : 'nur Agent/ (mit Gemini)'
    if (!r.hits.length) return `Keine Notiz mit „${q}“ (${r.files} Notizen durchsucht, ${scope}).`
    const lines = r.hits.map((h) => `- ${path.join(path.basename(ctx.vaultPath!), h.rel)} (${new Date(h.mtime).toISOString().slice(0, 10)}): …${h.snippet}…`)
    return `${r.hits.length} Treffer (${r.files} Notizen, ${scope}${r.partial ? ', Suche nach 8 s abgebrochen' : ''}). Volle Pfade relativ zum Vault ${ctx.vaultPath}:\n${lines.join('\n')}`
  }
}

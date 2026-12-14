// Zugriff auf den Obsidian-Vault. Schutzregel: Helios schreibt nur in <Vault>/Agent/.

import { promises as fs } from 'node:fs'
import path from 'node:path'
import type { Chat, DetectedVault, LogEntry, MemoryEntry, MemoryKind, QuizItem, TeamMember, VaultStatus } from '../../shared/types'
import { DEFAULT_RULES } from '../persoenlichkeit/personality'
import { MEMORY_FILES, emptyMemoryFile, parseMemory } from '../gedaechtnis/memory'
import { newProjectNote } from '../projekte/projektdatei'
import { SPEZIALISTEN } from '../team/spezialisten'

export const AGENT_DIR = 'Agent'
export const SUBDIRS = ['Chats', 'Gedächtnis', 'Projekte', 'Lernen', 'Börse', 'Automatisierung', 'Protokoll', 'Helios'] as const

const AGENT_README = `# Agent

Dieser Ordner gehört **Helios**, deinem persönlichen KI-Agenten. Helios schreibt nur hier hinein. Deine übrigen Notizen liest er nur mit deiner Erlaubnis und ändert sie nie.

- **Chats/**: jeder Chat als eigene Notiz
- **Gedächtnis/**: Vorlieben und Fakten, nur nach deiner Bestätigung gespeichert
- **Projekte/**: ein Ordner pro Projekt mit Ziel, Termin und Aufgaben
- **Lernen/**: Karteikarten und Quiz-Ergebnisse
- **Börse/**: Watchlist, Musterdepot und Marktlage (lesbare Übersicht)
- **Automatisierung/**: Ergebnisse wiederkehrender Aufgaben, ein Ordner pro Automatisierung
- **Protokoll/**: jede Aktion von Helios, ein Eintrag pro Tag
- **Helios/**: Regeln und Persönlichkeit. Änderungen in Regeln.md gelten ab der nächsten Nachricht.

Alles hier darfst du lesen, ändern und löschen.
`

export class VaultError extends Error {}

export class VaultService {
  constructor(private readonly getVaultPath: () => string | null) {}

  private root(): string {
    const p = this.getVaultPath()
    if (!p) throw new VaultError('Kein Obsidian-Vault eingestellt.')
    return p
  }

  /** Absoluter Pfad innerhalb von Agent/. Wirft, wenn rel den Ordner verlässt. */
  agentPath(...rel: string[]): string {
    const base = path.resolve(this.root(), AGENT_DIR)
    const target = path.resolve(base, ...rel)
    const relative = path.relative(base, target)
    if (relative.startsWith('..') || path.isAbsolute(relative)) {
      throw new VaultError('Schutzregel: Helios schreibt nur in den Ordner Agent/.')
    }
    return target
  }

  /** Schreibt eine Datei in Agent/ (Ordner werden angelegt). Liefert den Pfad relativ zum Vault. */
  async writeAgentFile(rel: string[], content: string): Promise<string> {
    const abs = this.agentPath(...rel)
    await fs.mkdir(path.dirname(abs), { recursive: true })
    await atomicWrite(abs, content)
    return [AGENT_DIR, ...rel].join('/')
  }

  async status(): Promise<VaultStatus> {
    const p = this.getVaultPath()
    if (!p) return { configured: false, path: null, exists: false, agentFolderReady: false }
    const exists = await isDir(p)
    const ready = exists && (await isDir(path.join(p, AGENT_DIR, 'Chats')))
    return { configured: true, path: p, exists, agentFolderReady: ready }
  }

  /** Legt Agent/ mit Unterordnern und Startdateien an. Bestehende Dateien bleiben unverändert. */
  async ensureStructure(): Promise<string[]> {
    const root = this.root()
    if (!(await isDir(root))) throw new VaultError(`Vault-Ordner nicht gefunden: ${root}`)
    const created: string[] = []
    for (const d of SUBDIRS) {
      const p = this.agentPath(d)
      if (!(await isDir(p))) {
        await fs.mkdir(p, { recursive: true })
        created.push(`${AGENT_DIR}/${d}/`)
      }
    }
    const files: [string[], string][] = [
      [['README.md'], AGENT_README],
      [['Helios', 'Regeln.md'], DEFAULT_RULES],
      [['Gedächtnis', MEMORY_FILES.vorlieben.file], emptyMemoryFile('vorlieben')],
      [['Gedächtnis', MEMORY_FILES.fakten.file], emptyMemoryFile('fakten')]
    ]
    for (const [rel, content] of files) {
      const p = this.agentPath(...rel)
      if (!(await exists(p))) {
        await fs.writeFile(p, content, { flag: 'wx' })
        created.push(`${AGENT_DIR}/${rel.join('/')}`)
      }
    }
    return created
  }

  async readRules(fallback: string): Promise<string> {
    try {
      const t = await fs.readFile(this.agentPath('Helios', 'Regeln.md'), 'utf8')
      return t.trim() ? t : fallback
    } catch {
      return fallback
    }
  }

  async readMemoryFile(kind: MemoryKind): Promise<string> {
    try {
      return await fs.readFile(this.agentPath('Gedächtnis', MEMORY_FILES[kind].file), 'utf8')
    } catch {
      return emptyMemoryFile(kind)
    }
  }

  async writeMemoryFile(kind: MemoryKind, content: string): Promise<void> {
    const p = this.agentPath('Gedächtnis', MEMORY_FILES[kind].file)
    await fs.mkdir(path.dirname(p), { recursive: true })
    await atomicWrite(p, content)
  }

  async readMemory(): Promise<MemoryEntry[]> {
    const v = parseMemory('vorlieben', await this.readMemoryFile('vorlieben'))
    const f = parseMemory('fakten', await this.readMemoryFile('fakten'))
    return [...v, ...f]
  }

  /** Schreibt den Chat als Notiz nach Agent/Chats/. Gibt den Pfad relativ zum Vault zurück. */
  async writeChatNote(chat: Chat, projectName: string): Promise<string> {
    const rel = chat.notePath ?? `${AGENT_DIR}/Chats/${chatFileName(chat)}`
    const abs = this.agentPath(...rel.split('/').slice(1))
    await fs.mkdir(path.dirname(abs), { recursive: true })
    await atomicWrite(abs, renderChatNote(chat, projectName))
    return rel
  }

  /** Legt Agent/Projekte/<Name>/<Name>.md an, falls es fehlt. Gibt den Pfad der Notiz zurück. */
  async ensureProjectFolder(name: string): Promise<string> {
    const dir = this.agentPath('Projekte', safeFileName(name))
    await fs.mkdir(dir, { recursive: true })
    const note = path.join(dir, `${safeFileName(name)}.md`)
    if (!(await exists(note))) await fs.writeFile(note, newProjectNote(name), { flag: 'wx' }).catch(() => undefined)
    return note
  }

  async appendLog(entry: LogEntry): Promise<void> {
    const day = entry.time.slice(0, 10)
    const p = this.agentPath('Protokoll', `${day}.md`)
    await fs.mkdir(path.dirname(p), { recursive: true })
    if (!(await exists(p))) await fs.writeFile(p, `# Protokoll ${day}\n\n`)
    const time = entry.time.slice(11, 16)
    await fs.appendFile(p, `- ${time} · ${LEVEL_LABEL[entry.level]} · ${entry.text.replace(/\s+/g, ' ')}\n`)
  }

  absolute(rel: string): string {
    return path.join(this.root(), rel)
  }
}

const LEVEL_LABEL: Record<LogEntry['level'], string> = {
  info: 'Info',
  tool: 'Werkzeug',
  warn: 'Hinweis',
  error: 'Fehler',
  confirm: 'Bestätigung'
}

export function safeFileName(name: string): string {
  const s = name.replace(/[\\/:*?"<>|#^[\]\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^[.\s]+/, '').replace(/[.\s]+$/, '')
  return (s || 'Ohne Titel').slice(0, 60).trim()
}

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

export function localStamp(iso: string): { date: string; time: string } {
  const d = new Date(iso)
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`
  }
}

export function chatFileName(chat: Chat): string {
  const { date, time } = localStamp(chat.createdAt)
  return `${date} ${time.replace(':', '')} ${safeFileName(chat.title)}.md`
}

const PROVIDER_LABEL = { 'claude-code': 'Claude Code', gemini: 'Gemini' } as const

export function renderChatNote(chat: Chat, projectName: string): string {
  const { date, time } = localStamp(chat.createdAt)
  const fm = [
    '---',
    'typ: helios-chat',
    `titel: ${JSON.stringify(chat.title)}`,
    `datum: ${date}`,
    `uhrzeit: "${time}"`,
    `projekt: ${JSON.stringify(projectName)}`,
    `nachrichten: ${chat.messages.length}`,
    'tags: [helios, chat]',
    '---',
    ''
  ]
  const body = [`# ${chat.title}`, '', `Projekt: ${projectName} · begonnen ${date} um ${time}`, '', '## Verlauf', '']
  for (const m of chat.messages) {
    const t = localStamp(m.createdAt).time
    if (m.role === 'user') body.push(`### Du · ${t}`)
    else body.push(`### Helios · ${t}${m.provider ? ` · ${PROVIDER_LABEL[m.provider]}` : ''}`)
    if (m.plan) {
      const done = m.plan.steps.filter((x) => x.status === 'erledigt').length
      const state = { wartet: ' · wartet auf Freigabe', laeuft: '', fertig: ' · fertig', abgelehnt: ' · abgelehnt' }[m.plan.state]
      body.push('', `**Plan: ${m.plan.title}** (${done}/${m.plan.steps.length})${state}`, '')
      for (const st of m.plan.steps) {
        const box = st.status === 'erledigt' ? '[x]' : st.status === 'uebersprungen' ? '[-]' : '[ ]'
        body.push(`- ${box} ${st.text}${st.status === 'uebersprungen' ? ' (übersprungen)' : ''}${st.gelb ? ' (Gelb)' : ''}`)
      }
    }
    if (m.steps?.length) {
      const mark: Record<string, string> = { ok: '', running: '', error: ' (Fehler)', denied: ' (abgelehnt)' }
      body.push('', ...m.steps.map((s) => `> \`[${s.tool}]\` ${s.label.replace(/`/g, "'")}${mark[s.status] ?? ''}`))
    }
    if (m.team?.length) body.push('', ...renderTeam(m.team))
    if (m.quiz?.length) body.push('', ...renderQuiz(m.quiz))
    body.push('', m.error ? `> Fehler: ${m.error}` : m.text, '')
    for (const p of m.proposals ?? []) {
      if (p.status === 'saved') body.push(`> Gemerkt: ${p.text}`, '')
    }
  }
  return fm.join('\n') + body.join('\n')
}

function renderQuiz(items: QuizItem[]): string[] {
  const letters = ['a', 'b', 'c', 'd']
  const out: string[] = []
  const answered = items.filter((q) => q.gewaehlt !== undefined && q.gewaehlt >= 0)
  const right = answered.filter((q) => q.gewaehlt === q.richtig).length
  const themes = [...new Set(items.map((q) => q.thema))].join(', ')
  out.push(`**Quiz: ${themes}** ${right} von ${answered.length} richtig`, '')
  items.forEach((q, i) => {
    const mark = q.gewaehlt === undefined || q.gewaehlt < 0 ? 'ohne Antwort' : q.gewaehlt === q.richtig ? 'richtig' : `falsch, gewählt ${letters[q.gewaehlt]}`
    out.push(`${i + 1}. ${q.frage} (${mark})`)
    q.antworten.forEach((a, j) => out.push(`    - [${letters[j]}] ${a}${j === q.richtig ? ' ✓' : ''}`))
    out.push(`    - *${q.erklaerung.replace(/\s+/g, ' ')}*`)
  })
  return out
}

/** Liest die in Obsidian bekannten Vaults (macOS). */
export async function detectVaults(home: string): Promise<DetectedVault[]> {
  const cfg = path.join(home, 'Library', 'Application Support', 'obsidian', 'obsidian.json')
  try {
    const data = JSON.parse(await fs.readFile(cfg, 'utf8')) as { vaults?: Record<string, { path?: string; open?: boolean }> }
    return Object.values(data.vaults ?? {})
      .filter((v): v is { path: string; open?: boolean } => typeof v.path === 'string')
      .map((v) => ({ path: v.path, open: Boolean(v.open) }))
  } catch {
    return []
  }
}

async function isDir(p: string): Promise<boolean> {
  try {
    return (await fs.stat(p)).isDirectory()
  } catch {
    return false
  }
}

export async function exists(p: string): Promise<boolean> {
  try {
    await fs.access(p)
    return true
  } catch {
    return false
  }
}

export async function atomicWrite(p: string, content: string): Promise<void> {
  const tmp = `${p}.${process.pid}.tmp`
  await fs.writeFile(tmp, content)
  await fs.rename(tmp, p)
}

/** Team-Aufträge als einklappbare Obsidian-Callouts (Bericht aufklappbar). */
function renderTeam(team: TeamMember[]): string[] {
  const out: string[] = []
  for (const m of team) {
    const name = SPEZIALISTEN[m.spezialist]?.name ?? m.spezialist
    const state = m.status === 'done' ? `fertig${m.secs !== undefined ? `, ${m.secs} s` : ''}` : `Fehler: ${m.error ?? ''}`
    const auftrag = m.auftrag.replace(/\s+/g, ' ').slice(0, 160)
    out.push(`> [!abstract]- Team · ${name} (${state}): ${auftrag}`)
    for (const line of (m.result ?? '').split('\n')) out.push(`> ${line}`)
    out.push('')
  }
  return out
}

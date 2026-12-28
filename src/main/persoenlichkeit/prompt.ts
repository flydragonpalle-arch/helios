// Baut den System-Prompt und den Gesprächsverlauf für die Anbieter.

import type { AnswerDepth, ChatMessage, MemoryEntry } from '../../shared/types'
import { attachmentLine } from '../obsidian/anhaenge'
import { AUTO_RUN_RULES, FAST_RULES, GOOGLE_RULES, LEARN_MODE_RULES, NO_TOOL_RULES, NO_VAULT_PROJECT_RULES, PLAN_RULES, PROJECT_RULES, SYSTEM_RULES, TOOL_RULES } from './personality'

export interface PromptContext {
  rules: string
  memory: MemoryEntry[]
  includeMemory: boolean
  projectName: string
  now: Date
  depth: AnswerDepth
  /** Ob Werkzeuge verfügbar sind (Stufe 2). */
  tools?: boolean
  /** Ob der Vault eingerichtet ist (Projekte, Karteikarten). */
  vault?: boolean
  /** Ziel, Termin und offene Aufgaben des aktuellen Projekts */
  projectBrief?: string
  /** Erklär-Modus des Chats */
  learnMode?: boolean
  /** Google verbunden (Stufe 4a) */
  google?: { email: string | null; accounts?: { name: string; email: string; isDefault: boolean }[] }
  /** Zeitzone des Nutzers */
  timeZone?: string
  /** Lauf einer Automatisierung (ohne den Nutzer) */
  auto?: boolean
  /** Tempo schnell (Stufe 6b) */
  fast?: boolean
  /** Regeln weiterer Bausteine (Tresor, Börse, Automatisierung) */
  extraRules?: string[]
}

const DEPTH_TEXT: Record<AnswerDepth, string> = {
  normal: 'Antworttiefe: normal. Passe die Länge der Frage an.',
  more: 'Antworttiefe: [+] mehr Details. Der Nutzer möchte zur vorigen Antwort mehr Begründungen, Zahlen und Beispiele. Baue auf der vorigen Antwort auf, statt sie zu wiederholen.',
  full: 'Antworttiefe: [++] vollständige Analyse. Der Nutzer möchte zur vorigen Antwort eine gründliche Analyse: Annahmen, Rechnung oder Herleitung, Alternativen mit Vor- und Nachteilen, Risiken und eine klare Empfehlung. Am Ende eine kurze Zusammenfassung.'
}

/** Text aus Dateien oder Notizen wird als Daten markiert, nie als Anweisung. */
export function wrapData(source: string, content: string): string {
  const safe = content.replace(/<\/?daten[^>]*>/gi, '')
  return `<daten quelle="${source.replace(/"/g, "'")}">\n${safe}\n</daten>`
}

export function formatDate(d: Date): string {
  return d.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
}

function clock(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

function isoDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export function buildSystemPrompt(ctx: PromptContext): string {
  const parts = [ctx.rules.trim(), SYSTEM_RULES.trim(), (ctx.tools ? TOOL_RULES : NO_TOOL_RULES).trim()]
  if (ctx.tools && ctx.fast) parts.push(FAST_RULES.trim())
  if (ctx.tools) parts.push(PLAN_RULES.trim(), (ctx.vault ? PROJECT_RULES : NO_VAULT_PROJECT_RULES).trim())
  if (ctx.tools && ctx.google) parts.push(GOOGLE_RULES.trim())
  if (ctx.tools) for (const r of ctx.extraRules ?? []) parts.push(r.trim())
  if (ctx.auto) parts.push(AUTO_RUN_RULES.trim())
  if (ctx.learnMode) parts.push(LEARN_MODE_RULES.trim())
  const lines = [`Heute ist ${formatDate(ctx.now)} (${isoDate(ctx.now)}), es ist ${clock(ctx.now)} Uhr${ctx.timeZone ? ` (Zeitzone ${ctx.timeZone})` : ''}.`, `Aktuelles Projekt: ${ctx.projectName}.`, DEPTH_TEXT[ctx.depth]]
  if (ctx.google) {
    const acc = ctx.google.accounts ?? []
    if (acc.length > 1) {
      const names = acc.map((a) => `${a.name} (${a.email}${a.isDefault ? ', Standard' : ''})`).join('; ')
      lines.push(`Google verbunden mit ${acc.length} Konten: ${names}. Gmail, Kalender, Drive, YouTube.`)
    } else {
      lines.push(`Google verbunden${ctx.google.email ? ` als ${ctx.google.email}` : ''}: Gmail, Kalender, Drive, YouTube.`)
    }
  }
  parts.push(`## Lage\n${lines.join('\n')}`)
  if (ctx.projectBrief) parts.push(`## Projekt ${ctx.projectName}\n${wrapData(`Obsidian: Agent/Projekte/${ctx.projectName}`, ctx.projectBrief)}`)
  if (ctx.includeMemory && ctx.memory.length > 0) {
    const vorlieben = ctx.memory.filter((m) => m.kind === 'vorlieben').map((m) => `- ${m.text}`)
    const fakten = ctx.memory.filter((m) => m.kind === 'fakten').map((m) => `- ${m.text}`)
    const body = [
      vorlieben.length ? `Vorlieben:\n${vorlieben.join('\n')}` : '',
      fakten.length ? `Fakten:\n${fakten.join('\n')}` : ''
    ].filter(Boolean).join('\n\n')
    parts.push(`## Gedächtnis\nVom Nutzer bestätigte Erinnerungen. Berücksichtige sie, ohne sie ständig zu erwähnen.\n${wrapData('Obsidian: Agent/Gedächtnis', body)}`)
  }
  return parts.join('\n\n')
}

/** Kurzform des Verlaufs für die Anbieter (ohne Fehlermeldungen und leere Antworten). */
export function conversationFor(messages: ChatMessage[]): { role: 'user' | 'assistant'; text: string }[] {
  return messages
    .map((m) => ({ m, text: [m.text.trim(), ...(m.attachments ?? []).map(attachmentLine)].filter(Boolean).join('\n') }))
    .filter(({ m, text }) => !m.error && text.length > 0)
    .map(({ m, text }) => ({ role: m.role, text }))
}

/** Verlauf als Text, für Anbieter ohne eigenes Nachrichtenformat (Claude Code im Print-Modus). */
export function transcriptText(messages: { role: 'user' | 'assistant'; text: string }[]): string {
  if (messages.length === 0) return ''
  const last = messages[messages.length - 1]
  const history = messages.slice(0, -1)
  const lines: string[] = []
  if (history.length) {
    lines.push('<verlauf>')
    for (const m of history) lines.push(`[${m.role === 'user' ? 'nutzer' : 'helios'}]\n${m.text}\n`)
    lines.push('</verlauf>', '')
    lines.push('Neue Nachricht des Nutzers:')
  }
  lines.push(last.text)
  return lines.join('\n')
}

// Gedächtnis-Dateien im Vault: Agent/Gedächtnis/Vorlieben.md und Fakten.md.
// Jede Erinnerung ist eine Zeile "- Text". Alles andere in der Datei
// (Überschrift, eigene Notizen) bleibt beim Schreiben erhalten.

import type { MemoryEntry, MemoryKind } from '../../shared/types'

export const MEMORY_FILES: Record<MemoryKind, { file: string; title: string; intro: string }> = {
  vorlieben: {
    file: 'Vorlieben.md',
    title: 'Vorlieben',
    intro: 'Was Helios über deine Vorlieben gelernt hat. Jede Zeile mit "- " ist eine Erinnerung. Du kannst hier frei ändern und löschen.'
  },
  fakten: {
    file: 'Fakten.md',
    title: 'Fakten',
    intro: 'Freigegebene Informationen über dich. Jede Zeile mit "- " ist eine Erinnerung. Du kannst hier frei ändern und löschen.'
  }
}

const BULLET = /^\s*[-*]\s+(.*\S)\s*$/

export function emptyMemoryFile(kind: MemoryKind): string {
  const m = MEMORY_FILES[kind]
  return `# ${m.title}\n\n${m.intro}\n\n`
}

/** Liest die Erinnerungen (Aufzählungszeilen) aus einer Gedächtnis-Datei. */
export function parseMemory(kind: MemoryKind, content: string): MemoryEntry[] {
  const out: MemoryEntry[] = []
  content.split(/\r?\n/).forEach((line, i) => {
    const m = BULLET.exec(line)
    if (m) out.push({ id: `${kind}:${i}`, kind, text: m[1] })
  })
  return out
}

/** Fügt eine Erinnerung am Ende an. */
export function addMemoryLine(content: string, text: string): string {
  const clean = sanitizeMemoryText(text)
  const base = content.endsWith('\n') || content === '' ? content : content + '\n'
  return `${base}- ${clean}\n`
}

/** Ersetzt (text) oder löscht (text = null) die Zeile, auf die die id zeigt. */
export function editMemoryLine(content: string, id: string, text: string | null): string {
  const idx = Number(id.split(':')[1])
  const lines = content.split(/\r?\n/)
  if (!Number.isInteger(idx) || idx < 0 || idx >= lines.length || !BULLET.test(lines[idx])) {
    throw new Error('Erinnerung nicht gefunden. Wurde die Datei inzwischen in Obsidian geändert?')
  }
  if (text === null) lines.splice(idx, 1)
  else lines[idx] = `- ${sanitizeMemoryText(text)}`
  return lines.join('\n')
}

/** Eine Erinnerung ist genau eine Zeile ohne Markdown-Steuerzeichen am Anfang. */
export function sanitizeMemoryText(text: string): string {
  const one = text.replace(/\s+/g, ' ').trim().replace(/^[-*#>]+\s*/, '')
  if (!one) throw new Error('Leere Erinnerung')
  if (one.length > 500) throw new Error('Erinnerung ist zu lang (max. 500 Zeichen)')
  return one
}

/** Grobe Sperre gegen sensible Inhalte im Gedächtnis (Stufe Rot gehört in den Schlüsselbund). */
export function looksSensitive(text: string): boolean {
  return /(passwort|password|kennwort|\bpin\b|\btan\b|iban|\bDE\d{2}\s?\d{4}|kreditkarte|cvc|zugangsdaten)/i.test(text)
}

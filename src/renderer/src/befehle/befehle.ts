// Befehle im Eingabefeld (Stufe 6). Alles, was früher in Leisten stand, öffnest du mit /…
// Englische Namen, deutsche Wörter gehen als Alias auch (/einstellungen, /verlauf …).

export type CommandId =
  | 'new' | 'settings' | 'history' | 'panel' | 'ai' | 'usage' | 'help'
  | 'stocks' | 'auto' | 'vault' | 'projects' | 'learn' | 'explain' | 'obsidian'
  | 'animation' | 'lock' | 'about' | 'speed' | 'phone' | 'import'

export interface Command {
  id: CommandId
  label: string
  /** weitere Namen, auch deutsch */
  aliases: string[]
  /** in der Liste ganz oben (sonst unter „Mehr“) */
  main?: boolean
}

export const COMMANDS: Command[] = [
  { id: 'settings', label: 'Einstellungen öffnen', aliases: ['einstellungen', 'setup', 'config'], main: true },
  { id: 'history', label: 'Verlauf: alte Chats durchsuchen, Projekt wechseln', aliases: ['verlauf', 'chats'], main: true },
  { id: 'panel', label: 'Seitenleiste: Aktivität, Hintergrund, Gedächtnis, Abo', aliases: ['seite', 'leiste', 'sidebar', 'background', 'running', 'log', 'aktivität'], main: true },
  { id: 'ai', label: 'Gehirn wählen: Claude Code · Gemini', aliases: ['ki', 'brain', 'model', 'gehirn'], main: true },
  { id: 'speed', label: 'Tempo: schnell (Standard) oder gründlich', aliases: ['tempo', 'fast', 'schnell', 'gründlich', 'gruendlich'], main: true },
  { id: 'phone', label: 'Handy: Helios am iPhone öffnen (Tailscale, QR-Code)', aliases: ['handy', 'iphone', 'mobile', 'remote', 'fern'], main: true },
  { id: 'usage', label: 'Abo: wie viel noch übrig ist', aliases: ['abo', 'limit', 'nutzung'], main: true },
  { id: 'help', label: 'Erklärung: was Helios kann, alle Befehle', aliases: ['hilfe', 'erklärung', 'erklaerung', 'commands', 'befehle', '?'], main: true },
  { id: 'new', label: 'Neuer Chat', aliases: ['neu', 'clear'], main: true },
  { id: 'stocks', label: 'Börse: Watchlist, Musterdepot, Order-Zettel', aliases: ['börse', 'boerse', 'depot', 'aktien'], main: true },
  { id: 'import', label: 'Alte Chats von Claude und ChatGPT nach Obsidian holen', aliases: ['archiv', 'export', 'chatgpt', 'importieren'] },
  { id: 'auto', label: 'Automatisierungen', aliases: ['automatisierung', 'automation', 'routinen'] },
  { id: 'vault', label: 'Tresor (Stufe Rot)', aliases: ['tresor', 'passwörter'] },
  { id: 'projects', label: 'Projekt-Übersicht: Aufgaben, Notizen, Chats', aliases: ['projekt', 'projekte', 'project'] },
  { id: 'learn', label: 'Fällige Karteikarten abfragen', aliases: ['lernen', 'karten', 'cards'] },
  { id: 'explain', label: 'Erklär-Modus an/aus (Hinweise statt Lösung)', aliases: ['erklär', 'erklaer', 'lernmodus'] },
  { id: 'obsidian', label: 'Diesen Chat in Obsidian öffnen', aliases: ['notiz'] },
  { id: 'animation', label: 'Animation: Ruhig · Lebendig · Kraftvoll · Maximal', aliases: ['anim', 'bewegung'] },
  { id: 'lock', label: 'Stufe Rot sofort sperren', aliases: ['sperren'] },
  { id: 'about', label: 'Über Helios', aliases: ['info', 'über'] }
]

const FILLER = new Set(['open', 'show', 'search', 'öffne', 'zeig', 'suche', 'go'])

/** Zerlegt „/open settings“, „//search history“, „/ai gemini“ in Wörter ohne Füllwörter. */
function words(input: string): string[] {
  const w = input.replace(/^\s*\/+/, '').trim().toLowerCase().split(/\s+/).filter(Boolean)
  while (w.length > 1 && FILLER.has(w[0])) w.shift()
  return w
}

/** Ist die Eingabe ein Befehl (beginnt mit /)? */
export function isCommand(input: string): boolean {
  return /^\s*\//.test(input) && !input.includes('\n')
}

/** Passt eine Eingabe genau zu einem Befehl? Gibt Befehl und Rest (z. B. „gemini“) zurück. */
export function parseCommand(input: string): { cmd: Command; arg: string } | null {
  if (!isCommand(input)) return null
  const w = words(input)
  if (!w.length) return null
  const cmd = COMMANDS.find((c) => c.id === w[0] || c.aliases.includes(w[0]))
  return cmd ? { cmd, arg: w.slice(1).join(' ') } : null
}

/** Vorschläge für die Liste: erst Name, dann Alias am Anfang, dann Beschreibung. */
export function suggest(input: string): Command[] {
  if (!isCommand(input)) return []
  const w = words(input)
  const q = w[0] ?? ''
  if (!q) return COMMANDS
  const score = (c: Command): number => {
    if (c.id === q || c.aliases.includes(q)) return 0
    if (c.id.startsWith(q)) return 1
    if (c.aliases.some((a) => a.startsWith(q))) return 2
    if (c.label.toLowerCase().includes(q)) return 3
    return 9
  }
  return COMMANDS.map((c) => [c, score(c)] as const).filter(([, s]) => s < 9).sort((a, b) => a[1] - b[1]).map(([c]) => c)
}

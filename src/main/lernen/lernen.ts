// Lern-Dateien im Vault: Karteikarten-Stapel und Quiz-Ergebnisse unter Agent/Lernen/.

import { promises as fs } from 'node:fs'
import path from 'node:path'
import type { CardRating, Flashcard } from '../../shared/types'
import { atomicWrite, exists, safeFileName, type VaultService } from '../obsidian/vault'
import { addCards, applyRatings, isDue, newDeck, parseDeck } from './karteikarten'

export interface QuizResult {
  thema: string
  richtig: number
  gesamt: number
  falsch: string[]
}

export class LearnFiles {
  constructor(
    private readonly vault: VaultService,
    private readonly ready: () => Promise<boolean>
  ) {}

  private async dir(): Promise<string> {
    if (!(await this.ready())) throw new Error('Karteikarten brauchen einen eingerichteten Obsidian-Vault (Einstellungen › Obsidian).')
    const d = this.vault.agentPath('Lernen', 'Karteikarten')
    await fs.mkdir(d, { recursive: true })
    return d
  }

  private deckPath(dir: string, stapel: string): string {
    return path.join(dir, `${safeFileName(stapel)}.md`)
  }

  async decks(): Promise<string[]> {
    if (!(await this.ready())) return []
    const d = await this.dir()
    return (await fs.readdir(d)).filter((f) => f.endsWith('.md') && !f.startsWith('.')).map((f) => f.slice(0, -3)).sort((a, b) => a.localeCompare(b, 'de'))
  }

  async cards(stapel: string, today: string): Promise<Flashcard[]> {
    const p = this.deckPath(await this.dir(), stapel)
    if (!(await exists(p))) return []
    return parseDeck(safeFileName(stapel), await fs.readFile(p, 'utf8'), today)
  }

  /** Fällige Karten, aus einem Stapel oder aus allen. Neue und lange nicht gesehene zuerst. */
  async due(today: string, stapel?: string): Promise<Flashcard[]> {
    const names = stapel ? [safeFileName(stapel)] : await this.decks()
    const all: Flashcard[] = []
    for (const n of names) all.push(...(await this.cards(n, today)).filter((c) => isDue(c, today)))
    return all.sort((a, b) => a.faellig.localeCompare(b.faellig) || a.stufe - b.stufe)
  }

  async countDue(today: string): Promise<number> {
    try {
      return (await this.due(today)).length
    } catch {
      return 0
    }
  }

  async add(stapel: string, cards: { frage: string; antwort: string }[], today: string): Promise<{ added: number; rel: string }> {
    const name = safeFileName(stapel)
    const p = this.deckPath(await this.dir(), name)
    const text = (await exists(p)) ? await fs.readFile(p, 'utf8') : newDeck(name)
    const r = addCards(name, text, cards, today)
    if (r.added || !(await exists(p))) await atomicWrite(p, r.text)
    return { added: r.added, rel: `Agent/Lernen/Karteikarten/${name}.md` }
  }

  async rate(ratings: { id: string; rating: CardRating }[], today: string): Promise<number> {
    const byDeck = new Map<string, Map<string, CardRating>>()
    for (const r of ratings) {
      const stapel = r.id.slice(0, r.id.lastIndexOf('#'))
      if (!stapel) continue
      if (!byDeck.has(stapel)) byDeck.set(stapel, new Map())
      byDeck.get(stapel)!.set(r.id, r.rating)
    }
    const dir = await this.dir()
    let n = 0
    for (const [stapel, map] of byDeck) {
      const p = this.deckPath(dir, stapel)
      if (!(await exists(p))) continue
      const text = await fs.readFile(p, 'utf8')
      await atomicWrite(p, applyRatings(stapel, text, map, today))
      n += map.size
    }
    return n
  }

  /** Hängt ein Quiz-Ergebnis an Agent/Lernen/Quiz-Ergebnisse.md an. */
  async recordQuiz(r: QuizResult, day: string, time: string): Promise<void> {
    if (!(await this.ready())) return
    const p = this.vault.agentPath('Lernen', 'Quiz-Ergebnisse.md')
    await fs.mkdir(path.dirname(p), { recursive: true })
    if (!(await exists(p))) {
      await fs.writeFile(p, '# Quiz-Ergebnisse\n\nJedes Quiz mit Helios, das neueste unten.\n\n| Datum | Thema | Ergebnis | Falsch beantwortet |\n| --- | --- | --- | --- |\n')
    }
    const cell = (s: string) => s.replace(/\|/g, '/').replace(/\s+/g, ' ').trim()
    const pct = r.gesamt ? Math.round((r.richtig / r.gesamt) * 100) : 0
    const wrong = r.falsch.map((f) => cell(f).slice(0, 80)).join('; ') || '–'
    await fs.appendFile(p, `| ${day} ${time} | ${cell(r.thema)} | ${r.richtig}/${r.gesamt} (${pct} %) | ${wrong} |\n`)
  }
}

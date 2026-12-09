// Karteikarten mit Leitner-System, gespeichert als lesbare Notizen:
//   Agent/Lernen/Karteikarten/<Stapel>.md
//   - Frage :: Antwort <!--helios:stufe=2,faellig=2026-12-12-->
// Zeilen ohne Kommentar sind neue Karten (Stufe 0, sofort fällig).
// Du kannst Karten in Obsidian selbst schreiben, ändern oder löschen.

import { createHash } from 'node:crypto'
import type { CardRating, Flashcard } from '../../shared/types'
import { isoDay } from '../projekte/projektdatei'

/** Tage bis zur nächsten Abfrage je Leitner-Stufe 0–5. */
export const INTERVALS = [0, 1, 3, 7, 14, 30]
export const MAX_STAGE = INTERVALS.length - 1

const CARD_RE = /^- (.+?) :: (.+?)(?:\s*<!--helios:stufe=(\d+),faellig=(\d{4}-\d{2}-\d{2})-->)?\s*$/

export function cardId(stapel: string, frage: string): string {
  return `${stapel}#${createHash('sha1').update(frage.trim()).digest('hex').slice(0, 10)}`
}

export function parseDeck(stapel: string, text: string, today: string): Flashcard[] {
  const out: Flashcard[] = []
  const seen = new Set<string>()
  for (const line of text.replace(/\r\n/g, '\n').split('\n')) {
    const m = CARD_RE.exec(line)
    if (!m) continue
    const id = cardId(stapel, m[1])
    if (seen.has(id)) continue
    seen.add(id)
    const stufe = m[3] ? Math.min(MAX_STAGE, Number(m[3])) : 0
    out.push({ id, stapel, frage: m[1].trim(), antwort: m[2].trim(), stufe, faellig: m[4] ?? today })
  }
  return out
}

export function newDeck(stapel: string): string {
  return [
    '---',
    'typ: helios-karteikarten',
    `stapel: ${JSON.stringify(stapel)}`,
    '---',
    `# Karteikarten: ${stapel}`,
    '',
    'Eine Karte pro Zeile: `- Frage :: Antwort`. Den Lernstand merkt sich Helios im unsichtbaren Kommentar dahinter. Neue Zeilen ohne Kommentar fragt Helios beim nächsten Mal ab.',
    '',
    ''
  ].join('\n')
}

function oneLine(s: string): string {
  return s.replace(/\s+/g, ' ').replace(/::/g, ':').trim().slice(0, 500)
}

function cardLine(c: { frage: string; antwort: string; stufe: number; faellig: string }): string {
  return `- ${oneLine(c.frage)} :: ${oneLine(c.antwort)} <!--helios:stufe=${c.stufe},faellig=${c.faellig}-->`
}

/** Hängt Karten an. Fragen, die es im Stapel schon gibt, werden übersprungen. */
export function addCards(stapel: string, text: string, cards: { frage: string; antwort: string }[], today: string): { text: string; added: number } {
  const known = new Set(parseDeck(stapel, text, today).map((c) => c.id))
  const lines: string[] = []
  for (const c of cards) {
    const frage = oneLine(c.frage)
    const antwort = oneLine(c.antwort)
    if (!frage || !antwort) continue
    const id = cardId(stapel, frage)
    if (known.has(id)) continue
    known.add(id)
    lines.push(cardLine({ frage, antwort, stufe: 0, faellig: today }))
  }
  if (!lines.length) return { text, added: 0 }
  const base = text.endsWith('\n') ? text : `${text}\n`
  return { text: base + lines.join('\n') + '\n', added: lines.length }
}

function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number)
  return isoDay(new Date(y, m - 1, d + n))
}

/** Leitner: gewusst = eine Stufe hoch, schwer = Stufe bleibt (morgen wieder), nochmal = zurück auf 0 (morgen wieder). */
export function rateCard(card: Pick<Flashcard, 'stufe'>, rating: CardRating, today: string): { stufe: number; faellig: string } {
  if (rating === 3) {
    const stufe = Math.min(MAX_STAGE, card.stufe + 1)
    return { stufe, faellig: addDays(today, INTERVALS[stufe]) }
  }
  if (rating === 2) return { stufe: card.stufe, faellig: addDays(today, 1) }
  return { stufe: 0, faellig: addDays(today, 1) }
}

/** Schreibt neue Lernstände in den Text des Stapels. Unbekannte IDs werden ignoriert. */
export function applyRatings(stapel: string, text: string, ratings: Map<string, CardRating>, today: string): string {
  return text
    .split('\n')
    .map((line) => {
      const m = CARD_RE.exec(line.replace(/\r$/, ''))
      if (!m) return line
      const rating = ratings.get(cardId(stapel, m[1]))
      if (!rating) return line
      const current = { stufe: m[3] ? Math.min(MAX_STAGE, Number(m[3])) : 0 }
      const next = rateCard(current, rating, today)
      return cardLine({ frage: m[1], antwort: m[2], ...next })
    })
    .join('\n')
}

export function isDue(card: Flashcard, today: string): boolean {
  return card.faellig <= today
}

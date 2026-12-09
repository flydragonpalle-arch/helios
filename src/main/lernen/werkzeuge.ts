// Werkzeuge für den Lernmodus: Quiz-Fragen und Karteikarten.
// Quiz und Abfrage warten auf deine Eingabe im Chat (gelbe bzw. blaue Box).

import { randomUUID } from 'node:crypto'
import type { CardRating, QuizItem } from '../../shared/types'
import type { ToolDef } from '../werkzeuge'
import { list, num, str } from '../werkzeuge/types'
import type { LearnFiles, QuizResult } from './lernen'

const LETTERS = ['a', 'b', 'c', 'd']

/** Sammelt die Quizfragen einer Antwort, damit sie im Chat bleiben und das Ergebnis gespeichert wird. */
export class QuizSession {
  readonly items: QuizItem[] = []
  stopped = false

  constructor(private readonly onItem: (item: QuizItem) => void) {}

  add(item: QuizItem): void {
    this.items.push(item)
    this.onItem(structuredClone(item))
  }

  score(): { richtig: number; beantwortet: number } {
    const answered = this.items.filter((i) => i.gewaehlt !== undefined && i.gewaehlt >= 0)
    return { richtig: answered.filter((i) => i.gewaehlt === i.richtig).length, beantwortet: answered.length }
  }

  results(): QuizResult[] {
    const by = new Map<string, QuizResult>()
    for (const i of this.items) {
      if (i.gewaehlt === undefined || i.gewaehlt < 0) continue
      const r = by.get(i.thema) ?? { thema: i.thema, richtig: 0, gesamt: 0, falsch: [] }
      r.gesamt++
      if (i.gewaehlt === i.richtig) r.richtig++
      else r.falsch.push(i.frage)
      by.set(i.thema, r)
    }
    return [...by.values()]
  }
}

export interface LearnToolEnv {
  files: LearnFiles
  quiz: QuizSession
  today(): string
  /** Karteikarten haben sich geändert (für die Anzeige „N Karten fällig“). */
  changed(): void
}

export function learnTools(env: LearnToolEnv): ToolDef[] {
  const quiz: ToolDef = {
    name: 'quiz_frage',
    short: 'quiz',
    meta: true,
    description:
      'Stellt dem Nutzer EINE Multiple-Choice-Frage als Quiz-Box und wartet auf seine Antwort. Die Box zeigt sofort, ob es richtig war, und deine Erklärung. ' +
      'Rufe es für jede Frage einzeln auf, nacheinander. Die Antwort sagt dir, ob es weitergehen soll.',
    parameters: {
      type: 'object',
      properties: {
        thema: { type: 'string', description: 'Thema des Quiz, für alle Fragen gleich' },
        frage: { type: 'string', description: 'Die Frage' },
        antworten: { type: 'array', description: '2 bis 4 Antwortmöglichkeiten, ohne Buchstaben davor', items: { type: 'string' } },
        richtig: { type: 'string', enum: LETTERS, description: 'Buchstabe der richtigen Antwort' },
        erklaerung: { type: 'string', description: 'Warum die richtige Antwort stimmt und was an den anderen falsch ist (2–4 Sätze)' },
        nummer: { type: 'integer', description: 'Nummer dieser Frage, ab 1' },
        gesamt: { type: 'integer', description: 'Geplante Anzahl Fragen' },
        einleitung: { type: 'string', description: 'Optional: Text über der Frage, z. B. die gewünschte genauere Erklärung zur vorigen Frage' }
      },
      required: ['thema', 'frage', 'antworten', 'richtig', 'erklaerung']
    },
    label: (a) => String(a.frage ?? ''),
    async run(args, ctx) {
      if (env.quiz.stopped) throw new Error('Der Nutzer hat das Quiz beendet. Stelle keine weiteren Fragen.')
      const antworten = list(args, 'antworten').map((x) => String(x.text ?? '').replace(/^\s*\[?[a-d][\])]\s*/i, '').trim()).filter(Boolean).slice(0, 4)
      if (antworten.length < 2) throw new Error('Mindestens zwei Antworten angeben')
      const letter = str(args, 'richtig').trim().toLowerCase().replace(/[^a-d]/g, '')
      const richtig = LETTERS.indexOf(letter)
      if (richtig < 0 || richtig >= antworten.length) throw new Error('"richtig" muss der Buchstabe einer der Antworten sein')
      const item: QuizItem = {
        id: randomUUID(),
        thema: str(args, 'thema').trim().slice(0, 80),
        frage: str(args, 'frage').trim().slice(0, 600),
        antworten,
        richtig,
        erklaerung: str(args, 'erklaerung').trim().slice(0, 1500),
        nummer: num(args, 'nummer', false),
        gesamt: num(args, 'gesamt', false)
      }
      const intro = str(args, 'einleitung', false).trim()
      if (intro) item.einleitung = intro.slice(0, 3000)
      const a = await ctx.interact({ kind: 'quiz', item: structuredClone(item) })
      item.gewaehlt = a.choice ?? -1
      env.quiz.add(item)
      const { richtig: r, beantwortet: n } = env.quiz.score()
      const verdict = a.choice === null ? 'Nicht beantwortet.' : a.choice === richtig ? 'Richtig.' : `Falsch (gewählt: ${LETTERS[a.choice]}, richtig: ${LETTERS[richtig]}).`
      const last = item.nummer !== undefined && item.gesamt !== undefined && item.nummer >= item.gesamt
      let next: string
      if (a.next === 'stopp') {
        env.quiz.stopped = true
        next = 'Der Nutzer beendet das Quiz. Stelle keine weiteren Fragen. Fasse das Ergebnis kurz zusammen und nenne, was er wiederholen sollte.'
      } else if (a.next === 'erklaeren') {
        next = last
          ? 'Der Nutzer möchte diese Frage genauer erklärt haben. Erkläre sie in deiner Antwort ausführlicher, dann fasse das Ergebnis zusammen.'
          : 'Der Nutzer möchte diese Frage genauer erklärt haben. Schreibe die ausführlichere Erklärung in das Feld einleitung der nächsten quiz_frage.'
      } else {
        next = last ? 'Das war die letzte Frage. Fasse das Ergebnis kurz zusammen und nenne, was er wiederholen sollte.' : 'Stelle die nächste Frage.'
      }
      return `${verdict} Stand: ${r} von ${n} richtig. ${next}`
    }
  }

  const add: ToolDef = {
    name: 'karteikarten_anlegen',
    short: 'karten',
    description: 'Legt Karteikarten in einem Stapel an (Agent/Lernen/Karteikarten/<Stapel>.md). Kurze Fragen, knappe Antworten, eine Sache pro Karte.',
    parameters: {
      type: 'object',
      properties: {
        stapel: { type: 'string', description: 'Name des Stapels, z. B. Ableitungen' },
        karten: {
          type: 'array',
          description: 'Die Karten',
          items: {
            type: 'object',
            properties: { frage: { type: 'string', description: 'Vorderseite' }, antwort: { type: 'string', description: 'Rückseite' } },
            required: ['frage', 'antwort']
          }
        }
      },
      required: ['stapel', 'karten']
    },
    label: (a) => `${Array.isArray(a.karten) ? a.karten.length : ''} Karten → ${String(a.stapel ?? '')}`,
    async run(args) {
      const cards = list(args, 'karten').slice(0, 100).map((x) => ({ frage: String(x.frage ?? ''), antwort: String(x.antwort ?? '') }))
      const r = await env.files.add(str(args, 'stapel'), cards, env.today())
      env.changed()
      const skipped = cards.length - r.added
      return `${r.added} ${r.added === 1 ? 'Karte' : 'Karten'} angelegt in ${r.rel}${skipped ? ` (${skipped} gab es schon oder waren leer)` : ''}. Neue Karten sind sofort fällig.`
    }
  }

  const review: ToolDef = {
    name: 'karteikarten_abfragen',
    short: 'karten',
    description:
      'Fragt fällige Karteikarten ab (Leitner-System). Der Nutzer dreht jede Karte um und bewertet sich selbst; Helios plant die nächste Abfrage. Ohne Stapel: alle fälligen Karten.',
    parameters: {
      type: 'object',
      properties: {
        stapel: { type: 'string', description: 'Nur diesen Stapel abfragen' },
        anzahl: { type: 'integer', description: 'Höchstens so viele Karten (Standard 20)' }
      },
      required: []
    },
    label: (a) => (a.stapel ? `Stapel ${String(a.stapel)}` : 'fällige Karten'),
    async run(args, ctx) {
      const today = env.today()
      const stapel = str(args, 'stapel', false).trim() || undefined
      const max = Math.max(1, Math.min(50, num(args, 'anzahl', false) ?? 20))
      const due = (await env.files.due(today, stapel)).slice(0, max)
      if (!due.length) {
        const decks = await env.files.decks()
        return decks.length
          ? `Heute ist keine Karte fällig${stapel ? ` im Stapel ${stapel}` : ''}. Vorhandene Stapel: ${decks.join(', ')}.`
          : 'Es gibt noch keine Karteikarten. Biete an, welche anzulegen.'
      }
      const a = await ctx.interact({ kind: 'cards', cards: due })
      const valid = new Set(due.map((c) => c.id))
      const ratings = a.ratings.filter((r) => valid.has(r.id) && [1, 2, 3].includes(r.rating))
      if (ratings.length) await env.files.rate(ratings, today)
      env.changed()
      const count = (n: CardRating) => ratings.filter((r) => r.rating === n).length
      if (!ratings.length) return 'Der Nutzer hat die Abfrage ohne Bewertung beendet.'
      return `${ratings.length} von ${due.length} Karten abgefragt: ${count(3)} gewusst, ${count(2)} schwer, ${count(1)} nochmal. Die nächsten Termine sind gespeichert. Sag kurz, wie es lief; bei vielen „nochmal“ biete an, das Thema zu erklären.`
    }
  }

  return [quiz, add, review]
}

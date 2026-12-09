// Prüft Antworten aus der Oberfläche, bevor sie in den Kern gehen (IPC ist eine Vertrauensgrenze).

import type { CardRating, InteractionAnswer } from '../../shared/types'

export function sanitizeAnswer(raw: unknown): InteractionAnswer | null {
  if (!raw || typeof raw !== 'object') return null
  const a = raw as Record<string, unknown>
  switch (a.kind) {
    case 'confirm':
      return {
        kind: 'confirm',
        ok: a.ok === true,
        ...(typeof a.choice === 'string' && /^[\w-]{1,20}$/.test(a.choice) ? { choice: a.choice } : {})
      }
    case 'plan': {
      const choice = a.choice === 'ja' || a.choice === 'aendern' ? a.choice : 'nein'
      const text = typeof a.text === 'string' ? a.text.slice(0, 2000) : undefined
      return { kind: 'plan', choice, ...(text ? { text } : {}) }
    }
    case 'quiz': {
      const c = typeof a.choice === 'number' && Number.isInteger(a.choice) && a.choice >= 0 && a.choice < 4 ? a.choice : null
      const next = a.next === 'weiter' || a.next === 'erklaeren' ? a.next : 'stopp'
      return { kind: 'quiz', choice: c, next }
    }
    case 'cards': {
      const list = Array.isArray(a.ratings) ? a.ratings : []
      const ratings = list
        .slice(0, 200)
        .filter((r): r is { id: string; rating: CardRating } =>
          !!r && typeof (r as { id?: unknown }).id === 'string' && [1, 2, 3].includes((r as { rating?: unknown }).rating as number))
        .map((r) => ({ id: r.id.slice(0, 200), rating: r.rating }))
      return { kind: 'cards', ratings }
    }
    default:
      return null
  }
}

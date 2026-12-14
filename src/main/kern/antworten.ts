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
    case 'rot': {
      const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : undefined)
      const values: Record<string, string> = {}
      if (a.values && typeof a.values === 'object') {
        for (const [k, v] of Object.entries(a.values as Record<string, unknown>).slice(0, 12)) {
          if (/^[\w-]{1,30}$/.test(k) && typeof v === 'string') values[k] = v.slice(0, 4000)
        }
      }
      const password = str(a.password, 200)
      const code = str(a.code, 12)
      return { kind: 'rot', ok: a.ok === true, ...(password ? { password } : {}), ...(code ? { code } : {}), ...(Object.keys(values).length ? { values } : {}) }
    }
    case 'tresor':
      return { kind: 'tresor', ok: true }
    default:
      return null
  }
}

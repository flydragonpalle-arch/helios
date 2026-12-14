// Zeitpläne: Wochentage (1 = Mo … 7 = So) und Uhrzeit, in der lokalen Zeit des Macs.

const NAMEN = ['mo', 'di', 'mi', 'do', 'fr', 'sa', 'so']
export const TAG_KURZ = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']

/** „Mo-Fr“, „täglich“, „Sa, So“, „werktags“, ["Mo","Mi"] oder [1,3] → [1..7] */
export function parseTage(v: unknown): number[] {
  const raw = Array.isArray(v) ? v.map(String).join(',') : String(v ?? '').trim()
  const t = raw.toLowerCase()
  if (!t || /täglich|taeglich|jeden tag|immer|alle/.test(t)) return [1, 2, 3, 4, 5, 6, 7]
  if (/werktag|wochentag|mo\s*-\s*fr/.test(t) && !/sa|so/.test(t.replace(/mo\s*-\s*fr/, ''))) return [1, 2, 3, 4, 5]
  if (/wochenende/.test(t)) return [6, 7]
  const out = new Set<number>()
  for (const part of t.split(/[,;\s]+/).filter(Boolean)) {
    const range = part.match(/^([a-zä]{2})[a-zä]*\s*-\s*([a-zä]{2})/)
    const idx = (s: string) => NAMEN.indexOf(s.slice(0, 2)) + 1
    if (range && idx(range[1]) && idx(range[2])) {
      let a = idx(range[1])
      const b = idx(range[2])
      for (let i = 0; i < 7; i++) {
        out.add(a)
        if (a === b) break
        a = (a % 7) + 1
      }
    } else if (/^[1-7]$/.test(part)) out.add(Number(part))
    else if (idx(part)) out.add(idx(part))
  }
  if (!out.size) throw new Error(`Wochentage „${raw}“ nicht verstanden. Beispiele: täglich, Mo-Fr, Sa, So`)
  return [...out].sort((a, b) => a - b)
}

export function parseUhrzeit(v: unknown): string {
  const m = String(v ?? '').trim().match(/^(\d{1,2})(?:[:.](\d{2}))?\s*(uhr)?$/i)
  if (!m) throw new Error(`Uhrzeit „${v}“ bitte als HH:MM angeben`)
  const h = Number(m[1])
  const min = Number(m[2] ?? 0)
  if (h > 23 || min > 59) throw new Error(`Uhrzeit „${v}“ gibt es nicht`)
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`
}

export function tageText(tage: number[]): string {
  const k = tage.join(',')
  if (k === '1,2,3,4,5,6,7') return 'täglich'
  if (k === '1,2,3,4,5') return 'Mo–Fr'
  if (k === '6,7') return 'Sa, So'
  return tage.map((t) => TAG_KURZ[t - 1]).join(', ')
}

const isoWeekday = (d: Date) => ((d.getDay() + 6) % 7) + 1

/** Der letzte geplante Zeitpunkt, der nicht nach now liegt (höchstens 8 Tage zurück). */
export function lastSlot(tage: number[], uhrzeit: string, now: Date): Date | null {
  const [h, m] = uhrzeit.split(':').map(Number)
  for (let back = 0; back <= 8; back++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back, h, m, 0, 0)
    if (d <= now && tage.includes(isoWeekday(d))) return d
  }
  return null
}

/** Der nächste geplante Zeitpunkt nach now. */
export function nextSlot(tage: number[], uhrzeit: string, now: Date): Date | null {
  const [h, m] = uhrzeit.split(':').map(Number)
  for (let fwd = 0; fwd <= 8; fwd++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + fwd, h, m, 0, 0)
    if (d > now && tage.includes(isoWeekday(d))) return d
  }
  return null
}

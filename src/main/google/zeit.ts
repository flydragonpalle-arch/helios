// Datum und Uhrzeit für Kalender und Mails, in deiner Zeitzone.

export function localTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Berlin'
}

export const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/
export const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/

/** "2026-12-10" oder "2026-12-10T15:00" in das Google-Format (ohne Umrechnung, mit Zeitzone). */
export function toGoogleTime(v: string, tz: string): { date: string } | { dateTime: string; timeZone: string } {
  const s = v.trim().replace(' ', 'T')
  if (DATE_ONLY.test(s)) return { date: s }
  if (DATE_TIME.test(s)) return { dateTime: s.length === 16 ? `${s}:00` : s, timeZone: tz }
  throw new Error(`Zeit „${v}“ bitte als JJJJ-MM-TT oder JJJJ-MM-TTTHH:MM angeben`)
}

export function addMinutes(v: string, minutes: number): string {
  const [d, t] = v.trim().replace(' ', 'T').split('T')
  const [y, m, day] = d.split('-').map(Number)
  const [h, mi] = t.split(':').map(Number)
  const x = new Date(Date.UTC(y, m - 1, day, h, mi + minutes))
  return x.toISOString().slice(0, 16)
}

export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}

/** Lokale Wanduhrzeit (z. B. "2026-12-10T00:00") in der Zeitzone tz als RFC3339 mit Versatz. */
export function zonedToRfc3339(local: string, tz: string): string {
  const [d, t = '00:00'] = local.split('T')
  const [y, m, day] = d.split('-').map(Number)
  const [h, mi] = t.split(':').map(Number)
  const guess = Date.UTC(y, m - 1, day, h, mi)
  // Versatz zum tatsächlichen Zeitpunkt (bei Zeitumstellung einmal nachkorrigiert)
  const off = offsetMinutes(guess - offsetMinutes(guess, tz) * 60_000, tz)
  const p = (n: number) => String(n).padStart(2, '0')
  const abs = Math.abs(off)
  return `${d}T${p(h)}:${p(mi)}:00${off >= 0 ? '+' : '-'}${p(Math.floor(abs / 60))}:${p(abs % 60)}`
}

function offsetMinutes(utcMs: number, tz: string): number {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(new Date(utcMs))
    .reduce<Record<string, number>>((a, p) => (p.type !== 'literal' ? { ...a, [p.type]: Number(p.value) } : a), {})
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute)
  return Math.round((asUtc - Math.floor(utcMs / 60_000) * 60_000) / 60_000)
}

const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa']

/** Anzeige eines Google-Termins: "Do 10.12. 15:00–16:00" oder "Do 10.12. ganztägig". */
export function formatEventTime(start: { date?: string; dateTime?: string }, end: { date?: string; dateTime?: string } | undefined, tz: string): string {
  if (start.date) {
    const [y, m, d] = start.date.split('-').map(Number)
    const wd = WD[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]
    const last = end?.date ? addDays(end.date, -1) : start.date
    const tail = last !== start.date ? ` bis ${Number(last.slice(8))}.${Number(last.slice(5, 7))}.` : ''
    return `${wd} ${d}.${m}. ganztägig${tail}`
  }
  // Ohne Versatz ("2026-12-11T20:00:00") ist es Wanduhrzeit in tz, nicht Rechnerzeit
  const abs = (v: string) => (/(Z|[+-]\d{2}:\d{2})$/.test(v) ? v : zonedToRfc3339(v.slice(0, 16), tz))
  const fmt = (iso: string, withDay: boolean) => {
    const parts = new Intl.DateTimeFormat('de-DE', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date(abs(iso)))
      .reduce<Record<string, string>>((a, p) => ({ ...a, [p.type]: p.value }), {})
    const time = `${parts.hour}:${parts.minute}`
    return withDay ? `${parts.weekday.replace('.', '')} ${parts.day}.${parts.month}. ${time}` : time
  }
  const s = fmt(start.dateTime as string, true)
  if (!end?.dateTime) return s
  const sameDay = new Date(abs(start.dateTime as string)).toLocaleDateString('de-DE', { timeZone: tz }) === new Date(abs(end.dateTime)).toLocaleDateString('de-DE', { timeZone: tz })
  return `${s}–${fmt(end.dateTime, !sameDay)}`
}

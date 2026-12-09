// Datumsanzeige für Projekte: „heute“, „morgen“, „Fr 12.12.“, „vor 3 Tagen“.

export function parseDay(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function daysFromToday(iso: string, now = new Date()): number {
  const a = parseDay(iso)
  const b = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((a.getTime() - b.getTime()) / 86_400_000)
}

export function dueLabel(iso: string, now = new Date()): string {
  const d = daysFromToday(iso, now)
  if (d === 0) return 'heute'
  if (d === 1) return 'morgen'
  if (d === -1) return 'gestern'
  const date = parseDay(iso)
  const wd = date.toLocaleDateString('de-DE', { weekday: 'short' }).replace('.', '')
  const dm = `${date.getDate()}.${date.getMonth() + 1}.`
  return d > 1 && d < 7 ? `${wd} ${dm}` : `${dm}${date.getFullYear() !== now.getFullYear() ? date.getFullYear() : ''}`
}

export function countdown(iso: string, now = new Date()): string {
  const d = daysFromToday(iso, now)
  if (d === 0) return 'heute'
  if (d === 1) return 'morgen'
  if (d > 1) return `noch ${d} Tage`
  return d === -1 ? 'seit gestern vorbei' : `seit ${-d} Tagen vorbei`
}

export function longDate(iso: string): string {
  return parseDay(iso).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' })
}

export function relativeAgo(isoTime: string, now = new Date()): string {
  const t = new Date(isoTime)
  const d = daysFromToday(`${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`, now)
  if (d === 0) return 'heute'
  if (d === -1) return 'gestern'
  return `${t.getDate()}.${t.getMonth() + 1}.`
}

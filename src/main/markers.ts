// Erkennt den Gedächtnis-Vorschlag <merken>…</merken> in einer Antwort
// und entfernt ihn aus dem sichtbaren Text.

const MERKEN = /<merken>([\s\S]*?)<\/merken>/gi

export function extractProposals(text: string): { text: string; proposals: string[] } {
  const proposals: string[] = []
  const cleaned = text.replace(MERKEN, (_m, inner: string) => {
    const t = inner.replace(/\s+/g, ' ').trim()
    if (t) proposals.push(t)
    return ''
  })
  // höchstens ein Vorschlag pro Antwort (Regel), Rest verwerfen
  return { text: cleaned.replace(/\n{3,}/g, '\n\n').trimEnd(), proposals: proposals.slice(0, 1) }
}

/** Während des Streamens: unvollständige Marker nicht anzeigen. */
export function hidePartialMarker(text: string): string {
  const closed = text.replace(MERKEN, '')
  const lower = closed.toLowerCase()
  const open = lower.indexOf('<merken>')
  if (open >= 0) return closed.slice(0, open)
  const tag = '<merken>'
  for (let k = tag.length - 1; k > 0; k--) {
    if (lower.endsWith(tag.slice(0, k))) return closed.slice(0, closed.length - k)
  }
  return closed
}

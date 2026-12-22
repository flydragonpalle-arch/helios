// Stufe 5b: Order-Zettel für Plus500. Plus500 hat für Privatkunden keine Schnittstelle und
// verbietet automatisches Handeln. Helios rechnet die Order deshalb nur durch; der Nutzer
// tippt sie selbst in Plus500 ein. Es wird nie Geld bewegt.

import { randomBytes } from 'node:crypto'
import type { OrderZettel, Quote } from '../../shared/types'
import { DepotError } from './depot'
import { eur } from './kurse'

export const PLUS500_URL = 'https://app.plus500.com/'
export const MAX_HEBEL = 300

export interface ZettelInput {
  aktion: 'kauf' | 'verkauf'
  /** Menge direkt oder … */
  menge?: number
  /** … Einsatz (Margin) in Euro, daraus Menge = Einsatz × Hebel / Kurs */
  einsatz?: number
  hebel?: number
  stopLoss?: number
  takeProfit?: number
  grund?: string
}

const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d

/** Rechnet einen Zettel durch und prüft ihn (Stop und Ziel auf der richtigen Seite). */
export function berechneZettel(q: Quote, i: ZettelInput, now: Date): OrderZettel {
  const kurs = q.priceEur
  if (!(kurs > 0)) throw new DepotError('Kein gültiger Kurs')
  const hebel = i.hebel ?? 1
  if (!Number.isFinite(hebel) || hebel < 1 || hebel > MAX_HEBEL) throw new DepotError(`Hebel muss zwischen 1 und ${MAX_HEBEL} liegen`)
  let menge = i.menge
  if (menge === undefined && i.einsatz !== undefined) {
    if (!(i.einsatz > 0)) throw new DepotError('Einsatz muss größer als 0 sein')
    menge = (i.einsatz * hebel) / kurs
    menge = menge >= 10 ? Math.floor(menge) : round(menge, 3)
  }
  if (menge === undefined || !Number.isFinite(menge) || menge <= 0) throw new DepotError('Menge oder Einsatz fehlt')
  const long = i.aktion === 'kauf'
  const sl = i.stopLoss ?? null
  const tp = i.takeProfit ?? null
  if (sl !== null && (long ? sl >= kurs : sl <= kurs)) {
    throw new DepotError(`Stop-Loss ${eur(sl)} liegt auf der falschen Seite: bei ${long ? 'Kauf unter' : 'Verkauf über'} dem Kurs ${eur(kurs)}`)
  }
  if (tp !== null && (long ? tp <= kurs : tp >= kurs)) {
    throw new DepotError(`Take-Profit ${eur(tp)} liegt auf der falschen Seite: bei ${long ? 'Kauf über' : 'Verkauf unter'} dem Kurs ${eur(kurs)}`)
  }
  const positionswert = round(menge * kurs)
  return {
    id: `z${now.getTime().toString(36)}${randomBytes(2).toString('hex')}`,
    zeit: now.toISOString(),
    aktion: i.aktion,
    symbol: q.symbol,
    name: q.name,
    menge,
    kurs: round(kurs, 4),
    hebel,
    stopLoss: sl,
    takeProfit: tp,
    positionswert,
    margin: round(positionswert / hebel),
    risiko: sl === null ? null : round(Math.abs(kurs - sl) * menge),
    chance: tp === null ? null : round(Math.abs(tp - kurs) * menge),
    grund: (i.grund ?? '').trim().slice(0, 500),
    status: 'offen'
  }
}

/** Der Zettel als Text, so wie der Nutzer ihn in Plus500 eintippt. */
export function zettelText(z: OrderZettel): string {
  const crv = z.risiko && z.chance ? ` · Chance/Risiko ${round(z.chance / z.risiko, 1).toLocaleString('de-DE')} : 1` : ''
  return [
    `Plattform:    Plus500 (CFD) – du tippst die Order selbst ein`,
    `Instrument:   ${z.name} (${z.symbol})`,
    `Richtung:     ${z.aktion === 'kauf' ? 'KAUFEN (auf steigende Kurse)' : 'VERKAUFEN (auf fallende Kurse)'}`,
    `Menge:        ${z.menge.toLocaleString('de-DE')} Einheiten`,
    `Kurs jetzt:   ca. ${eur(z.kurs)} (verzögert – in Plus500 gilt der Live-Kurs)`,
    `Hebel:        1:${z.hebel}`,
    `Stop-Loss:    ${z.stopLoss === null ? '– keiner (Verlust nicht begrenzt!)' : `${eur(z.stopLoss)}  → Verlust ca. ${eur(z.risiko!)}`}`,
    `Take-Profit:  ${z.takeProfit === null ? '–' : `${eur(z.takeProfit)}  → Gewinn ca. ${eur(z.chance!)}`}`,
    `Positionswert: ${eur(z.positionswert)} · Sicherheitsleistung (Margin) ca. ${eur(z.margin)}${crv}`,
    ...(z.grund ? ['', `Grund: ${z.grund}`] : [])
  ].join('\n')
}

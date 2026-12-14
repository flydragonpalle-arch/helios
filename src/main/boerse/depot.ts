// Watchlist, Musterdepot (Spielgeld) und Marktlage. Liegt im App-Ordner (boerse.json);
// eine lesbare Übersicht wird nach Obsidian gespiegelt (Agent/Börse/Übersicht.md).

import { promises as fs } from 'node:fs'
import type { BoerseData, DepotOrder, Quote } from '../../shared/types'
import { eur, signedPct } from './kurse'

export const START_KAPITAL = 10_000

export class DepotError extends Error {}

const EMPTY = (): BoerseData => ({
  watchlist: [],
  muster: { start: START_KAPITAL, cash: START_KAPITAL, positions: [], orders: [] },
  marktlage: null,
  broker: null
})

export class BoerseStore {
  private d: BoerseData = EMPTY()

  constructor(
    private readonly path: string,
    private readonly mirror: (markdown: string) => Promise<void> = async () => undefined,
    private readonly now: () => Date = () => new Date()
  ) {}

  async load(): Promise<void> {
    try {
      this.d = { ...EMPTY(), ...(JSON.parse(await fs.readFile(this.path, 'utf8')) as Partial<BoerseData>) }
    } catch {
      this.d = EMPTY()
    }
  }

  data(): BoerseData {
    return structuredClone(this.d)
  }

  setBroker(name: string | null): void {
    this.d.broker = name
  }

  async watch(add: { symbol: string; name: string }[], remove: string[]): Promise<BoerseData> {
    const rm = new Set(remove.map((s) => s.toUpperCase()))
    let list = this.d.watchlist.filter((w) => !rm.has(w.symbol.toUpperCase()) && !remove.some((r) => w.name.toLowerCase().includes(r.toLowerCase())))
    for (const a of add) if (!list.some((w) => w.symbol === a.symbol)) list = [...list, a]
    this.d.watchlist = list.slice(0, 40)
    await this.save()
    return this.data()
  }

  /** Order im Musterdepot zum aktuellen Kurs (in Euro). */
  async musterOrder(aktion: 'kauf' | 'verkauf', q: Quote, stueck: number): Promise<DepotOrder> {
    if (!Number.isFinite(stueck) || stueck <= 0) throw new DepotError('Stückzahl muss größer als 0 sein')
    const betrag = stueck * q.priceEur
    const m = this.d.muster
    const pos = m.positions.find((p) => p.symbol === q.symbol)
    if (aktion === 'kauf') {
      if (betrag > m.cash + 1e-6) throw new DepotError(`Zu wenig Spielgeld: ${eur(betrag)} nötig, ${eur(m.cash)} da`)
      m.cash -= betrag
      if (pos) {
        pos.einstand = (pos.einstand * pos.stueck + betrag) / (pos.stueck + stueck)
        pos.stueck += stueck
      } else {
        m.positions.push({ symbol: q.symbol, name: q.name, stueck, einstand: q.priceEur })
      }
    } else {
      if (!pos || pos.stueck + 1e-9 < stueck) throw new DepotError(`Im Musterdepot sind nur ${pos?.stueck ?? 0} Stück ${q.name}`)
      m.cash += betrag
      pos.stueck -= stueck
      if (pos.stueck < 1e-9) m.positions = m.positions.filter((p) => p !== pos)
    }
    const order: DepotOrder = { zeit: this.now().toISOString(), aktion, symbol: q.symbol, name: q.name, stueck, kurs: q.priceEur }
    m.orders = [order, ...m.orders].slice(0, 100)
    await this.save()
    return order
  }

  async resetMuster(): Promise<void> {
    this.d.muster = EMPTY().muster
    await this.save()
  }

  async setMarktlage(punkte: { titel: string; text: string }[], quellen: string[]): Promise<void> {
    this.d.marktlage = {
      zeit: this.now().toISOString(),
      punkte: punkte.slice(0, 8).map((p) => ({ titel: p.titel.slice(0, 120), text: p.text.slice(0, 600) })),
      quellen: quellen.filter((q) => /^https?:\/\//.test(q)).slice(0, 12)
    }
    await this.save()
  }

  /** Lesbare Übersicht für Obsidian. */
  markdown(quotes: Map<string, Quote> = new Map()): string {
    const d = this.d
    const value = (sym: string, stueck: number, fallback: number) => stueck * (quotes.get(sym)?.priceEur ?? fallback)
    const total = d.muster.cash + d.muster.positions.reduce((s, p) => s + value(p.symbol, p.stueck, p.einstand), 0)
    const lines = [
      '---', 'typ: helios-boerse', `stand: ${this.now().toISOString().slice(0, 16)}`, '---', '',
      '# Börse', '', '> Information, keine Anlageberatung. Kurse verzögert.', '',
      '## Watchlist', '', ...(d.watchlist.length ? d.watchlist.map((w) => `- ${w.name} (${w.symbol})`) : ['- (leer)']), '',
      '## Musterdepot (Spielgeld)', '', `Gesamtwert: ${eur(total)} · seit Start ${signedPct(((total - d.muster.start) / d.muster.start) * 100)} · Bargeld ${eur(d.muster.cash)}`, '',
      ...d.muster.positions.map((p) => `- ${p.name} (${p.symbol}): ${p.stueck} Stück, Einstand ${eur(p.einstand)}`),
      '', '### Letzte Orders', '',
      ...(d.muster.orders.length ? d.muster.orders.slice(0, 15).map((o) => `- ${o.zeit.slice(0, 10)} ${o.aktion === 'kauf' ? 'Kauf' : 'Verkauf'} ${o.stueck} ${o.name} zu ${eur(o.kurs)}`) : ['- (noch keine)'])
    ]
    if (d.marktlage) {
      lines.push('', `## Marktlage (${d.marktlage.zeit.slice(0, 10)})`, '', ...d.marktlage.punkte.map((p) => `- **${p.titel}:** ${p.text}`))
      if (d.marktlage.quellen.length) lines.push('', 'Quellen:', ...d.marktlage.quellen.map((q) => `- ${q}`))
    }
    return lines.join('\n') + '\n'
  }

  private async save(): Promise<void> {
    const tmp = `${this.path}.tmp`
    await fs.writeFile(tmp, JSON.stringify(this.d, null, 1))
    await fs.rename(tmp, this.path)
    await this.mirror(this.markdown()).catch(() => undefined)
  }
}

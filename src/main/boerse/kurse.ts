// Kurse ohne Schlüssel. Quelle: öffentliche Kursdaten von Yahoo Finance.
// Das ist keine offizielle Schnittstelle: Fällt sie aus, sagt Helios das und nutzt die Websuche.

import type { Quote } from '../../shared/types'

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>

export interface SearchHit {
  symbol: string
  name: string
  boerse: string
  art: string
}

export class QuoteError extends Error {
  readonly hint = 'Die kostenlose Kursquelle antwortet gerade nicht. Nutze die Websuche für aktuelle Kurse und sag dazu, dass sie verzögert sein können.'
}

const BASE = 'https://query1.finance.yahoo.com'
const HEADERS = { 'user-agent': 'Mozilla/5.0 (Macintosh) Helios', accept: 'application/json' }
const TTL = 60_000

interface ChartResult {
  meta: { symbol: string; currency?: string; regularMarketPrice?: number; chartPreviousClose?: number; regularMarketTime?: number; longName?: string; shortName?: string }
  timestamp?: number[]
  indicators: { quote: { close: (number | null)[] }[] }
}

export class QuoteSource {
  private cache = new Map<string, { at: number; q: Quote }>()
  private fx = new Map<string, { at: number; rate: number }>()

  constructor(private readonly fetchImpl: FetchLike = (u, i) => fetch(u, i), private readonly now: () => number = () => Date.now()) {}

  private async json<T>(url: string): Promise<T> {
    let res: Response
    try {
      res = await this.fetchImpl(url, { headers: HEADERS, signal: AbortSignal.timeout(15_000) })
    } catch {
      throw new QuoteError('Kursquelle nicht erreichbar')
    }
    if (res.status === 404) throw new QuoteError('Wert nicht gefunden')
    if (!res.ok) throw new QuoteError(`Kursquelle antwortet mit ${res.status}`)
    return (await res.json()) as T
  }

  async search(q: string): Promise<SearchHit[]> {
    const r = await this.json<{ quotes?: { symbol?: string; shortname?: string; longname?: string; exchDisp?: string; quoteType?: string }[] }>(
      `${BASE}/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=8&newsCount=0&lang=de-DE&region=DE`
    )
    return (r.quotes ?? [])
      .filter((x) => x.symbol && ['EQUITY', 'ETF', 'INDEX', 'CRYPTOCURRENCY', 'MUTUALFUND', 'CURRENCY', 'FUTURE'].includes(x.quoteType ?? ''))
      .map((x) => ({ symbol: x.symbol!, name: x.longname || x.shortname || x.symbol!, boerse: x.exchDisp ?? '', art: x.quoteType ?? '' }))
  }

  /** Kurs zu einem Symbol (z. B. AAPL, SAP.DE, BTC-EUR, ^GDAXI). */
  async quote(symbol: string): Promise<Quote> {
    const key = symbol.toUpperCase()
    const c = this.cache.get(key)
    if (c && this.now() - c.at < TTL) return c.q
    const r = await this.json<{ chart?: { result?: ChartResult[] | null; error?: { description?: string } | null } }>(
      `${BASE}/v8/finance/chart/${encodeURIComponent(key)}?range=1mo&interval=1d`
    )
    const res = r.chart?.result?.[0]
    if (!res || typeof res.meta.regularMarketPrice !== 'number') throw new QuoteError(r.chart?.error?.description || `Kein Kurs für ${key}`)
    const m = res.meta
    let currency = m.currency ?? 'EUR'
    let factor = 1
    if (currency === 'GBp' || currency === 'GBX') {
      currency = 'GBP'
      factor = 0.01
    }
    const closes = (res.indicators.quote[0]?.close ?? []).filter((x): x is number => typeof x === 'number').map((x) => x * factor)
    const price = m.regularMarketPrice! * factor
    const last = closes[closes.length - 1]
    // Liegt der letzte Schlusskurs auf dem aktuellen Kurs, ist er „heute“: dann zählt der davor.
    const prev = closes.length >= 2 && last !== undefined && Math.abs(last - price) / price < 1e-6 ? closes[closes.length - 2] : (last ?? price)
    const first = closes[0] ?? (m.chartPreviousClose ? m.chartPreviousClose * factor : price)
    const rate = await this.toEur(currency)
    const q: Quote = {
      symbol: m.symbol ?? key,
      name: m.longName || m.shortName || key,
      currency,
      price: round(price),
      priceEur: round(price * rate),
      changePct: pct(price, prev),
      monthPct: pct(price, first),
      spark: closes.slice(-22).map((x) => round(x * rate)),
      time: new Date((m.regularMarketTime ?? this.now() / 1000) * 1000).toISOString()
    }
    this.cache.set(key, { at: this.now(), q })
    return q
  }

  /** Symbol oder Name: erst direkt versuchen, sonst suchen. */
  async resolve(text: string): Promise<Quote> {
    const t = text.trim()
    if (/^[\^A-Za-z0-9.=-]{1,15}$/.test(t) && t === t.toUpperCase()) {
      try {
        return await this.quote(t)
      } catch (e) {
        if (!(e instanceof QuoteError) || /erreichbar|antwortet/.test(e.message)) throw e
      }
    }
    const hits = await this.search(t)
    if (!hits.length) throw new QuoteError(`Nichts gefunden zu „${t}“`)
    // Deutsche Börsenplätze bevorzugen, wenn es sie gibt
    const de = hits.find((h) => /\.(DE|F)$/.test(h.symbol) && h.name.toLowerCase().includes(t.toLowerCase().split(' ')[0]))
    return this.quote((de ?? hits[0]).symbol)
  }

  private async toEur(currency: string): Promise<number> {
    if (currency === 'EUR') return 1
    const c = this.fx.get(currency)
    if (c && this.now() - c.at < 10 * TTL) return c.rate
    const r = await this.json<{ chart?: { result?: ChartResult[] } }>(`${BASE}/v8/finance/chart/${currency}EUR=X?range=1d&interval=1d`)
    const rate = r.chart?.result?.[0]?.meta.regularMarketPrice
    if (typeof rate !== 'number' || rate <= 0) throw new QuoteError(`Kein Wechselkurs ${currency}→EUR`)
    this.fx.set(currency, { at: this.now(), rate })
    return rate
  }
}

const round = (x: number) => Math.round(x * 10_000) / 10_000
const pct = (a: number, b: number) => (b ? Math.round(((a - b) / b) * 10_000) / 100 : 0)

export function eur(x: number): string {
  const digits = Math.abs(x) >= 1000 ? 0 : 2
  return `${x.toLocaleString('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits })} €`
}

export function signedPct(x: number): string {
  return `${x > 0 ? '+' : x < 0 ? '−' : '±'}${Math.abs(x).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`
}

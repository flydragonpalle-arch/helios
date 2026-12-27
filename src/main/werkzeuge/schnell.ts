// Stufe 6b: schnelle Recherche. Statt der eingebauten Claude-Websuche (etwa 6 s pro Suche)
// fragt Helios offizielle, freie Schnittstellen direkt ab, alle zugleich (meist unter 1 s):
//   Nachrichten: Google-News-RSS · Wissen: Wikipedia-API · Wetter: Open-Meteo.
// Die Ergebnisse sind kurz, damit das Modell sie schnell liest.

import type { ToolDef } from './types'
import { str } from './types'

type Fetch = typeof fetch
const TIMEOUT = 5000
const UA = { 'User-Agent': 'Mozilla/5.0 (Macintosh) Helios' }

async function getText(f: Fetch, url: string, signal: AbortSignal): Promise<string> {
  const r = await f(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT)]), headers: UA })
  if (!r.ok) throw new Error(`Fehler ${r.status}`)
  return r.text()
}

const decode = (s: string) =>
  s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/<[^>]+>/g, '').trim()

export interface NewsItem { title: string; source: string; date: string; link: string }

/** Liest die Treffer aus dem RSS von Google News. */
export function parseNewsRss(xml: string, max = 6): NewsItem[] {
  const out: NewsItem[] = []
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const it = m[1]
    const tag = (t: string) => decode(it.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`))?.[1] ?? '')
    const source = tag('source')
    let title = tag('title')
    if (source && title.endsWith(` - ${source}`)) title = title.slice(0, -source.length - 3)
    const d = new Date(tag('pubDate'))
    out.push({ title, source, date: isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10), link: tag('link') })
    if (out.length >= max) break
  }
  return out
}

export interface WikiItem { title: string; extract: string; url: string }

export function parseWiki(json: unknown, max = 3): WikiItem[] {
  const pages = Object.values((json as { query?: { pages?: Record<string, { title?: string; extract?: string; fullurl?: string; index?: number }> } })?.query?.pages ?? {})
  return pages
    .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
    .slice(0, max)
    .map((p) => ({ title: p.title ?? '', extract: (p.extract ?? '').replace(/\s+/g, ' ').trim().slice(0, 600), url: p.fullurl ?? '' }))
}

export function quickSearchTool(f: Fetch = fetch): ToolDef {
  return {
    name: 'schnellsuche',
    short: 'suche',
    description:
      'Schnelle Recherche (unter 1 Sekunde): aktuelle Nachrichten mit Datum und Quelle (Google News) und Wissen aus Wikipedia, gleichzeitig. Zuerst benutzen für Aktuelles, Personen, Firmen, Begriffe. Für Wetter: wetter. Für Kurse: kurse_abfragen.',
    parameters: {
      type: 'object',
      properties: {
        anfrage: { type: 'string', description: 'Stichworte, z. B. "Nvidia Aktie" oder "EZB Zinsentscheid"' },
        art: { type: 'string', enum: ['beides', 'nachrichten', 'wissen'], description: 'beides (Standard), nur nachrichten oder nur wissen' }
      },
      required: ['anfrage']
    },
    label: (a) => String(a.anfrage ?? ''),
    async run(args, ctx) {
      const q = str(args, 'anfrage')
      const art = String(args.art ?? 'beides')
      const enc = encodeURIComponent(q)
      const [news, wiki] = await Promise.allSettled([
        art === 'wissen' ? Promise.resolve([] as NewsItem[]) : getText(f, `https://news.google.com/rss/search?q=${enc}&hl=de&gl=DE&ceid=DE:de`, ctx.signal).then((x) => parseNewsRss(x)),
        art === 'nachrichten'
          ? Promise.resolve([] as WikiItem[])
          : getText(f, `https://de.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${enc}&gsrlimit=3&prop=extracts|info&exintro=1&explaintext=1&exsentences=3&inprop=url&format=json&utf8=1`, ctx.signal).then((x) => parseWiki(JSON.parse(x)))
      ])
      const lines: string[] = []
      if (news.status === 'fulfilled' && news.value.length) {
        lines.push('Nachrichten (neueste zuerst nicht garantiert, Datum beachten):')
        for (const n of news.value) lines.push(`- ${n.date} · ${n.source}: ${n.title}`)
      }
      if (wiki.status === 'fulfilled' && wiki.value.length) {
        lines.push('', 'Wikipedia:')
        for (const w of wiki.value) lines.push(`- ${w.title}: ${w.extract}${w.url ? ` (${w.url})` : ''}`)
      }
      if (!lines.length) {
        const why = [news, wiki].filter((x) => x.status === 'rejected').length ? 'Quelle nicht erreichbar' : 'keine Treffer'
        return `Schnellsuche: ${why} für „${q}“. Nimm andere Stichworte oder einmal die gründliche Websuche.`
      }
      return lines.join('\n').trim()
    }
  }
}

const WMO: Record<number, string> = {
  0: 'klar', 1: 'überwiegend klar', 2: 'teils bewölkt', 3: 'bedeckt', 45: 'Nebel', 48: 'Reifnebel',
  51: 'leichter Niesel', 53: 'Niesel', 55: 'starker Niesel', 56: 'gefrierender Niesel', 57: 'gefrierender Niesel',
  61: 'leichter Regen', 63: 'Regen', 65: 'starker Regen', 66: 'gefrierender Regen', 67: 'gefrierender Regen',
  71: 'leichter Schnee', 73: 'Schnee', 75: 'starker Schnee', 77: 'Schneegriesel', 80: 'Regenschauer', 81: 'Regenschauer', 82: 'heftige Schauer',
  85: 'Schneeschauer', 86: 'Schneeschauer', 95: 'Gewitter', 96: 'Gewitter mit Hagel', 99: 'Gewitter mit Hagel'
}
export const wetterText = (code: number) => WMO[code] ?? `Code ${code}`

export function weatherTool(f: Fetch = fetch, timeZone = 'Europe/Berlin'): ToolDef {
  return {
    name: 'wetter',
    short: 'wetter',
    description: 'Wettervorhersage für einen Ort, sofort (Open-Meteo): jetzt und die nächsten Tage mit Höchst-/Tiefstwert, Regenwahrscheinlichkeit, Wind.',
    parameters: {
      type: 'object',
      properties: {
        ort: { type: 'string', description: 'Ort, z. B. "Hamburg" oder "München"' },
        tage: { type: 'integer', description: 'Anzahl Tage ab heute, 1 bis 7 (Standard 3)' }
      },
      required: ['ort']
    },
    label: (a) => String(a.ort ?? ''),
    async run(args, ctx) {
      const ort = str(args, 'ort')
      const tage = Math.max(1, Math.min(7, Number(args.tage) || 3))
      const geo = JSON.parse(await getText(f, `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(ort)}&count=1&language=de`, ctx.signal)) as { results?: { name: string; latitude: number; longitude: number; country?: string; admin1?: string }[] }
      const g = geo.results?.[0]
      if (!g) return `Ort „${ort}“ nicht gefunden.`
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${g.latitude}&longitude=${g.longitude}&current=temperature_2m,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max&timezone=${encodeURIComponent(timeZone)}&forecast_days=${tage}`
      const w = JSON.parse(await getText(f, url, ctx.signal)) as {
        current?: { temperature_2m: number; weather_code: number; wind_speed_10m: number }
        daily?: { time: string[]; weather_code: number[]; temperature_2m_max: number[]; temperature_2m_min: number[]; precipitation_probability_max: number[]; wind_speed_10m_max: number[] }
      }
      const r = (x: number) => Math.round(x)
      const lines = [`Wetter ${g.name}${g.admin1 ? `, ${g.admin1}` : ''}${g.country ? ` (${g.country})` : ''} · Quelle: open-meteo.com`]
      if (w.current) lines.push(`Jetzt: ${r(w.current.temperature_2m)} °C, ${wetterText(w.current.weather_code)}, Wind ${r(w.current.wind_speed_10m)} km/h`)
      const d = w.daily
      if (d) {
        for (let i = 0; i < d.time.length; i++) {
          lines.push(`${d.time[i]}: ${r(d.temperature_2m_min[i])} bis ${r(d.temperature_2m_max[i])} °C, ${wetterText(d.weather_code[i])}, Regen ${d.precipitation_probability_max[i] ?? 0} %, Wind bis ${r(d.wind_speed_10m_max[i])} km/h`)
        }
      }
      return lines.join('\n')
    }
  }
}

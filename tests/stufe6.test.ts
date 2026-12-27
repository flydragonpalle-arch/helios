// Stufe 6: Befehle im Eingabefeld.

import { describe, expect, it } from 'vitest'
import { COMMANDS, isCommand, parseCommand, suggest } from '../src/renderer/src/befehle/befehle'

describe('Befehle', () => {
  it('erkennt Befehle nur mit / am Anfang und einzeilig', () => {
    expect(isCommand('/settings')).toBe(true)
    expect(isCommand('  //history')).toBe(true)
    expect(isCommand('Wie spät ist es? /help')).toBe(false)
    expect(isCommand('/help\nmehr')).toBe(false)
  })

  it('versteht Namen, deutsche Aliase, Füllwörter und doppelte Slashes', () => {
    expect(parseCommand('/settings')?.cmd.id).toBe('settings')
    expect(parseCommand('/open settings')?.cmd.id).toBe('settings')
    expect(parseCommand('//search history')?.cmd.id).toBe('history')
    expect(parseCommand('/verlauf')?.cmd.id).toBe('history')
    expect(parseCommand('/Abo')?.cmd.id).toBe('usage')
    expect(parseCommand('/running')?.cmd.id).toBe('panel')
    expect(parseCommand('/ai gemini')).toMatchObject({ cmd: { id: 'ai' }, arg: 'gemini' })
    expect(parseCommand('/gibtsnicht')).toBeNull()
    expect(parseCommand('kein befehl')).toBeNull()
  })

  it('schlägt passende Befehle vor, genaue Treffer zuerst', () => {
    expect(suggest('/')).toHaveLength(COMMANDS.length)
    expect(suggest('/se')[0].id).toBe('settings')
    expect(suggest('/hi').map((c) => c.id)).toContain('history')
    expect(suggest('/börse')[0].id).toBe('stocks')
    expect(suggest('/zzz')).toEqual([])
    expect(suggest('hallo')).toEqual([])
  })

  it('hat eindeutige Namen und Aliase', () => {
    const all = COMMANDS.flatMap((c) => [c.id, ...c.aliases])
    expect(new Set(all).size).toBe(all.length)
  })
})

// Stufe 6b: Tempo schnell
import { parseNewsRss, parseWiki, quickSearchTool, weatherTool, wetterText } from '../src/main/werkzeuge/schnell'
import { claudeArgs } from '../src/main/gehirn/claudeCode'
import { buildSystemPrompt } from '../src/main/persoenlichkeit/prompt'

const ctx = { signal: new AbortController().signal } as never
const RSS = `<rss><channel><item><title>Nvidia fällt nach Rekord - Handelsblatt</title><link>https://news.google.com/a</link><pubDate>Mon, 21 Dec 2026 09:00:00 GMT</pubDate><source url="https://handelsblatt.com">Handelsblatt</source></item>
<item><title><![CDATA[Chips & Export: neue Regeln - tagesschau.de]]></title><link>https://news.google.com/b</link><pubDate>Sun, 20 Dec 2026 18:00:00 GMT</pubDate><source url="https://tagesschau.de">tagesschau.de</source></item></channel></rss>`
const WIKI = { query: { pages: { '2': { title: 'Nvidia', index: 1, extract: 'Nvidia ist ein   US-Hersteller von Grafikprozessoren.', fullurl: 'https://de.wikipedia.org/wiki/Nvidia' }, '9': { title: 'GeForce', index: 2, extract: 'Marke.', fullurl: 'https://de.wikipedia.org/wiki/GeForce' } } } }
const fakeFetch = (routes: Record<string, string>) => (async (url: string) => {
  const hit = Object.keys(routes).find((k) => String(url).includes(k))
  return hit ? new Response(routes[hit], { status: 200 }) : new Response('nope', { status: 500 })
}) as unknown as typeof fetch

describe('Tempo schnell', () => {
  it('liest Google-News-RSS und Wikipedia kompakt', () => {
    const n = parseNewsRss(RSS)
    expect(n).toHaveLength(2)
    expect(n[0]).toMatchObject({ title: 'Nvidia fällt nach Rekord', source: 'Handelsblatt', date: '2026-12-21' })
    expect(n[1].title).toBe('Chips & Export: neue Regeln')
    const w = parseWiki(WIKI)
    expect(w.map((x) => x.title)).toEqual(['Nvidia', 'GeForce'])
    expect(w[0].extract).toBe('Nvidia ist ein US-Hersteller von Grafikprozessoren.')
  })

  it('schnellsuche fragt beide Quellen zugleich und übersteht einen Ausfall', async () => {
    const both = await quickSearchTool(fakeFetch({ 'news.google.com': RSS, 'wikipedia.org': JSON.stringify(WIKI) })).run({ anfrage: 'Nvidia' }, ctx)
    expect(both).toContain('2026-12-21 · Handelsblatt: Nvidia fällt nach Rekord')
    expect(both).toContain('Wikipedia:')
    const onlyWiki = await quickSearchTool(fakeFetch({ 'wikipedia.org': JSON.stringify(WIKI) })).run({ anfrage: 'Nvidia' }, ctx)
    expect(onlyWiki).not.toContain('Nachrichten')
    expect(onlyWiki).toContain('Nvidia ist ein')
    const none = await quickSearchTool(fakeFetch({})).run({ anfrage: 'xyz' }, ctx)
    expect(none).toMatch(/nicht erreichbar/)
  })

  it('wetter: Ort finden, Vorhersage kurz auf Deutsch', async () => {
    const geo = JSON.stringify({ results: [{ name: 'Hamburg', latitude: 53.55, longitude: 9.99, country: 'Deutschland', admin1: 'Hamburg' }] })
    const fc = JSON.stringify({ current: { temperature_2m: 3.4, weather_code: 61, wind_speed_10m: 18 }, daily: { time: ['2026-12-28'], weather_code: [3], temperature_2m_max: [5.2], temperature_2m_min: [1.1], precipitation_probability_max: [40], wind_speed_10m_max: [30] } })
    const out = await weatherTool(fakeFetch({ 'geocoding-api': geo, 'api.open-meteo.com': fc })).run({ ort: 'Hamburg', tage: 1 }, ctx)
    expect(out).toContain('Jetzt: 3 °C, leichter Regen, Wind 18 km/h')
    expect(out).toContain('2026-12-28: 1 bis 5 °C, bedeckt, Regen 40 %')
    expect(await weatherTool(fakeFetch({ 'geocoding-api': '{}' })).run({ ort: 'Nirgendwo' }, ctx)).toMatch(/nicht gefunden/)
    expect(wetterText(95)).toBe('Gewitter')
  })

  it('Claude bekommt im Tempo schnell nur WebSearch als Reserve', () => {
    const fast = claudeArgs('s', 'sonnet', 'http://x', ['WebSearch'])
    expect(fast[fast.indexOf('--tools') + 1]).toBe('WebSearch')
    expect(fast[fast.indexOf('--model') + 1]).toBe('sonnet')
    const full = claudeArgs('s', '', 'http://x')
    expect(full[full.indexOf('--tools') + 1]).toBe('WebSearch,WebFetch')
    expect(full).not.toContain('--model')
  })

  it('Regeln für Tempo schnell nur, wenn eingeschaltet', () => {
    const base = { rules: '', memory: [], includeMemory: false, projectName: 'Allgemein', now: new Date('2026-12-27T10:00:00Z'), depth: 'normal' as const, tools: true }
    expect(buildSystemPrompt({ ...base, fast: true })).toContain('## Tempo: schnell')
    expect(buildSystemPrompt(base)).not.toContain('## Tempo: schnell')
    expect(parseCommand('/speed gründlich')).toMatchObject({ cmd: { id: 'speed' }, arg: 'gründlich' })
    expect(parseCommand('/tempo')?.cmd.id).toBe('speed')
  })
})

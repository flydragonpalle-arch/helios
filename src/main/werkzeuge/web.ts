// Webseite lesen (für Gemini; Claude Code nutzt sein eingebautes WebFetch).
// Nur öffentliche http(s)-Adressen, keine Adressen im eigenen Netz.

import { lookup } from 'node:dns/promises'
import net from 'node:net'
import type { ToolDef } from './types'
import { str } from './types'

const MAX_BYTES = 2_000_000
const MAX_TEXT = 20_000

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number)
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127)
  }
  const l = ip.toLowerCase()
  return l === '::1' || l === '::' || l.startsWith('fc') || l.startsWith('fd') || l.startsWith('fe80') || l.startsWith('::ffff:127.') || l.startsWith('::ffff:10.') || l.startsWith('::ffff:192.168.')
}

export async function assertPublicUrl(raw: string): Promise<URL> {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new Error(`Keine gültige Adresse: ${raw}`)
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('Nur http- und https-Adressen sind erlaubt.')
  const host = url.hostname.replace(/^\[|\]$/g, '')
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) throw new Error('Adressen im eigenen Netz sind gesperrt.')
  const addrs = net.isIP(host) ? [{ address: host }] : await lookup(host, { all: true })
  if (addrs.some((a) => isPrivateIp(a.address))) throw new Error('Adressen im eigenen Netz sind gesperrt.')
  return url
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß', euro: '€' }

function decodeEntities(s: string): string {
  return s.replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] !== '#') return ENTITIES[e] ?? m
    const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
    return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m
  })
}

export function htmlToText(html: string): { title: string; text: string } {
  const title = decodeEntities(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1]?.replace(/\s+/g, ' ').trim() ?? '')
  const text = decodeEntities(
    html
      .replace(/<(script|style|noscript|svg|nav|footer|header|form)[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr)[^>]*>/gi, '\n')
      .replace(/<li[^>]*>/gi, '- ')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n\s*/g, '\n\n')
    .trim()
  return { title, text }
}

export const WEBPAGE_TOOL: ToolDef = {
  name: 'webseite_lesen',
  short: 'webseite',
  description: 'Lädt eine öffentliche Webseite und gibt ihren Text zurück (höchstens 20.000 Zeichen). Für Details aus einem Suchergebnis.',
  parameters: { type: 'object', properties: { url: { type: 'string', description: 'Vollständige Adresse mit https://' } }, required: ['url'] },
  label: (a) => String(a.url ?? ''),
  async run(args, ctx) {
    const url = await assertPublicUrl(str(args, 'url'))
    const res = await fetch(url, { signal: AbortSignal.any([ctx.signal, AbortSignal.timeout(15_000)]), redirect: 'manual', headers: { 'User-Agent': 'Mozilla/5.0 (Helios)' } })
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location')
      return loc ? `Weiterleitung zu ${new URL(loc, url).href}. Rufe diese Adresse auf, falls nötig.` : `Weiterleitung ohne Ziel (${res.status}).`
    }
    if (!res.ok) return `Die Seite antwortet mit Fehler ${res.status}.`
    const type = res.headers.get('content-type') ?? ''
    if (!/text|html|json|xml/i.test(type)) return `Kein Text (${type || 'unbekannter Typ'}).`
    const reader = res.body?.getReader()
    let size = 0
    const chunks: Uint8Array[] = []
    while (reader) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.length
      chunks.push(value)
      if (size > MAX_BYTES) { await reader.cancel(); break }
    }
    const raw = Buffer.concat(chunks).toString('utf8')
    const { title, text } = /html/i.test(type) ? htmlToText(raw) : { title: '', text: raw }
    const cut = text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}\n[gekürzt]` : text
    return `Adresse: ${url.href}\n${title ? `Titel: ${title}\n` : ''}\n${cut}`
  }
}

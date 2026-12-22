// YouTube: Videos suchen (Grün). Kostet Kontingent: etwa 100 Suchen pro Tag sind frei.

import type { ToolDef } from '../werkzeuge'
import { num, str } from '../werkzeuge/types'
import type { GoogleAccounts } from './konten'

const BASE = 'https://www.googleapis.com/youtube/v3'

interface SearchItem { id: { videoId?: string }; snippet: { title: string; channelTitle: string; publishedAt: string; description?: string } }
interface VideoItem { id: string; contentDetails?: { duration?: string }; statistics?: { viewCount?: string } }

/** "PT1H2M3S" → "1:02:03" */
export function isoDuration(d?: string): string {
  const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(d ?? '')
  if (!m) return ''
  const [h, mi, s] = [Number(m[1] ?? 0), Number(m[2] ?? 0), Number(m[3] ?? 0)]
  const p = (n: number) => String(n).padStart(2, '0')
  return h ? `${h}:${p(mi)}:${p(s)}` : `${mi}:${p(s)}`
}

function decode(s: string): string {
  return s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
}

export function youtubeTools(g: GoogleAccounts): ToolDef[] {
  return [
    {
      name: 'youtube_suchen',
      short: 'youtube',
      description: 'Sucht Videos auf YouTube. Liefert Titel, Kanal, Datum, Länge, Aufrufe und Link.',
      parameters: {
        type: 'object',
        properties: {
          suche: { type: 'string', description: 'Suchbegriffe' },
          anzahl: { type: 'integer', description: 'Höchstens so viele (Standard 5, max. 10)' },
          sprache: { type: 'string', description: 'Bevorzugte Sprache, z. B. de oder en (Standard de)' }
        },
        required: ['suche']
      },
      label: (a) => String(a.suche ?? ''),
      async run(args, ctx) {
        const api = g.api(g.pick())
        const r = await api.request<{ items?: SearchItem[] }>(`${BASE}/search`, {
          query: {
            part: 'snippet',
            type: 'video',
            q: str(args, 'suche'),
            maxResults: Math.max(1, Math.min(10, num(args, 'anzahl', false) ?? 5)),
            relevanceLanguage: str(args, 'sprache', false).trim().slice(0, 5) || 'de',
            safeSearch: 'moderate'
          },
          signal: ctx.signal
        })
        const items = (r.items ?? []).filter((i) => i.id.videoId)
        if (!items.length) return `Keine Videos gefunden für „${str(args, 'suche')}“.`
        const ids = items.map((i) => i.id.videoId).join(',')
        const details = await api
          .request<{ items?: VideoItem[] }>(`${BASE}/videos`, { query: { part: 'contentDetails,statistics', id: ids }, signal: ctx.signal })
          .catch(() => ({ items: [] as VideoItem[] }))
        const by = new Map((details.items ?? []).map((v) => [v.id, v]))
        return items
          .map((i, n) => {
            const v = by.get(i.id.videoId as string)
            const views = v?.statistics?.viewCount ? `${Number(v.statistics.viewCount).toLocaleString('de-DE')} Aufrufe` : ''
            const meta = [i.snippet.channelTitle, i.snippet.publishedAt.slice(0, 10), isoDuration(v?.contentDetails?.duration), views].filter(Boolean).join(' · ')
            return `${n + 1}. ${decode(i.snippet.title)}\n   ${meta}\n   https://www.youtube.com/watch?v=${i.id.videoId}`
          })
          .join('\n')
      }
    }
  ]
}

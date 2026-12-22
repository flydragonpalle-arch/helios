// Anfragen an die Google-Schnittstellen mit automatischer Anmeldung und verständlichen Fehlern.

import { GoogleError, type FetchLike } from './verbindung'

/** Woher eine Anfrage ihren Zugangsschlüssel bekommt (ein Google-Konto). */
export interface TokenSource {
  accessToken(): Promise<string>
  invalidate(): void
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'
  query?: Record<string, string | number | boolean | undefined>
  /** JSON-Körper */
  json?: unknown
  /** Roher Körper mit eigenem Content-Type (z. B. multipart) */
  body?: string
  contentType?: string
  /** Antwort als Text statt JSON (z. B. Datei-Export) */
  text?: boolean
  signal?: AbortSignal
}

/** Für die Fehlermeldung: welche Schnittstelle in der Cloud Console aktiviert sein muss. */
const API_NAMES: [RegExp, string][] = [
  [/gmail\.googleapis/, 'Gmail API'],
  [/calendar/, 'Google Calendar API'],
  [/drive/, 'Google Drive API'],
  [/youtube/, 'YouTube Data API v3']
]

export class GoogleApi {
  constructor(
    private readonly token: TokenSource,
    private readonly fetchImpl: FetchLike = (u, i) => fetch(u, i)
  ) {}

  async request<T = unknown>(url: string, o: RequestOptions = {}): Promise<T> {
    const u = new URL(url)
    for (const [k, v] of Object.entries(o.query ?? {})) if (v !== undefined && v !== '') u.searchParams.set(k, String(v))
    for (let attempt = 0; attempt < 2; attempt++) {
      const token = await this.token.accessToken()
      const headers: Record<string, string> = { authorization: `Bearer ${token}` }
      let body: string | undefined
      if (o.json !== undefined) {
        headers['content-type'] = 'application/json; charset=utf-8'
        body = JSON.stringify(o.json)
      } else if (o.body !== undefined) {
        headers['content-type'] = o.contentType ?? 'text/plain; charset=utf-8'
        body = o.body
      }
      let res: Response
      try {
        res = await this.fetchImpl(u.toString(), { method: o.method ?? 'GET', headers, body, signal: o.signal })
      } catch (e) {
        if (o.signal?.aborted) throw new GoogleError('Abgebrochen.')
        throw new GoogleError(`Google ist nicht erreichbar: ${e instanceof Error ? e.message : e}`)
      }
      if (res.status === 401 && attempt === 0) {
        this.token.invalidate()
        continue
      }
      if (!res.ok) throw await explain(res, u)
      if (res.status === 204) return undefined as T
      return (o.text ? await res.text() : await res.json()) as T
    }
    throw new GoogleError('Google hat die Anmeldung abgelehnt.', 'Verbinde neu unter Einstellungen › Google.')
  }
}

async function explain(res: Response, u: URL): Promise<GoogleError> {
  const data = (await res.json().catch(() => ({}))) as { error?: { message?: string; status?: string; errors?: { reason?: string }[] } }
  const msg = data.error?.message ?? res.statusText
  const reason = data.error?.errors?.[0]?.reason ?? data.error?.status ?? ''
  const api = API_NAMES.find(([re]) => re.test(u.hostname + u.pathname))?.[1] ?? 'Google-Schnittstelle'
  if (res.status === 403 && /accessNotConfigured|SERVICE_DISABLED|has not been used|is disabled/i.test(`${reason} ${msg}`)) {
    return new GoogleError(`Die ${api} ist in deinem Google-Projekt noch nicht aktiviert.`, `Google Cloud Console › APIs & Dienste › Bibliothek › „${api}“ › Aktivieren.`, 403)
  }
  if (res.status === 403 && /insufficient|scope|PERMISSION_DENIED/i.test(`${reason} ${msg}`)) {
    return new GoogleError(`Helios hat für die ${api} keine Berechtigung.`, 'Verbinde Google neu und setze bei der Anmeldung alle Haken.', 403)
  }
  if (res.status === 403 && /quota|rateLimit/i.test(`${reason} ${msg}`)) {
    return new GoogleError(`Tageskontingent der ${api} erreicht.`, 'Morgen geht es wieder. YouTube erlaubt etwa 100 Suchen pro Tag.', 403)
  }
  if (res.status === 404) return new GoogleError('Nicht gefunden (falsche ID oder gelöscht).', undefined, 404)
  if (res.status === 429) return new GoogleError('Google bremst gerade (zu viele Anfragen).', 'Kurz warten und noch einmal versuchen.', 429)
  return new GoogleError(`${api}: ${msg} (${res.status})`, undefined, res.status)
}

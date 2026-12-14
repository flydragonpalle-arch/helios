// Verbindung zu Google: Anmeldung im Browser (OAuth mit PKCE), Zugangsschlüssel im Schlüsselbund.
// Helios nutzt dein eigenes Google-Cloud-Projekt. Kein fremder Server ist dazwischen.

import { createHash, randomBytes } from 'node:crypto'
import http from 'node:http'
import type { AddressInfo } from 'node:net'

/** Welche Rechte Helios bei Google anfragt. Weniger Rechte = hier eine Zeile löschen. */
export const GOOGLE_SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly', // Mails lesen
  'https://www.googleapis.com/auth/gmail.compose', // Mails senden und Entwürfe anlegen
  'https://www.googleapis.com/auth/calendar.readonly', // Kalender und Termine lesen
  'https://www.googleapis.com/auth/calendar.events', // Termine anlegen, ändern, löschen
  'https://www.googleapis.com/auth/drive.readonly', // Drive lesen
  'https://www.googleapis.com/auth/drive.file', // nur eigene, von Helios angelegte Dateien schreiben
  'https://www.googleapis.com/auth/youtube.readonly' // YouTube suchen
]

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke'
const LOGIN_TIMEOUT_MS = 5 * 60_000

export type GoogleSecretName = 'googleClientId' | 'googleClientSecret' | 'googleRefreshToken'

export interface GoogleSecrets {
  get(name: GoogleSecretName): string | null
  set(name: GoogleSecretName, value: string | null): Promise<void>
}

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>

export class GoogleError extends Error {
  constructor(message: string, readonly hint?: string, readonly status?: number) {
    super(message)
  }
}

export class GoogleAuth {
  private access: { token: string; expires: number } | null = null
  private refreshing: Promise<string> | null = null
  private pendingLogin: { cancel(): void } | null = null

  constructor(
    private readonly secrets: GoogleSecrets,
    private readonly openBrowser: (url: string) => Promise<void>,
    private readonly fetchImpl: FetchLike = (u, i) => fetch(u, i)
  ) {}

  configured(): boolean {
    return !!(this.secrets.get('googleClientId') && this.secrets.get('googleClientSecret'))
  }

  connected(): boolean {
    return this.configured() && !!this.secrets.get('googleRefreshToken')
  }

  async setClient(id: string, secret: string): Promise<void> {
    const cid = id.trim()
    const sec = secret.trim()
    if (!/^[\w.-]+\.apps\.googleusercontent\.com$/.test(cid)) {
      throw new GoogleError('Das sieht nicht wie eine Client-ID aus.', 'Sie endet auf .apps.googleusercontent.com.')
    }
    if (sec.length < 10 || /\s/.test(sec)) throw new GoogleError('Der Clientschlüssel fehlt oder ist unvollständig.')
    const changed = cid !== this.secrets.get('googleClientId')
    await this.secrets.set('googleClientId', cid)
    await this.secrets.set('googleClientSecret', sec)
    if (changed) await this.forget()
  }

  /** Öffnet die Google-Anmeldung im Browser und wartet auf die Rückmeldung (höchstens 5 Minuten). */
  async connect(): Promise<void> {
    const clientId = this.secrets.get('googleClientId')
    const clientSecret = this.secrets.get('googleClientSecret')
    if (!clientId || !clientSecret) throw new GoogleError('Erst Client-ID und Clientschlüssel eintragen.')
    this.pendingLogin?.cancel()
    const verifier = b64url(randomBytes(32))
    const challenge = b64url(createHash('sha256').update(verifier).digest())
    const state = b64url(randomBytes(16))

    const { code, redirectUri } = await new Promise<{ code: string; redirectUri: string }>((resolve, reject) => {
      let redirect = ''
      const server = http.createServer((req, res) => {
        const url = new URL(req.url ?? '/', 'http://127.0.0.1')
        if (url.pathname !== '/callback') {
          res.writeHead(404).end()
          return
        }
        const err = url.searchParams.get('error')
        const ok = !err && url.searchParams.get('state') === state && !!url.searchParams.get('code')
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
        res.end(callbackPage(ok, err))
        finish(ok ? null : new GoogleError(err === 'access_denied' ? 'Anmeldung bei Google abgebrochen.' : `Google-Anmeldung fehlgeschlagen${err ? `: ${err}` : ''}.`), url.searchParams.get('code'))
      })
      const timer = setTimeout(() => finish(new GoogleError('Keine Rückmeldung von Google innerhalb von 5 Minuten.', 'Versuche es noch einmal.')), LOGIN_TIMEOUT_MS)
      const finish = (e: Error | null, code?: string | null) => {
        clearTimeout(timer)
        server.close()
        this.pendingLogin = null
        if (e || !code) reject(e ?? new GoogleError('Google-Anmeldung fehlgeschlagen.'))
        else resolve({ code, redirectUri: redirect })
      }
      this.pendingLogin = { cancel: () => finish(new GoogleError('Anmeldung abgebrochen.')) }
      server.on('error', (e) => finish(e))
      server.listen(0, '127.0.0.1', () => {
        redirect = `http://127.0.0.1:${(server.address() as AddressInfo).port}/callback`
        const params = new URLSearchParams({
          client_id: clientId,
          redirect_uri: redirect,
          response_type: 'code',
          scope: GOOGLE_SCOPES.join(' '),
          code_challenge: challenge,
          code_challenge_method: 'S256',
          state,
          access_type: 'offline',
          prompt: 'consent select_account'
        })
        this.openBrowser(`${AUTH_URL}?${params}`).catch((e) => finish(e))
      })
    })

    const tok = await this.tokenRequest({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      client_id: clientId,
      client_secret: clientSecret,
      code_verifier: verifier
    })
    if (!tok.refresh_token) throw new GoogleError('Google hat keinen dauerhaften Zugang geliefert.', 'Trenne Helios unter myaccount.google.com › Sicherheit › Drittanbieter-Apps und verbinde neu.')
    const granted = String(tok.scope ?? '').split(' ')
    const missing = GOOGLE_SCOPES.filter((s) => !granted.includes(s))
    await this.secrets.set('googleRefreshToken', tok.refresh_token)
    this.access = { token: tok.access_token, expires: Date.now() + (tok.expires_in ?? 3600) * 1000 }
    if (missing.length) this.missingScopes = missing
    else this.missingScopes = []
  }

  /** Rechte, die beim Anmelden nicht angehakt wurden. */
  missingScopes: string[] = []

  cancelLogin(): void {
    this.pendingLogin?.cancel()
  }

  /** Gültiger Zugangsschlüssel für eine Anfrage, bei Bedarf erneuert. */
  async accessToken(): Promise<string> {
    if (this.access && this.access.expires - 60_000 > Date.now()) return this.access.token
    if (!this.refreshing) {
      this.refreshing = this.refresh().finally(() => (this.refreshing = null))
    }
    return this.refreshing
  }

  /** Nach 401: Schlüssel verwerfen, beim nächsten Mal neu holen. */
  invalidate(): void {
    this.access = null
  }

  private async refresh(): Promise<string> {
    const refresh = this.secrets.get('googleRefreshToken')
    const clientId = this.secrets.get('googleClientId')
    const clientSecret = this.secrets.get('googleClientSecret')
    if (!refresh || !clientId || !clientSecret) throw new GoogleError('Google ist nicht verbunden.', 'Einstellungen › Google › Mit Google verbinden.')
    try {
      const tok = await this.tokenRequest({ grant_type: 'refresh_token', refresh_token: refresh, client_id: clientId, client_secret: clientSecret })
      this.access = { token: tok.access_token, expires: Date.now() + (tok.expires_in ?? 3600) * 1000 }
      return tok.access_token
    } catch (e) {
      if (e instanceof GoogleError && e.message.includes('invalid_grant')) {
        await this.forget()
        throw new GoogleError(
          'Die Google-Verbindung ist abgelaufen oder wurde widerrufen.',
          'Verbinde neu unter Einstellungen › Google. Läuft dein Google-Projekt noch im Modus „Testen“, passiert das alle 7 Tage; stell es auf „In Produktion“.'
        )
      }
      throw e
    }
  }

  /** Trennt die Verbindung: Zugang bei Google widerrufen und hier löschen. */
  async disconnect(): Promise<void> {
    const token = this.secrets.get('googleRefreshToken')
    if (token) {
      await this.fetchImpl(REVOKE_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token })
      }).catch(() => undefined)
    }
    await this.forget()
  }

  private async forget(): Promise<void> {
    this.access = null
    await this.secrets.set('googleRefreshToken', null)
  }

  private async tokenRequest(body: Record<string, string>): Promise<{ access_token: string; refresh_token?: string; expires_in?: number; scope?: string }> {
    let res: Response
    try {
      res = await this.fetchImpl(TOKEN_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(body)
      })
    } catch (e) {
      throw new GoogleError(`Google ist nicht erreichbar: ${e instanceof Error ? e.message : e}`)
    }
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>
    if (!res.ok || typeof data.access_token !== 'string') {
      const err = String(data.error ?? res.status)
      if (err === 'invalid_client') throw new GoogleError('Google kennt diese Client-ID oder diesen Clientschlüssel nicht.', 'Prüfe beides unter Einstellungen › Google.')
      throw new GoogleError(`Google-Anmeldung abgelehnt: ${err}${data.error_description ? ` (${String(data.error_description)})` : ''}`)
    }
    return data as { access_token: string; refresh_token?: string; expires_in?: number; scope?: string }
  }
}

function b64url(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function callbackPage(ok: boolean, err: string | null): string {
  const title = ok ? 'Helios ist mit Google verbunden' : 'Anmeldung nicht abgeschlossen'
  const text = ok ? 'Du kannst dieses Fenster schließen und zu Helios zurückkehren.' : `Google meldet: ${escapeHtml(err ?? 'unbekannter Fehler')}. Versuche es in Helios noch einmal.`
  return `<!doctype html><meta charset="utf-8"><title>${title}</title><body style="background:#0d0905;color:#fff3e0;font:16px -apple-system,sans-serif;display:grid;place-items:center;height:100vh;margin:0"><div style="text-align:center"><h1 style="color:${ok ? '#5eead4' : '#ff5a4d'};font-weight:600">${title}</h1><p style="color:#c9b69a">${text}</p></div>`
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string)
}

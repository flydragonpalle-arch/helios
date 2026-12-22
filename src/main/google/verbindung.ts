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

export type GoogleSecretName = 'googleClientId' | 'googleClientSecret' | 'googleRefreshToken' | `googleRefreshToken:${string}`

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

/** Ergebnis einer Anmeldung: dauerhafter Zugang für ein Konto. */
export interface LoginResult {
  refreshToken: string
  accessToken: string
  expiresIn: number
  /** Rechte, die beim Anmelden nicht angehakt wurden */
  missing: string[]
}

/** Gemeinsamer Teil aller Konten: dein Google-Projekt (Client) und die Anmeldung im Browser. */
export class GoogleAuth {
  private pendingLogin: { cancel(): void } | null = null

  constructor(
    private readonly secrets: GoogleSecrets,
    private readonly openBrowser: (url: string) => Promise<void>,
    private readonly fetchImpl: FetchLike = (u, i) => fetch(u, i)
  ) {}

  configured(): boolean {
    return !!(this.secrets.get('googleClientId') && this.secrets.get('googleClientSecret'))
  }

  /** Speichert Client-ID und Clientschlüssel. true = anderer Client als vorher (alte Zugänge gelten dann nicht mehr). */
  async setClient(id: string, secret: string): Promise<boolean> {
    const cid = id.trim()
    const sec = secret.trim()
    if (!/^[\w.-]+\.apps\.googleusercontent\.com$/.test(cid)) {
      throw new GoogleError('Das sieht nicht wie eine Client-ID aus.', 'Sie endet auf .apps.googleusercontent.com.')
    }
    if (sec.length < 10 || /\s/.test(sec)) throw new GoogleError('Der Clientschlüssel fehlt oder ist unvollständig.')
    const changed = !!this.secrets.get('googleClientId') && cid !== this.secrets.get('googleClientId')
    await this.secrets.set('googleClientId', cid)
    await this.secrets.set('googleClientSecret', sec)
    return changed
  }

  private client(): { clientId: string; clientSecret: string } {
    const clientId = this.secrets.get('googleClientId')
    const clientSecret = this.secrets.get('googleClientSecret')
    if (!clientId || !clientSecret) throw new GoogleError('Erst Client-ID und Clientschlüssel eintragen.', 'Einstellungen › Google.')
    return { clientId, clientSecret }
  }

  /** Öffnet die Google-Anmeldung im Browser (immer mit Kontoauswahl) und wartet auf die Rückmeldung (höchstens 5 Minuten). */
  async login(): Promise<LoginResult> {
    const { clientId, clientSecret } = this.client()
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
    return {
      refreshToken: tok.refresh_token,
      accessToken: tok.access_token,
      expiresIn: tok.expires_in ?? 3600,
      missing: GOOGLE_SCOPES.filter((x) => !granted.includes(x))
    }
  }

  cancelLogin(): void {
    this.pendingLogin?.cancel()
  }

  /** Neuer kurzlebiger Zugangsschlüssel aus dem dauerhaften Zugang. */
  async refresh(refreshToken: string): Promise<{ accessToken: string; expiresIn: number }> {
    const { clientId, clientSecret } = this.client()
    const tok = await this.tokenRequest({ grant_type: 'refresh_token', refresh_token: refreshToken, client_id: clientId, client_secret: clientSecret })
    return { accessToken: tok.access_token, expiresIn: tok.expires_in ?? 3600 }
  }

  /** Widerruft einen Zugang bei Google (Fehler werden ignoriert). */
  async revoke(token: string): Promise<void> {
    await this.fetchImpl(REVOKE_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token })
    }).catch(() => undefined)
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

/** Zugang eines einzelnen Kontos: dauerhafter Schlüssel im Schlüsselbund, kurzlebiger im Speicher. */
export class AccountToken {
  private access: { token: string; expires: number } | null = null
  private refreshing: Promise<string> | null = null

  constructor(
    private readonly auth: GoogleAuth,
    private readonly secrets: GoogleSecrets,
    readonly id: string,
    /** Für Fehlermeldungen, z. B. die Mailadresse */
    private readonly label: () => string,
    private readonly now: () => number = Date.now
  ) {}

  private get key(): GoogleSecretName {
    return `googleRefreshToken:${this.id}`
  }

  has(): boolean {
    return !!this.secrets.get(this.key)
  }

  async store(refreshToken: string, access?: { token: string; expiresIn: number }): Promise<void> {
    await this.secrets.set(this.key, refreshToken)
    this.access = access ? { token: access.token, expires: this.now() + access.expiresIn * 1000 } : null
  }

  /** Gültiger Zugangsschlüssel für eine Anfrage, bei Bedarf erneuert. */
  async accessToken(): Promise<string> {
    if (this.access && this.access.expires - 60_000 > this.now()) return this.access.token
    if (!this.refreshing) this.refreshing = this.renew().finally(() => (this.refreshing = null))
    return this.refreshing
  }

  /** Nach 401: Schlüssel verwerfen, beim nächsten Mal neu holen. */
  invalidate(): void {
    this.access = null
  }

  private async renew(): Promise<string> {
    const refresh = this.secrets.get(this.key)
    if (!refresh) throw new GoogleError(`Google-Konto ${this.label()} ist nicht verbunden.`, 'Einstellungen › Google › Konto verbinden.')
    try {
      const t = await this.auth.refresh(refresh)
      this.access = { token: t.accessToken, expires: this.now() + t.expiresIn * 1000 }
      return t.accessToken
    } catch (e) {
      if (e instanceof GoogleError && e.message.includes('invalid_grant')) {
        await this.forget(false)
        throw new GoogleError(
          `Die Verbindung zu ${this.label()} ist abgelaufen oder wurde widerrufen.`,
          'Verbinde das Konto neu unter Einstellungen › Google. Läuft dein Google-Projekt noch im Modus „Testen“, passiert das alle 7 Tage; stell es auf „In Produktion“.'
        )
      }
      throw e
    }
  }

  /** Löscht den Zugang hier; mit revoke auch bei Google. */
  async forget(revoke: boolean): Promise<void> {
    const token = this.secrets.get(this.key)
    if (revoke && token) await this.auth.revoke(token)
    this.access = null
    await this.secrets.set(this.key, null)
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

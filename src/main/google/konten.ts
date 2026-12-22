// Mehrere Google-Konten (Stufe 5a, Variante 3: frei wählbar).
// Alle Konten nutzen dasselbe Google-Projekt (Client). Jedes Konto hat einen eigenen
// dauerhaften Zugang im Schlüsselbund. Namen und Adressen stehen in den Einstellungen.
// Lesen geht über alle Konten, Schreiben über das genannte oder das Standardkonto.

import type { GoogleAccount, GoogleAccountStatus } from '../../shared/types'
import { GoogleApi } from './api'
import { AccountToken, GoogleError, type FetchLike, type GoogleAuth, type GoogleSecrets } from './verbindung'

export const MAX_KONTEN = 8

/** Wo die Liste der Konten liegt (Einstellungen). */
export interface AccountStore {
  get(): { accounts: GoogleAccount[]; defaultId: string | null }
  save(accounts: GoogleAccount[], defaultId: string | null): Promise<void>
}

export class GoogleAccounts {
  private readonly tokens = new Map<string, AccountToken>()
  private readonly apis = new Map<string, GoogleApi>()
  /** Rechte, die bei der letzten Anmeldung nicht angehakt wurden */
  missing: string[] = []

  constructor(
    readonly auth: GoogleAuth,
    private readonly secrets: GoogleSecrets,
    private readonly store: AccountStore,
    private readonly fetchImpl: FetchLike = (u, i) => fetch(u, i)
  ) {}

  configured(): boolean {
    return this.auth.configured()
  }

  /** Mindestens ein Konto mit gültigem Zugang. */
  connected(): boolean {
    return this.configured() && this.list().length > 0
  }

  /** Verbundene Konten (mit Zugang), in gespeicherter Reihenfolge. */
  list(): GoogleAccount[] {
    return this.store.get().accounts.filter((a) => this.token(a).has())
  }

  /** Alle bekannten Konten mit Status für die Einstellungen. */
  status(): GoogleAccountStatus[] {
    const d = this.default()?.id
    return this.store.get().accounts.map((a) => ({ ...a, isDefault: a.id === d, ok: this.token(a).has() }))
  }

  /** Standardkonto: das gewählte, sonst das erste verbundene. */
  default(): GoogleAccount | null {
    const list = this.list()
    const id = this.store.get().defaultId
    return list.find((a) => a.id === id) ?? list[0] ?? null
  }

  multi(): boolean {
    return this.list().length > 1
  }

  api(a: GoogleAccount): GoogleApi {
    let api = this.apis.get(a.id)
    if (!api) {
      api = new GoogleApi(this.token(a), this.fetchImpl)
      this.apis.set(a.id, api)
    }
    return api
  }

  private token(a: GoogleAccount): AccountToken {
    let t = this.tokens.get(a.id)
    if (!t) {
      t = new AccountToken(this.auth, this.secrets, a.id, () => this.find(a.id)?.email ?? a.email)
      this.tokens.set(a.id, t)
    }
    return t
  }

  private find(id: string): GoogleAccount | undefined {
    return this.store.get().accounts.find((a) => a.id === id)
  }

  // ---------- Auswahl für die Werkzeuge ----------

  /** Ein Konto nach Name, Adresse oder Kennung; leer = Standardkonto. */
  pick(konto?: string): GoogleAccount {
    const list = this.list()
    if (!list.length) throw new GoogleError('Google ist nicht verbunden.', 'Einstellungen › Google › Konto verbinden.')
    const q = (konto ?? '').trim().toLowerCase()
    if (!q) return this.default() as GoogleAccount
    const hit =
      list.find((a) => a.id === q || a.name.toLowerCase() === q || a.email.toLowerCase() === q) ??
      list.find((a) => a.name.toLowerCase().includes(q) || a.email.toLowerCase().startsWith(q))
    if (!hit) throw new GoogleError(`Kein Google-Konto „${konto}“.`, `Verbunden: ${list.map((a) => this.label(a)).join(', ')}.`)
    return hit
  }

  /** Lesen: das genannte Konto oder alle. */
  scope(konto?: string): GoogleAccount[] {
    return (konto ?? '').trim() ? [this.pick(konto)] : this.list()
  }

  /** IDs aus Ergebnissen tragen bei mehreren Konten das Konto vorne: „k2/abc“. */
  tag(a: GoogleAccount, id: string): string {
    return this.multi() ? `${a.id}/${id}` : id
  }

  /** Zerlegt eine ID mit Konto-Vorsatz; ohne Vorsatz gilt konto bzw. das Standardkonto. */
  split(raw: string, konto?: string): { account: GoogleAccount; id: string } {
    const m = /^(k\d+)\/(.+)$/.exec(raw.trim())
    if (m) {
      const a = this.list().find((x) => x.id === m[1])
      if (!a) throw new GoogleError(`Das Konto dieser ID (${m[1]}) ist nicht mehr verbunden.`)
      return { account: a, id: m[2] }
    }
    return { account: this.pick(konto), id: raw.trim() }
  }

  label(a: GoogleAccount): string {
    return a.name.toLowerCase() === a.email.toLowerCase() ? a.email : `${a.name} (${a.email})`
  }

  /** Für den Prompt: alle verbundenen Konten. */
  promptInfo(): { name: string; email: string; isDefault: boolean }[] {
    const d = this.default()?.id
    return this.list().map((a) => ({ name: a.name, email: a.email, isDefault: a.id === d }))
  }

  /** Liest bei mehreren Konten parallel; Fehler eines Kontos stoppen die anderen nicht. */
  async each<T>(accounts: GoogleAccount[], fn: (a: GoogleAccount, api: GoogleApi) => Promise<T>): Promise<{ account: GoogleAccount; value?: T; error?: string }[]> {
    return Promise.all(
      accounts.map(async (a) => {
        try {
          return { account: a, value: await fn(a, this.api(a)) }
        } catch (e) {
          if (accounts.length === 1) throw e
          const hint = e instanceof GoogleError && e.hint ? ` ${e.hint}` : ''
          return { account: a, error: `${e instanceof Error ? e.message : String(e)}${hint}` }
        }
      })
    )
  }

  // ---------- Verwalten ----------

  /** Neues Konto über die Google-Anmeldung. Ein schon bekanntes Konto wird erneuert. */
  async add(): Promise<GoogleAccount> {
    const login = await this.auth.login()
    this.missing = login.missing
    const profile = await this.fetchImpl('https://gmail.googleapis.com/gmail/v1/users/me/profile', {
      headers: { authorization: `Bearer ${login.accessToken}` }
    })
      .then((r) => (r.ok ? (r.json() as Promise<{ emailAddress?: string }>) : {}))
      .catch(() => ({}) as { emailAddress?: string })
    const email = (profile as { emailAddress?: string }).emailAddress?.trim()
    if (!email) {
      await this.auth.revoke(login.refreshToken)
      throw new GoogleError('Google hat die Mailadresse des Kontos nicht genannt.', 'Setze bei der Anmeldung den Haken für Gmail und versuche es noch einmal.')
    }
    const { accounts, defaultId } = this.store.get()
    let account = accounts.find((a) => a.email.toLowerCase() === email.toLowerCase())
    let list = accounts
    if (!account) {
      if (accounts.length >= MAX_KONTEN) {
        await this.auth.revoke(login.refreshToken)
        throw new GoogleError(`Höchstens ${MAX_KONTEN} Google-Konten.`)
      }
      account = { id: nextId(accounts), email, name: uniqueName(guessName(email), accounts) }
      list = [...accounts, account]
    }
    this.apis.delete(account.id)
    await this.token(account).store(login.refreshToken, { token: login.accessToken, expiresIn: login.expiresIn })
    await this.store.save(list, defaultId && list.some((a) => a.id === defaultId) ? defaultId : account.id)
    return account
  }

  /** Trennt ein Konto: Zugang bei Google widerrufen und hier löschen. */
  async remove(id: string): Promise<void> {
    const { accounts, defaultId } = this.store.get()
    const a = accounts.find((x) => x.id === id)
    if (!a) return
    await this.token(a).forget(true)
    this.tokens.delete(id)
    this.apis.delete(id)
    const rest = accounts.filter((x) => x.id !== id)
    await this.store.save(rest, defaultId === id ? (rest[0]?.id ?? null) : defaultId)
  }

  async rename(id: string, name: string): Promise<void> {
    const clean = name.replace(/\s+/g, ' ').trim().slice(0, 30)
    if (!clean) throw new GoogleError('Name fehlt.')
    if (/^k\d+$/i.test(clean)) throw new GoogleError('Bitte einen sprechenden Namen, z. B. Privat oder Schule.')
    const { accounts, defaultId } = this.store.get()
    if (accounts.some((a) => a.id !== id && a.name.toLowerCase() === clean.toLowerCase())) throw new GoogleError(`Den Namen „${clean}“ hat schon ein anderes Konto.`)
    await this.store.save(accounts.map((a) => (a.id === id ? { ...a, name: clean } : a)), defaultId)
  }

  async setDefault(id: string): Promise<void> {
    const { accounts } = this.store.get()
    if (!accounts.some((a) => a.id === id)) throw new GoogleError('Konto nicht gefunden.')
    await this.store.save(accounts, id)
  }

  /** Neuer Client: alte Zugänge gelten nicht mehr, alle Konten werden getrennt. */
  async setClient(id: string, secret: string): Promise<void> {
    const changed = await this.auth.setClient(id, secret)
    if (!changed) return
    for (const a of this.store.get().accounts) await this.token(a).forget(true)
    this.tokens.clear()
    this.apis.clear()
    await this.store.save([], null)
  }

  /** Übernimmt die Verbindung aus Stufe 4a (ein Konto) als erstes Konto. */
  async migrate(legacyEmail: string | null): Promise<boolean> {
    const legacy = this.secrets.get('googleRefreshToken')
    if (!legacy) return false
    const { accounts } = this.store.get()
    if (!accounts.length && legacyEmail) {
      const a: GoogleAccount = { id: 'k1', email: legacyEmail, name: guessName(legacyEmail) }
      await this.token(a).store(legacy)
      await this.store.save([a], a.id)
    }
    await this.secrets.set('googleRefreshToken', null)
    return true
  }
}

function nextId(list: GoogleAccount[]): string {
  let n = 1
  while (list.some((a) => a.id === `k${n}`)) n++
  return `k${n}`
}

/** Vorschlag für den Namen aus der Adresse: Firmen-/Schuldomain oder der Teil vor dem @. */
export function guessName(email: string): string {
  const [local, domain = ''] = email.toLowerCase().split('@')
  const free = /^(gmail|googlemail)\.com$/.test(domain)
  const base = free ? local : domain.split('.')[0]
  const word = base.replace(/[._-]+/g, ' ').trim().slice(0, 30) || 'Konto'
  return word.charAt(0).toUpperCase() + word.slice(1)
}

function uniqueName(name: string, list: GoogleAccount[]): string {
  let n = name
  for (let i = 2; list.some((a) => a.name.toLowerCase() === n.toLowerCase()); i++) n = `${name} ${i}`
  return n
}

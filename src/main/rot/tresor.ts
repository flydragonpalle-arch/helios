// Stufe Rot: Masterpasswort und Tresor.
//
// - Das Masterpasswort wird nie gespeichert, nur ein scrypt-Prüfwert.
// - Die Tresor-Einträge sind mit einem zufälligen Datenschlüssel verschlüsselt (AES-256-GCM).
// - Dieser Datenschlüssel liegt dreifach verpackt vor:
//   1. mit dem Masterpasswort        (normaler Weg)
//   2. mit dem Notfallschlüssel      (Passwort vergessen, Papier)
//   3. im macOS-Schlüsselbund        (Passwort vergessen, nach Code per E-Mail)
// - Namen und Feldbezeichnungen (z. B. „WLAN Zuhause: Name, Passwort“) sind unverschlüsselt,
//   damit Helios weiß, was im Tresor liegt. Die Werte kennt nur der Tresor.

import { promises as fs } from 'node:fs'
import { randomBytes, randomUUID } from 'node:crypto'
import type { TresorEntry, TresorField, TresorIndexEntry } from '../../shared/types'
import { normalizeRecoveryKey, newRecoveryKey, open, same, scrypt, SCRYPT, seal, type Sealed } from './krypto'

/** Verpackung über den Schlüsselbund (Electron safeStorage); in Tests ein Ersatz. */
export interface Keychain {
  wrap(data: Buffer): string
  unwrap(data: string): Buffer
}

interface RotFile {
  version: 1
  kdf: { N: number; r: number; p: number }
  pw: { salt: string; check: string }
  dekByPw: Sealed
  recovery: { salt: string; check: string; dek: Sealed }
  dekByKeychain: string
  index: TresorIndexEntry[]
  data: Sealed
}

export class RotError extends Error {}

/** 5 Fehlversuche, dann 5 Minuten Pause (wächst bei weiteren Fehlern). */
const MAX_FAILS = 5
const LOCK_MS = 5 * 60_000
/** So lange gilt das Masterpasswort für echtes Geld. */
export const WINDOW_MS = 5 * 60_000

export const MIN_PASSWORD = 8

export class RotStore {
  private file: RotFile | null = null
  private fails = 0
  private lockedUntil = 0
  private windowUntil = 0

  constructor(
    private readonly path: string,
    private readonly keychain: Keychain,
    private readonly now: () => number = () => Date.now(),
    private readonly kdf = SCRYPT
  ) {}

  async load(): Promise<void> {
    try {
      this.file = JSON.parse(await fs.readFile(this.path, 'utf8')) as RotFile
    } catch {
      this.file = null
    }
  }

  isSetUp(): boolean {
    return this.file !== null
  }

  list(): TresorIndexEntry[] {
    return this.file ? this.file.index.map((e) => ({ ...e, fields: e.fields.map((f) => ({ ...f })) })) : []
  }

  find(name: string): TresorIndexEntry | undefined {
    const n = name.trim().toLowerCase()
    return this.list().find((e) => e.name.toLowerCase() === n) ?? this.list().find((e) => e.name.toLowerCase().includes(n))
  }

  /** Sekunden bis zum nächsten erlaubten Versuch. */
  lockedFor(): number {
    return Math.max(0, Math.ceil((this.lockedUntil - this.now()) / 1000))
  }

  /** Restzeit des Fensters für echtes Geld in Sekunden. */
  windowLeft(): number {
    return Math.max(0, Math.ceil((this.windowUntil - this.now()) / 1000))
  }

  openWindow(): void {
    this.windowUntil = this.now() + WINDOW_MS
  }

  lock(): void {
    this.windowUntil = 0
  }

  /** Richtet das Masterpasswort ein. Liefert den Notfallschlüssel (nur dieses eine Mal sichtbar). */
  async setup(password: string): Promise<string> {
    if (this.file) throw new RotError('Das Masterpasswort ist schon eingerichtet.')
    checkStrength(password)
    const dek = randomBytes(32)
    const recoveryKey = newRecoveryKey()
    const file: RotFile = {
      version: 1,
      kdf: { ...this.kdf },
      ...(await this.pwPart(password, dek)),
      recovery: await this.recoveryPart(recoveryKey, dek),
      dekByKeychain: this.keychain.wrap(dek),
      index: [],
      data: seal(dek, Buffer.from('[]'))
    }
    await this.write(file)
    return recoveryKey
  }

  /** Prüft das Masterpasswort (mit Sperre nach zu vielen Fehlversuchen). */
  async verify(password: string): Promise<boolean> {
    return (await this.dekFromPassword(password)) !== null
  }

  async get(id: string, password: string): Promise<TresorEntry> {
    const dek = await this.mustDek(password)
    const e = this.readAll(dek).find((x) => x.id === id)
    if (!e) throw new RotError('Eintrag nicht gefunden')
    return e
  }

  /** Neuer Eintrag oder Änderung (gleiche id). */
  async save(entry: { id?: string; name: string; fields: (TresorField & { value: string })[] }, password: string): Promise<TresorIndexEntry> {
    const dek = await this.mustDek(password)
    const name = entry.name.replace(/\s+/g, ' ').trim().slice(0, 80)
    if (!name) throw new RotError('Name fehlt')
    if (!entry.fields.length) throw new RotError('Mindestens ein Feld')
    const all = this.readAll(dek)
    if (all.some((x) => x.name.toLowerCase() === name.toLowerCase() && x.id !== entry.id)) throw new RotError(`„${name}“ gibt es im Tresor schon`)
    const clean: TresorEntry = {
      id: entry.id ?? randomUUID(),
      name,
      updatedAt: new Date(this.now()).toISOString(),
      fields: entry.fields.slice(0, 12).map((f, i) => ({
        key: f.key || `f${i}`,
        label: f.label.trim().slice(0, 40) || `Feld ${i + 1}`,
        secret: !!f.secret,
        value: String(f.value ?? '').slice(0, 4000)
      }))
    }
    const next = all.filter((x) => x.id !== clean.id).concat(clean)
    await this.writeEntries(dek, next)
    return toIndex(clean)
  }

  async remove(id: string, password: string): Promise<void> {
    const dek = await this.mustDek(password)
    const all = this.readAll(dek)
    if (!all.some((x) => x.id === id)) throw new RotError('Eintrag nicht gefunden')
    await this.writeEntries(dek, all.filter((x) => x.id !== id))
  }

  async changePassword(oldPassword: string, newPassword: string): Promise<void> {
    const dek = await this.mustDek(oldPassword)
    checkStrength(newPassword)
    await this.write({ ...this.file!, ...(await this.pwPart(newPassword, dek)) })
  }

  /** Passwort vergessen: mit dem Notfallschlüssel ein neues setzen. Der Tresor bleibt erhalten. */
  async resetWithRecoveryKey(recoveryKey: string, newPassword: string): Promise<void> {
    const f = this.mustFile()
    this.guardLock()
    checkStrength(newPassword)
    const k = await scrypt(normalizeRecoveryKey(recoveryKey), Buffer.from(f.recovery.salt, 'base64'), 64, f.kdf)
    if (!same(k.subarray(32), Buffer.from(f.recovery.check, 'base64'))) {
      this.fail()
      throw new RotError('Notfallschlüssel stimmt nicht')
    }
    const dek = open(k.subarray(0, 32), f.recovery.dek)
    this.fails = 0
    await this.write({ ...f, ...(await this.pwPart(newPassword, dek)) })
  }

  /** Passwort vergessen: nach bestätigtem E-Mail-Code (prüft der Aufrufer) ein neues setzen. */
  async resetAfterEmailCode(newPassword: string): Promise<void> {
    const f = this.mustFile()
    checkStrength(newPassword)
    const dek = this.keychain.unwrap(f.dekByKeychain)
    await this.write({ ...f, ...(await this.pwPart(newPassword, dek)) })
  }

  // ---------- intern ----------

  private mustFile(): RotFile {
    if (!this.file) throw new RotError('Noch kein Masterpasswort eingerichtet (Einstellungen › Stufe Rot).')
    return this.file
  }

  private guardLock(): void {
    const s = this.lockedFor()
    if (s > 0) throw new RotError(`Zu viele Fehlversuche. Nächster Versuch in ${Math.ceil(s / 60)} Min.`)
  }

  private fail(): void {
    this.fails++
    if (this.fails >= MAX_FAILS) {
      this.lockedUntil = this.now() + LOCK_MS * (this.fails - MAX_FAILS + 1)
    }
  }

  private async dekFromPassword(password: string): Promise<Buffer | null> {
    const f = this.mustFile()
    this.guardLock()
    const k = await scrypt(password, Buffer.from(f.pw.salt, 'base64'), 64, f.kdf)
    if (!same(k.subarray(32), Buffer.from(f.pw.check, 'base64'))) {
      this.fail()
      return null
    }
    this.fails = 0
    return open(k.subarray(0, 32), f.dekByPw)
  }

  private async mustDek(password: string): Promise<Buffer> {
    const dek = await this.dekFromPassword(password)
    if (!dek) throw new RotError('Masterpasswort falsch')
    return dek
  }

  private async pwPart(password: string, dek: Buffer): Promise<Pick<RotFile, 'pw' | 'dekByPw'>> {
    const salt = randomBytes(16)
    const k = await scrypt(password, salt, 64, this.file?.kdf ?? this.kdf)
    return { pw: { salt: salt.toString('base64'), check: k.subarray(32).toString('base64') }, dekByPw: seal(k.subarray(0, 32), dek) }
  }

  private async recoveryPart(recoveryKey: string, dek: Buffer): Promise<RotFile['recovery']> {
    const salt = randomBytes(16)
    const k = await scrypt(normalizeRecoveryKey(recoveryKey), salt, 64, this.kdf)
    return { salt: salt.toString('base64'), check: k.subarray(32).toString('base64'), dek: seal(k.subarray(0, 32), dek) }
  }

  private readAll(dek: Buffer): TresorEntry[] {
    return JSON.parse(open(dek, this.mustFile().data).toString('utf8')) as TresorEntry[]
  }

  private async writeEntries(dek: Buffer, entries: TresorEntry[]): Promise<void> {
    entries.sort((a, b) => a.name.localeCompare(b.name, 'de'))
    await this.write({ ...this.mustFile(), index: entries.map(toIndex), data: seal(dek, Buffer.from(JSON.stringify(entries))) })
  }

  private async write(file: RotFile): Promise<void> {
    const tmp = `${this.path}.tmp`
    await fs.writeFile(tmp, JSON.stringify(file), { mode: 0o600 })
    await fs.rename(tmp, this.path)
    this.file = file
  }
}

function toIndex(e: TresorEntry): TresorIndexEntry {
  return { id: e.id, name: e.name, updatedAt: e.updatedAt, fields: e.fields.map(({ key, label, secret }) => ({ key, label, secret })) }
}

function checkStrength(pw: string): void {
  if (pw.length < MIN_PASSWORD) throw new RotError(`Das Masterpasswort braucht mindestens ${MIN_PASSWORD} Zeichen.`)
  if (/^(.)\1+$/.test(pw) || /^(12345678|passwort|password|qwertz|qwerty)/i.test(pw)) throw new RotError('Dieses Masterpasswort ist zu leicht zu erraten.')
}

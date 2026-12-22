// Geheimnisse (API-Schlüssel) verschlüsselt über Electron safeStorage,
// auf dem Mac geschützt durch den macOS-Schlüsselbund. Nie im Klartext auf der Platte.

import { safeStorage } from 'electron'
import { promises as fs } from 'node:fs'

type SecretName = 'geminiKey' | 'googleClientId' | 'googleClientSecret' | 'googleRefreshToken' | `googleRefreshToken:${string}`

export class SecretStore {
  private cache: Partial<Record<SecretName, string>> = {}
  constructor(private readonly file: string) {}

  async load(): Promise<void> {
    try {
      const raw = JSON.parse(await fs.readFile(this.file, 'utf8')) as Partial<Record<SecretName, string>>
      for (const [k, v] of Object.entries(raw)) {
        if (typeof v === 'string' && safeStorage.isEncryptionAvailable()) {
          this.cache[k as SecretName] = safeStorage.decryptString(Buffer.from(v, 'base64'))
        }
      }
    } catch {
      this.cache = {}
    }
  }

  get(name: SecretName): string | null {
    return this.cache[name] ?? null
  }

  has(name: SecretName): boolean {
    return Boolean(this.cache[name])
  }

  async set(name: SecretName, value: string | null): Promise<void> {
    if (value !== null && !safeStorage.isEncryptionAvailable()) {
      throw new Error('Sichere Ablage (Schlüsselbund) ist nicht verfügbar. Der Schlüssel wurde nicht gespeichert.')
    }
    if (value === null) delete this.cache[name]
    else this.cache[name] = value
    const out: Record<string, string> = {}
    for (const [k, v] of Object.entries(this.cache)) {
      if (v) out[k] = safeStorage.encryptString(v).toString('base64')
    }
    await fs.writeFile(this.file, JSON.stringify(out), { mode: 0o600 })
  }
}

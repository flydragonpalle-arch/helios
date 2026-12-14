// Zweiter Faktor per E-Mail: 6-stelliger Code, 10 Minuten gültig, höchstens 5 Versuche.
// Gespeichert wird nur ein Hash des Codes, im Arbeitsspeicher.

import { createHash } from 'node:crypto'
import { sixDigitCode } from './krypto'

export const CODE_TTL_MS = 10 * 60_000
const MAX_TRIES = 5

export type CodePurpose = 'order' | 'reset'

/** Schickt eine Mail an das eigene Postfach. */
export interface MailSender {
  address(): string | null
  send(to: string, subject: string, text: string): Promise<void>
}

const hash = (code: string) => createHash('sha256').update(code).digest('hex')

export class EmailCode {
  private current: { purpose: CodePurpose; hash: string; until: number; tries: number } | null = null

  constructor(private readonly mail: MailSender, private readonly now: () => number = () => Date.now()) {}

  ready(): boolean {
    return !!this.mail.address()
  }

  /** Verschickt einen neuen Code. Liefert die gekürzte Adresse für die Anzeige. */
  async start(purpose: CodePurpose, what: string): Promise<string> {
    const to = this.mail.address()
    if (!to) throw new Error('Für den E-Mail-Code muss Google verbunden sein (Einstellungen › Google).')
    const code = sixDigitCode()
    const minutes = CODE_TTL_MS / 60_000
    await this.mail.send(
      to,
      `Helios-Code: ${code}`,
      `Dein Helios-Code: ${code}\n\nWofür: ${what}\nGültig: ${minutes} Minuten.\n\nWenn du das nicht warst, gib den Code nicht ein und öffne Helios.`
    )
    this.current = { purpose, hash: hash(code), until: this.now() + CODE_TTL_MS, tries: 0 }
    return maskEmail(to)
  }

  /** Prüft den Code. Ein richtiger Code gilt nur einmal. */
  verify(purpose: CodePurpose, code: string): boolean {
    const c = this.current
    if (!c || c.purpose !== purpose || this.now() > c.until || c.tries >= MAX_TRIES) return false
    c.tries++
    if (hash(code.replace(/\D/g, '')) !== c.hash) return false
    this.current = null
    return true
  }

  secondsLeft(): number {
    return this.current ? Math.max(0, Math.ceil((this.current.until - this.now()) / 1000)) : 0
  }
}

export function maskEmail(e: string): string {
  const [user, domain] = e.split('@')
  if (!domain) return e
  return `${user.slice(0, 3)}…@${domain}`
}

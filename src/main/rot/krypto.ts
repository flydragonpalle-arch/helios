// Verschlüsselung für Stufe Rot. Nur Node-Bordmittel (scrypt, AES-256-GCM).

import { createCipheriv, createDecipheriv, randomBytes, randomInt, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from 'node:crypto'

/** scrypt-Stärke: etwa 0,1–0,3 s pro Versuch, macht Raten teuer. */
export const SCRYPT = { N: 1 << 15, r: 8, p: 1 }

export function scrypt(secret: string, salt: Buffer, len: number, opt: { N: number; r: number; p: number } = SCRYPT): Promise<Buffer> {
  const o: ScryptOptions = { ...opt, maxmem: 256 * 1024 * 1024 }
  return new Promise((resolve, reject) => scryptCb(secret.normalize('NFC'), salt, len, o, (e, k) => (e ? reject(e) : resolve(k))))
}

export interface Sealed {
  iv: string
  ct: string
  tag: string
}

export function seal(key: Buffer, plain: Buffer): Sealed {
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', key, iv)
  const ct = Buffer.concat([c.update(plain), c.final()])
  return { iv: iv.toString('base64'), ct: ct.toString('base64'), tag: c.getAuthTag().toString('base64') }
}

export function open(key: Buffer, s: Sealed): Buffer {
  const d = createDecipheriv('aes-256-gcm', key, Buffer.from(s.iv, 'base64'))
  d.setAuthTag(Buffer.from(s.tag, 'base64'))
  return Buffer.concat([d.update(Buffer.from(s.ct, 'base64')), d.final()])
}

export function same(a: Buffer, b: Buffer): boolean {
  return a.length === b.length && timingSafeEqual(a, b)
}

/** Ohne leicht verwechselbare Zeichen (0/O, 1/I/L). */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

/** Notfallschlüssel: 24 Zeichen in Sechsergruppen, z. B. K7QM-2XRT-… */
export function newRecoveryKey(): string {
  const chars = Array.from({ length: 24 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')
  return chars.match(/.{6}/g)!.join('-')
}

/** Eingabe des Notfallschlüssels vereinheitlichen (Kleinbuchstaben, Leerzeichen, Bindestriche egal). */
export function normalizeRecoveryKey(k: string): string {
  return k.toUpperCase().replace(/[^A-Z0-9]/g, '')
}

export function sixDigitCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0')
}

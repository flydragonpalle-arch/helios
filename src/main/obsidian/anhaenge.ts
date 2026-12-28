// Stufe 8: Anhänge (Fotos, Videos, Audio, Dateien). Gespeichert in Obsidian unter
// Agent/Anhänge/<Jahr-Monat>/, damit sie zu den Chats im Vault gehören und Helios sie wiederfindet.

import { randomBytes } from 'node:crypto'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import type { Attachment, AttachmentKind } from '../../shared/types'
import { safeFileName } from './vault'

/** Größte Datei (nach dem Dekodieren) */
export const MAX_ATTACHMENT = 50 * 1024 * 1024

export function kindOf(mime: string): AttachmentKind {
  if (mime.startsWith('image/')) return 'bild'
  if (mime.startsWith('audio/')) return 'audio'
  if (mime.startsWith('video/')) return 'video'
  return 'datei'
}

const EXT: Record<string, string> = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif', 'audio/mpeg': '.mp3', 'audio/mp4': '.m4a', 'audio/x-m4a': '.m4a', 'audio/wav': '.wav', 'audio/webm': '.webm', 'video/mp4': '.mp4', 'video/quicktime': '.mov', 'application/pdf': '.pdf' }

/** Speichert einen Anhang in <agentDir>/Anhänge/YYYY-MM/ und liefert die Angaben für den Chat. */
export async function saveAttachment(agentDir: string, name: string, mime: string, base64: string, now = new Date()): Promise<Attachment> {
  const data = Buffer.from(base64, 'base64')
  if (!data.length) throw new Error('Leere Datei.')
  if (data.length > MAX_ATTACHMENT) throw new Error(`Datei zu groß (höchstens ${MAX_ATTACHMENT / 1024 / 1024} MB).`)
  const cleanMime = /^[\w.+-]+\/[\w.+-]+$/.test(mime) ? mime.toLowerCase() : 'application/octet-stream'
  const ext = path.extname(name).toLowerCase().replace(/[^.\w]/g, '') || EXT[cleanMime] || ''
  const base = safeFileName(path.basename(name, path.extname(name))).slice(0, 60) || 'Anhang'
  const month = now.toISOString().slice(0, 7)
  const file = `${now.toISOString().slice(0, 10)} ${base} ${randomBytes(3).toString('hex')}${ext}`
  const abs = path.join(agentDir, 'Anhänge', month, file)
  await fs.mkdir(path.dirname(abs), { recursive: true })
  await fs.writeFile(abs, data, { flag: 'wx' })
  return { name: base + ext, mime: cleanMime, size: data.length, kind: kindOf(cleanMime), rel: `Agent/Anhänge/${month}/${file}` }
}

/** Prüft, dass ein Anhang wirklich in Agent/Anhänge/ liegt, und liefert den absoluten Pfad. */
export function attachmentPath(vaultRoot: string, rel: string): string {
  const base = path.resolve(vaultRoot, 'Agent', 'Anhänge')
  const abs = path.resolve(vaultRoot, rel)
  const r = path.relative(base, abs)
  if (!rel.startsWith('Agent/Anhänge/') || r.startsWith('..') || path.isAbsolute(r)) throw new Error('Anhang liegt nicht in Agent/Anhänge/.')
  return abs
}

const mb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)

/** Zeile im Text der Nachricht, damit die KI (und der Verlauf) den Anhang kennt */
export function attachmentLine(a: Attachment): string {
  const art = { bild: 'Foto/Bild', audio: 'Audio', video: 'Video', datei: 'Datei' }[a.kind]
  return `[Anhang: ${art} „${a.name}“, ${mb(a.size)}, gespeichert in Obsidian unter ${a.rel}]`
}

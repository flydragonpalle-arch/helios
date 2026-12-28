// Stufe 8: Dateien für den Chat vorbereiten und hochladen.
// Fotos werden vorher verkleinert (längste Seite 2048 px, JPEG): schneller, und Claude nimmt Bilder nur bis ~3,7 MB.

import type { Attachment, AttachmentKind } from '../../../shared/types'
import { helios } from '../api'

export interface PendingFile { id: string; name: string; kind: AttachmentKind; status: 'laedt' | 'ok' | 'fehler'; error?: string; att?: Attachment; preview?: string }

export const kindOf = (mime: string): AttachmentKind =>
  mime.startsWith('image/') ? 'bild' : mime.startsWith('audio/') ? 'audio' : mime.startsWith('video/') ? 'video' : 'datei'

export const KIND_ICON: Record<AttachmentKind, string> = { bild: '▣', audio: '♪', video: '▶', datei: '▤' }

const toBase64 = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const r = new FileReader()
  r.onload = () => resolve(String(r.result).split(',')[1] ?? '')
  r.onerror = () => reject(new Error('Datei nicht lesbar'))
  r.readAsDataURL(blob)
})

/** Foto verkleinern; GIF und kleine PNG bleiben, wie sie sind */
async function shrinkImage(file: File): Promise<{ blob: Blob; name: string; mime: string }> {
  if (file.type === 'image/gif' || (file.type === 'image/png' && file.size < 1_500_000)) return { blob: file, name: file.name, mime: file.type }
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image()
      i.onload = () => resolve(i)
      i.onerror = () => reject(new Error('Bild nicht lesbar'))
      i.src = url
    })
    const scale = Math.min(1, 2048 / Math.max(img.naturalWidth, img.naturalHeight))
    const c = document.createElement('canvas')
    c.width = Math.round(img.naturalWidth * scale)
    c.height = Math.round(img.naturalHeight * scale)
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
    const blob = await new Promise<Blob>((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('Bild nicht umwandelbar'))), 'image/jpeg', 0.85))
    return { blob, name: file.name.replace(/\.\w+$/, '') + '.jpg', mime: 'image/jpeg' }
  } catch {
    return { blob: file, name: file.name, mime: file.type }
  } finally {
    URL.revokeObjectURL(url)
  }
}

export const MAX_MB = 50

/** Lädt eine Datei hoch und meldet den Stand über update */
export async function uploadFile(file: File, update: (p: PendingFile) => void): Promise<void> {
  const id = Math.random().toString(36).slice(2)
  const mime = file.type || 'application/octet-stream'
  const kind = kindOf(mime)
  const base: PendingFile = { id, name: file.name || 'Anhang', kind, status: 'laedt', preview: kind === 'bild' ? URL.createObjectURL(file) : undefined }
  update(base)
  try {
    if (file.size > MAX_MB * 1024 * 1024) throw new Error(`größer als ${MAX_MB} MB`)
    const prepared = kind === 'bild' ? await shrinkImage(file) : { blob: file, name: file.name, mime }
    const att = await helios().attach.upload(prepared.name || 'Anhang', prepared.mime, await toBase64(prepared.blob))
    update({ ...base, status: 'ok', att })
  } catch (e) {
    update({ ...base, status: 'fehler', error: (e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') })
  }
}

export const sizeText = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)

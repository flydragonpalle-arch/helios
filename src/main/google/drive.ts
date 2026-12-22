// Google Drive: suchen und lesen (Grün), neue Datei im Ordner „Helios“ anlegen (Gelb).
// Helios darf nur Dateien ändern, die er selbst angelegt hat (Recht drive.file).

import { randomBytes } from 'node:crypto'
import type { ToolDef } from '../werkzeuge'
import { num, str, ToolDenied } from '../werkzeuge/types'
import type { GoogleApi } from './api'
import type { GoogleAccounts } from './konten'
import { KONTO_LESEN, KONTO_SCHREIBEN } from './gmail'

const BASE = 'https://www.googleapis.com/drive/v3'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files'
const MAX_TEXT = 30_000
const FOLDER = 'application/vnd.google-apps.folder'

interface DriveFile { id: string; name: string; mimeType: string; modifiedTime?: string; size?: string; webViewLink?: string; owners?: { displayName?: string }[] }

const EXPORT: Record<string, [string, string]> = {
  'application/vnd.google-apps.document': ['text/plain', 'Google-Dokument'],
  'application/vnd.google-apps.spreadsheet': ['text/csv', 'Google-Tabelle (erstes Blatt als CSV)'],
  'application/vnd.google-apps.presentation': ['text/plain', 'Google-Präsentation']
}

function kind(mime: string): string {
  if (EXPORT[mime]) return EXPORT[mime][1].split(' ')[0]
  if (mime === FOLDER) return 'Ordner'
  if (mime === 'application/pdf') return 'PDF'
  if (mime.startsWith('image/')) return 'Bild'
  return mime.split('/').pop() ?? mime
}

function isText(mime: string): boolean {
  return mime.startsWith('text/') || /json|xml|csv|markdown|javascript|x-yaml/.test(mime)
}

/** Text für die Drive-Suche: einfache Anführungszeichen und Backslashes maskieren. */
export function driveQuote(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")
}

export function driveTools(g: GoogleAccounts): ToolDef[] {
  return [
    {
      name: 'drive_suchen',
      short: 'drive',
      description: 'Sucht Dateien in Google Drive nach Name oder Inhalt. Liefert Name, Art, Änderungsdatum, Link und ID.',
      parameters: {
        type: 'object',
        properties: {
          suche: { type: 'string', description: 'Suchwörter' },
          anzahl: { type: 'integer', description: 'Höchstens so viele pro Konto (Standard 10, max. 25)' },
          konto: KONTO_LESEN
        },
        required: ['suche']
      },
      label: (a) => String(a.suche ?? ''),
      async run(args, ctx) {
        const s = driveQuote(str(args, 'suche').trim())
        const results = await g.each(g.scope(str(args, 'konto', false)), async (acc, api) => {
        const r = await api.request<{ files?: DriveFile[] }>(`${BASE}/files`, {
          query: {
            q: `(name contains '${s}' or fullText contains '${s}') and trashed = false`,
            pageSize: Math.max(1, Math.min(25, num(args, 'anzahl', false) ?? 10)),
            fields: 'files(id,name,mimeType,modifiedTime,webViewLink,owners(displayName))',
            supportsAllDrives: true,
            includeItemsFromAllDrives: true
          },
          signal: ctx.signal
        })
        return (r.files ?? []).map((f, i) => `${i + 1}. ${f.name} · ${kind(f.mimeType)} · geändert ${f.modifiedTime?.slice(0, 10) ?? '?'}${f.owners?.[0]?.displayName ? ` · ${f.owners[0].displayName}` : ''}\n   ${f.webViewLink ?? ''} [${g.tag(acc, f.id)}]`)
        })
        const multi = results.length > 1
        if (!results.some((r) => r.value?.length || r.error)) return `Nichts gefunden für „${str(args, 'suche')}“.`
        return results
          .map((r) => {
            const head = multi ? `### ${g.label(r.account)}\n` : ''
            if (r.error) return `${head}Fehler: ${r.error}`
            return `${head}${r.value!.length ? r.value!.join('\n') : 'nichts gefunden'}`
          })
          .join('\n\n')
      }
    },
    {
      name: 'drive_lesen',
      short: 'drive',
      description: 'Liest den Text einer Drive-Datei: Google-Dokumente, -Tabellen, -Präsentationen und Textdateien (txt, md, csv, json). ID aus drive_suchen.',
      parameters: { type: 'object', properties: { id: { type: 'string', description: 'ID der Datei (genau wie in drive_suchen)' }, konto: KONTO_SCHREIBEN }, required: ['id'] },
      label: (a) => `Datei ${String(a.id ?? '')}`,
      async run(args, ctx) {
        const target = g.split(str(args, 'id'), str(args, 'konto', false))
        const api = g.api(target.account)
        const id = encodeURIComponent(target.id)
        const f = await api.request<DriveFile>(`${BASE}/files/${id}`, { query: { fields: 'id,name,mimeType,size,modifiedTime,webViewLink', supportsAllDrives: true }, signal: ctx.signal })
        let text: string
        if (EXPORT[f.mimeType]) {
          text = await api.request<string>(`${BASE}/files/${id}/export`, { query: { mimeType: EXPORT[f.mimeType][0] }, text: true, signal: ctx.signal })
        } else if (isText(f.mimeType)) {
          if (Number(f.size ?? 0) > 2_000_000) throw new Error('Die Datei ist größer als 2 MB')
          text = await api.request<string>(`${BASE}/files/${id}`, { query: { alt: 'media', supportsAllDrives: true }, text: true, signal: ctx.signal })
        } else {
          return `${f.name} ist ${kind(f.mimeType)} (${f.mimeType}). Diese Art kann Helios noch nicht lesen. Link: ${f.webViewLink ?? ''}`
        }
        const cut = text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}\n[… gekürzt, ${text.length} Zeichen insgesamt]` : text
        return `${f.name} (${kind(f.mimeType)}, geändert ${f.modifiedTime?.slice(0, 10) ?? '?'})\n${f.webViewLink ?? ''}\n\n${cut}`
      }
    },
    {
      name: 'drive_anlegen',
      short: 'drive',
      description: 'Legt eine neue Datei im Drive-Ordner „Helios“ an, als Google-Dokument oder als Textdatei. Bestehende Dateien ändert Helios nicht. Der Nutzer bestätigt vorher.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Dateiname' },
          inhalt: { type: 'string', description: 'Text der Datei' },
          google_doc: { type: 'boolean', description: 'true = als Google-Dokument (Standard), false = als Textdatei' },
          konto: KONTO_SCHREIBEN
        },
        required: ['name', 'inhalt']
      },
      label: (a) => String(a.name ?? ''),
      async run(args, ctx) {
        const name = str(args, 'name').replace(/[\r\n/\\]/g, ' ').trim().slice(0, 200)
        const content = str(args, 'inhalt').slice(0, 500_000)
        const asDoc = args.google_doc !== false && args.google_doc !== 'false'
        const account = g.pick(str(args, 'konto', false))
        const api = g.api(account)
        const ok = await ctx.confirm({
          tool: 'drive',
          title: 'In Google Drive anlegen?',
          note: g.multi() ? `Konto: ${g.label(account)}` : undefined,
          detail: `Drive › Helios › ${name}${asDoc ? ' (Google-Dokument)' : ''}\n\n${content.slice(0, 3000)}${content.length > 3000 ? '\n[…]' : ''}`
        })
        if (!ok) throw new ToolDenied('Der Nutzer möchte die Datei nicht anlegen.')
        const folder = await heliosFolder(api, ctx.signal)
        const boundary = `helios-${randomBytes(8).toString('hex')}`
        const meta = { name, parents: [folder], ...(asDoc ? { mimeType: 'application/vnd.google-apps.document' } : {}) }
        const body = [
          `--${boundary}`,
          'Content-Type: application/json; charset=UTF-8',
          '',
          JSON.stringify(meta),
          `--${boundary}`,
          'Content-Type: text/plain; charset=UTF-8',
          '',
          content,
          `--${boundary}--`,
          ''
        ].join('\r\n')
        const f = await api.request<DriveFile>(UPLOAD, {
          method: 'POST',
          query: { uploadType: 'multipart', fields: 'id,name,webViewLink' },
          body,
          contentType: `multipart/related; boundary=${boundary}`,
          signal: ctx.signal
        })
        ctx.log('confirm', `Drive: ${f.name} angelegt`)
        return `Angelegt in Drive › Helios: ${f.name}\n${f.webViewLink ?? ''}`
      }
    }
  ]
}

/** Ordner „Helios“ in Drive, den Helios selbst angelegt hat (markiert mit appProperties). */
async function heliosFolder(api: GoogleApi, signal: AbortSignal): Promise<string> {
  const r = await api.request<{ files?: DriveFile[] }>(`${BASE}/files`, {
    query: { q: `mimeType = '${FOLDER}' and appProperties has { key='helios' and value='ordner' } and trashed = false`, fields: 'files(id)', pageSize: 1 },
    signal
  })
  if (r.files?.[0]) return r.files[0].id
  const f = await api.request<DriveFile>(`${BASE}/files`, {
    method: 'POST',
    query: { fields: 'id' },
    json: { name: 'Helios', mimeType: FOLDER, appProperties: { helios: 'ordner' } },
    signal
  })
  return f.id
}

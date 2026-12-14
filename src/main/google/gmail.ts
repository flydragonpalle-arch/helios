// Gmail: suchen und lesen (Grün), senden oder als Entwurf ablegen (Gelb, mit Vorschau).

import type { ToolDef } from '../werkzeuge'
import { num, str, ToolDenied } from '../werkzeuge/types'
import type { GoogleApi } from './api'

const BASE = 'https://gmail.googleapis.com/gmail/v1/users/me'
const MAX_BODY = 20_000

interface Header { name: string; value: string }
interface Part { mimeType?: string; filename?: string; body?: { data?: string; size?: number; attachmentId?: string }; parts?: Part[]; headers?: Header[] }
interface Message { id: string; threadId: string; snippet?: string; labelIds?: string[]; payload?: Part & { headers?: Header[] } }

export function header(m: Message, name: string): string {
  return m.payload?.headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? ''
}

export function decodeB64Url(data: string): string {
  return Buffer.from(data.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')
}

/** Text einer Mail: bevorzugt text/plain, sonst HTML ohne Tags. Plus Namen der Anhänge. */
export function extractBody(p: Part | undefined): { text: string; attachments: string[] } {
  const plain: string[] = []
  const html: string[] = []
  const attachments: string[] = []
  const walk = (x: Part | undefined) => {
    if (!x) return
    if (x.filename && (x.body?.attachmentId || x.body?.size)) attachments.push(x.filename)
    else if (x.mimeType === 'text/plain' && x.body?.data) plain.push(decodeB64Url(x.body.data))
    else if (x.mimeType === 'text/html' && x.body?.data) html.push(decodeB64Url(x.body.data))
    for (const c of x.parts ?? []) walk(c)
  }
  walk(p)
  const text = plain.length ? plain.join('\n\n') : htmlToPlain(html.join('\n'))
  return { text: text.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim(), attachments }
}

function htmlToPlain(h: string): string {
  return h
    .replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|li|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, ' ')
}

function encodeHeader(v: string): string {
  // eslint-disable-next-line no-control-regex
  return /^[\x20-\x7e]*$/.test(v) ? v : `=?UTF-8?B?${Buffer.from(v, 'utf8').toString('base64')}?=`
}

const EMAIL_RE = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/

export function parseAddresses(v: string): string[] {
  const list = v.split(/[,;]/).map((s) => s.trim()).filter(Boolean)
  for (const a of list) {
    const m = /<([^>]+)>$/.exec(a)
    if (!EMAIL_RE.test(m ? m[1] : a)) throw new Error(`„${a}“ ist keine gültige Mailadresse`)
    if (/[\r\n]/.test(a)) throw new Error('Ungültige Adresse')
  }
  return list
}

/** Baut die Mail im Internet-Format (RFC 5322), UTF-8, Text als Base64. */
export function buildMime(m: { to: string[]; cc: string[]; subject: string; text: string; inReplyTo?: string; references?: string }): string {
  const lines = [
    `To: ${m.to.join(', ')}`,
    ...(m.cc.length ? [`Cc: ${m.cc.join(', ')}`] : []),
    `Subject: ${encodeHeader(m.subject.replace(/[\r\n]+/g, ' '))}`,
    ...(m.inReplyTo ? [`In-Reply-To: ${m.inReplyTo}`, `References: ${[m.references, m.inReplyTo].filter(Boolean).join(' ')}`] : []),
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(m.text.replace(/\r?\n/g, '\r\n'), 'utf8').toString('base64').replace(/.{76}/g, '$&\r\n')
  ]
  return lines.join('\r\n')
}

export function b64url(s: string): string {
  return Buffer.from(s, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function gmailTools(api: GoogleApi): ToolDef[] {
  return [
    {
      name: 'mail_suchen',
      short: 'gmail',
      description:
        'Sucht Mails in Gmail. Suchsyntax wie in Gmail, z. B. "is:unread", "from:anna", "subject:Rechnung newer_than:7d", "in:sent". Ohne Suche: die neuesten Mails im Posteingang. Liefert ID, Absender, Betreff, Datum und Vorschau.',
      parameters: {
        type: 'object',
        properties: {
          suche: { type: 'string', description: 'Gmail-Suchanfrage' },
          anzahl: { type: 'integer', description: 'Höchstens so viele Mails (Standard 10, max. 25)' }
        },
        required: []
      },
      label: (a) => String(a.suche ?? '') || 'Posteingang',
      async run(args, ctx) {
        const q = str(args, 'suche', false).trim() || 'in:inbox'
        const max = Math.max(1, Math.min(25, num(args, 'anzahl', false) ?? 10))
        const list = await api.request<{ messages?: { id: string }[]; resultSizeEstimate?: number }>(`${BASE}/messages`, { query: { q, maxResults: max }, signal: ctx.signal })
        const ids = (list.messages ?? []).map((m) => m.id)
        if (!ids.length) return `Keine Mails gefunden für: ${q}`
        const msgs = await Promise.all(
          ids.map((id) =>
            api.request<Message>(`${BASE}/messages/${id}`, {
              query: { format: 'metadata', metadataHeaders: undefined },
              signal: ctx.signal
            })
          )
        )
        const lines = msgs.map((m, i) => {
          const unread = m.labelIds?.includes('UNREAD') ? ' · ungelesen' : ''
          return `${i + 1}. [${m.id}] ${header(m, 'Date')}${unread}\n   Von: ${header(m, 'From')}\n   Betreff: ${header(m, 'Subject') || '(ohne Betreff)'}\n   ${(m.snippet ?? '').replace(/\s+/g, ' ').slice(0, 200)}`
        })
        return `${ids.length} Mails für „${q}“:\n\n${lines.join('\n\n')}\n\nGanze Mail: mail_lesen mit der ID in eckigen Klammern.`
      }
    },
    {
      name: 'mail_lesen',
      short: 'gmail',
      description: 'Liest eine Mail vollständig (Absender, Empfänger, Datum, Betreff, Text, Namen der Anhänge). Die ID kommt aus mail_suchen.',
      parameters: { type: 'object', properties: { id: { type: 'string', description: 'ID der Mail' } }, required: ['id'] },
      label: (a) => `Mail ${String(a.id ?? '')}`,
      async run(args, ctx) {
        const id = str(args, 'id').replace(/[^\w-]/g, '')
        const m = await api.request<Message>(`${BASE}/messages/${id}`, { query: { format: 'full' }, signal: ctx.signal })
        const { text, attachments } = extractBody(m.payload)
        const body = text.length > MAX_BODY ? `${text.slice(0, MAX_BODY)}\n[… gekürzt]` : text
        return [
          `ID: ${m.id} · Verlauf: ${m.threadId}`,
          `Von: ${header(m, 'From')}`,
          `An: ${header(m, 'To')}`,
          ...(header(m, 'Cc') ? [`Cc: ${header(m, 'Cc')}`] : []),
          `Datum: ${header(m, 'Date')}`,
          `Betreff: ${header(m, 'Subject')}`,
          ...(attachments.length ? [`Anhänge: ${attachments.join(', ')}`] : []),
          '',
          body || '(kein Text)'
        ].join('\n')
      }
    },
    {
      name: 'mail_senden',
      short: 'gmail',
      description:
        'Schreibt eine Mail. Der Nutzer sieht vorher die vollständige Mail und entscheidet: senden, als Entwurf ablegen oder verwerfen. Für Antworten: antwort_auf mit der ID der Mail, dann bleibt sie im selben Verlauf.',
      parameters: {
        type: 'object',
        properties: {
          an: { type: 'string', description: 'Empfänger, mehrere mit Komma getrennt' },
          betreff: { type: 'string', description: 'Betreff (bei Antworten leer lassen = "Re: …")' },
          text: { type: 'string', description: 'Der Text der Mail, mit Anrede und Gruß' },
          cc: { type: 'string', description: 'Kopie an, mehrere mit Komma' },
          antwort_auf: { type: 'string', description: 'ID der Mail, auf die geantwortet wird' }
        },
        required: ['an', 'text']
      },
      label: (a) => `an ${String(a.an ?? '')}`,
      async run(args, ctx) {
        const to = parseAddresses(str(args, 'an'))
        const cc = str(args, 'cc', false) ? parseAddresses(str(args, 'cc')) : []
        const text = str(args, 'text').slice(0, 50_000)
        let subject = str(args, 'betreff', false).trim()
        let threadId: string | undefined
        let inReplyTo: string | undefined
        let references: string | undefined
        const replyId = str(args, 'antwort_auf', false).replace(/[^\w-]/g, '')
        if (replyId) {
          const orig = await api.request<Message>(`${BASE}/messages/${replyId}`, {
            query: { format: 'metadata' },
            signal: ctx.signal
          })
          threadId = orig.threadId
          inReplyTo = header(orig, 'Message-ID') || header(orig, 'Message-Id') || undefined
          references = header(orig, 'References') || undefined
          if (!subject) subject = /^re:/i.test(header(orig, 'Subject')) ? header(orig, 'Subject') : `Re: ${header(orig, 'Subject')}`
        }
        if (!subject) throw new Error('Betreff fehlt')
        const preview = [`An:      ${to.join(', ')}`, ...(cc.length ? [`Cc:      ${cc.join(', ')}`] : []), `Betreff: ${subject}`, '', text].join('\n')
        const choice = await ctx.choose({
          tool: 'gmail',
          title: replyId ? 'Antwort senden?' : 'Mail senden?',
          detail: preview,
          note: replyId ? 'Antwort im selben Verlauf.' : undefined,
          choices: [
            { key: 'j', label: 'senden', value: 'senden' },
            { key: 'e', label: 'als Entwurf', value: 'entwurf' },
            { key: 'n', label: 'nein', value: 'nein' }
          ]
        })
        if (choice !== 'senden' && choice !== 'entwurf') throw new ToolDenied('Der Nutzer hat die Mail verworfen.')
        const raw = b64url(buildMime({ to, cc, subject, text, inReplyTo, references }))
        if (choice === 'entwurf') {
          const d = await api.request<{ id: string }>(`${BASE}/drafts`, { method: 'POST', json: { message: { raw, ...(threadId ? { threadId } : {}) } }, signal: ctx.signal })
          ctx.log('confirm', `Mail-Entwurf an ${to.join(', ')} angelegt: ${subject}`)
          return `Als Entwurf in Gmail abgelegt (Entwurf ${d.id}). Der Nutzer schickt sie selbst ab.`
        }
        const s = await api.request<{ id: string }>(`${BASE}/messages/send`, { method: 'POST', json: { raw, ...(threadId ? { threadId } : {}) }, signal: ctx.signal })
        ctx.log('confirm', `Mail gesendet an ${to.join(', ')}: ${subject}`)
        return `Gesendet (ID ${s.id}).`
      }
    }
  ]
}

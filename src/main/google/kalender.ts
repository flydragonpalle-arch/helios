// Google Kalender: Termine ansehen (Grün), anlegen, ändern, löschen (Gelb).

import type { ToolDef } from '../werkzeuge'
import { str, ToolDenied } from '../werkzeuge/types'
import type { GoogleAccounts } from './konten'
import { addDays, addMinutes, DATE_ONLY, formatEventTime, toGoogleTime, zonedToRfc3339 } from './zeit'
import { KONTO_LESEN, KONTO_SCHREIBEN, parseAddresses } from './gmail'

const BASE = 'https://www.googleapis.com/calendar/v3'

interface CalTime { date?: string; dateTime?: string; timeZone?: string }
interface CalEvent { id: string; summary?: string; location?: string; description?: string; start: CalTime; end?: CalTime; attendees?: { email: string }[]; htmlLink?: string; status?: string }
interface CalListEntry { id: string; summary?: string; summaryOverride?: string; primary?: boolean; selected?: boolean; accessRole?: string }

export interface CalendarEnv {
  g: GoogleAccounts
  tz: string
  /** Heute als JJJJ-MM-TT (lokal) */
  today(): string
}

function calId(args: Record<string, unknown>): string {
  return str(args, 'kalender', false).trim() || 'primary'
}

function describe(e: Partial<CalEvent>, tz: string): string {
  const lines = [`Was:  ${e.summary || '(ohne Titel)'}`, `Wann: ${e.start ? formatEventTime(e.start, e.end, tz) : ''}`]
  if (e.location) lines.push(`Wo:   ${e.location}`)
  if (e.attendees?.length) lines.push(`Gäste: ${e.attendees.map((a) => a.email).join(', ')}`)
  if (e.description) lines.push('', e.description.slice(0, 1500))
  return lines.join('\n')
}

/** Start und Ende aus den Argumenten. Ohne Ende: 1 Stunde bzw. ein ganzer Tag. */
export function eventTimes(startRaw: string, endRaw: string, tz: string): { start: CalTime; end: CalTime } {
  const start = toGoogleTime(startRaw, tz)
  if ('date' in start) {
    const end = endRaw ? toGoogleTime(endRaw, tz) : { date: start.date }
    if (!('date' in end)) throw new Error('Ganztägige Termine brauchen auch ein Enddatum ohne Uhrzeit')
    // Google erwartet das Ende exklusiv (Tag nach dem letzten Tag)
    return { start, end: { date: addDays(end.date, 1) } }
  }
  const end = endRaw ? toGoogleTime(endRaw, tz) : { dateTime: `${addMinutes(start.dateTime, 60)}:00`, timeZone: tz }
  if ('date' in end) throw new Error('Termine mit Uhrzeit brauchen auch ein Ende mit Uhrzeit')
  if (end.dateTime <= start.dateTime) throw new Error('Das Ende liegt vor dem Anfang')
  return { start, end }
}

export function calendarTools(env: CalendarEnv): ToolDef[] {
  const { g, tz } = env
  return [
    {
      name: 'termine_anzeigen',
      short: 'kalender',
      description: 'Zeigt Termine aus allen sichtbaren Google-Kalendern in einem Zeitraum (Standard: heute bis in 7 Tagen). Liefert Zeit, Titel, Ort, Kalender und ID.',
      parameters: {
        type: 'object',
        properties: {
          von: { type: 'string', description: 'Erster Tag, JJJJ-MM-TT (Standard heute)' },
          bis: { type: 'string', description: 'Letzter Tag, JJJJ-MM-TT (Standard heute + 7)' },
          suche: { type: 'string', description: 'Nur Termine mit diesem Wort' },
          konto: KONTO_LESEN
        },
        required: []
      },
      label: (a) => [a.von, a.bis].filter(Boolean).join(' bis ') || 'nächste 7 Tage',
      async run(args, ctx) {
        const von = str(args, 'von', false).trim() || env.today()
        const bis = str(args, 'bis', false).trim() || addDays(von, 7)
        if (!DATE_ONLY.test(von) || !DATE_ONLY.test(bis)) throw new Error('von und bis bitte als JJJJ-MM-TT')
        if (bis < von) throw new Error('bis liegt vor von')
        const timeMin = zonedToRfc3339(`${von}T00:00`, tz)
        const timeMax = zonedToRfc3339(`${addDays(bis, 1)}T00:00`, tz)
        const q = str(args, 'suche', false).trim() || undefined
        const all: { e: CalEvent; cal: CalListEntry; acc: string; id: string; sort: string }[] = []
        const results = await g.each(g.scope(str(args, 'konto', false)), async (acc, api) => {
          const list = await api.request<{ items?: CalListEntry[] }>(`${BASE}/users/me/calendarList`, { query: { minAccessRole: 'reader' }, signal: ctx.signal })
          const cals = (list.items ?? []).filter((c) => c.selected !== false || c.primary).slice(0, 12)
          await Promise.all(
            cals.map(async (cal) => {
              const r = await api.request<{ items?: CalEvent[] }>(`${BASE}/calendars/${encodeURIComponent(cal.id)}/events`, {
                query: { timeMin, timeMax, singleEvents: true, orderBy: 'startTime', maxResults: 100, q },
                signal: ctx.signal
              })
              for (const e of r.items ?? []) {
                if (e.status === 'cancelled') continue
                all.push({ e, cal, acc: acc.name, id: g.tag(acc, e.id), sort: e.start.dateTime ? new Date(e.start.dateTime).toISOString() : `${e.start.date}T00:00` })
              }
            })
          )
        })
        const errors = results.filter((r) => r.error).map((r) => `Konto ${g.label(r.account)}: ${r.error}`)
        const multi = results.length > 1
        all.sort((a, b) => a.sort.localeCompare(b.sort))
        if (!all.length) return [`Keine Termine von ${von} bis ${bis}${q ? ` mit „${q}“` : ''}.`, ...errors].join('\n')
        const lines = all.slice(0, 80).map(({ e, cal, acc, id }) => {
          const name = cal.summaryOverride || cal.summary || cal.id
          return `- ${formatEventTime(e.start, e.end, tz)} · ${e.summary || '(ohne Titel)'}${e.location ? ` · ${e.location}` : ''} · ${multi ? `${acc}, ` : ''}Kalender: ${cal.primary ? 'Hauptkalender' : name} · [${id}${cal.primary ? '' : ` | ${cal.id}`}]`
        })
        return `Termine ${von} bis ${bis} (Zeitzone ${tz}${multi ? `, ${results.length} Konten` : ''}):\n${lines.join('\n')}${all.length > 80 ? `\n… und ${all.length - 80} weitere` : ''}${errors.length ? `\n\n${errors.join('\n')}` : ''}\n\nZum Ändern oder Löschen: id und (falls angegeben) kalender aus den eckigen Klammern.`
      }
    },
    {
      name: 'termin_anlegen',
      short: 'kalender',
      description: 'Legt einen Termin im Google Kalender an (Standard: Hauptkalender). Der Nutzer bestätigt vorher. Mit Gästen verschickt Google Einladungen.',
      parameters: {
        type: 'object',
        properties: {
          titel: { type: 'string', description: 'Titel des Termins' },
          start: { type: 'string', description: 'JJJJ-MM-TTTHH:MM (lokale Zeit) oder JJJJ-MM-TT für ganztägig' },
          ende: { type: 'string', description: 'Wie start. Weglassen = 1 Stunde bzw. ein Tag' },
          ort: { type: 'string', description: 'Ort oder Adresse' },
          beschreibung: { type: 'string', description: 'Notiz zum Termin' },
          gaeste: { type: 'string', description: 'Mailadressen, mit Komma getrennt' },
          kalender: { type: 'string', description: 'ID eines anderen Kalenders' },
          konto: KONTO_SCHREIBEN
        },
        required: ['titel', 'start']
      },
      label: (a) => `${String(a.titel ?? '')} · ${String(a.start ?? '')}`,
      async run(args, ctx) {
        const { start, end } = eventTimes(str(args, 'start'), str(args, 'ende', false), tz)
        const guests = str(args, 'gaeste', false) ? parseAddresses(str(args, 'gaeste')) : []
        const body = {
          summary: str(args, 'titel').slice(0, 300),
          location: str(args, 'ort', false) || undefined,
          description: str(args, 'beschreibung', false) || undefined,
          start,
          end,
          ...(guests.length ? { attendees: guests.map((email) => ({ email })) } : {})
        }
        const account = g.pick(str(args, 'konto', false))
        const api = g.api(account)
        const where = `${g.multi() ? `Konto: ${g.label(account)} · ` : ''}Kalender: ${calId(args) === 'primary' ? 'Hauptkalender' : calId(args)}`
        const ok = await ctx.confirm({
          tool: 'kalender',
          title: 'Termin anlegen?',
          detail: describe({ ...body, attendees: body.attendees }, tz),
          note: guests.length ? `${where} · Google schickt Einladungen an: ${guests.join(', ')}` : where
        })
        if (!ok) throw new ToolDenied('Der Nutzer möchte den Termin nicht anlegen.')
        const e = await api.request<CalEvent>(`${BASE}/calendars/${encodeURIComponent(calId(args))}/events`, {
          method: 'POST',
          query: { sendUpdates: guests.length ? 'all' : 'none' },
          json: body,
          signal: ctx.signal
        })
        ctx.log('confirm', `Termin angelegt: ${body.summary}`)
        return `Angelegt${g.multi() ? ` in ${account.name}` : ''}: ${formatEventTime(e.start, e.end, tz)} · ${e.summary} [${g.tag(account, e.id)}]`
      }
    },
    {
      name: 'termin_aendern',
      short: 'kalender',
      description: 'Ändert einen Termin (nur die angegebenen Felder). ID aus termine_anzeigen. Der Nutzer bestätigt vorher.',
      parameters: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'ID des Termins (genau wie in termine_anzeigen)' },
          kalender: { type: 'string', description: 'Kalender-ID, falls nicht Hauptkalender' },
          konto: KONTO_SCHREIBEN,
          titel: { type: 'string', description: 'Neuer Titel' },
          start: { type: 'string', description: 'Neuer Beginn (wie bei termin_anlegen)' },
          ende: { type: 'string', description: 'Neues Ende' },
          ort: { type: 'string', description: 'Neuer Ort' },
          beschreibung: { type: 'string', description: 'Neue Notiz' }
        },
        required: ['id']
      },
      label: (a) => `Termin ${String(a.titel ?? a.id ?? '')}`,
      async run(args, ctx) {
        const { account, id } = g.split(str(args, 'id'), str(args, 'konto', false))
        const api = g.api(account)
        const url = `${BASE}/calendars/${encodeURIComponent(calId(args))}/events/${encodeURIComponent(id)}`
        const old = await api.request<CalEvent>(url, { signal: ctx.signal })
        const patch: Partial<CalEvent> = {}
        if (str(args, 'titel', false)) patch.summary = str(args, 'titel').slice(0, 300)
        if (str(args, 'ort', false)) patch.location = str(args, 'ort')
        if (str(args, 'beschreibung', false)) patch.description = str(args, 'beschreibung')
        if (str(args, 'start', false)) {
          let endRaw = str(args, 'ende', false)
          if (!endRaw && old.start.dateTime && old.end?.dateTime && !DATE_ONLY.test(str(args, 'start'))) {
            // Dauer beibehalten
            const mins = Math.round((new Date(old.end.dateTime).getTime() - new Date(old.start.dateTime).getTime()) / 60_000)
            endRaw = addMinutes(str(args, 'start'), mins)
          }
          Object.assign(patch, eventTimes(str(args, 'start'), endRaw, tz))
        } else if (str(args, 'ende', false)) {
          throw new Error('Zum Ändern der Zeit bitte start und ende angeben')
        }
        if (!Object.keys(patch).length) throw new Error('Nichts zu ändern angegeben')
        const after = { ...old, ...patch }
        const ok = await ctx.confirm({
          tool: 'kalender',
          title: 'Termin ändern?',
          detail: `Vorher:\n${describe(old, tz)}\n\nNachher:\n${describe(after, tz)}`,
          note: old.attendees?.length ? 'Die Gäste bekommen eine Änderungsmitteilung.' : undefined
        })
        if (!ok) throw new ToolDenied('Der Nutzer möchte den Termin nicht ändern.')
        const e = await api.request<CalEvent>(url, { method: 'PATCH', query: { sendUpdates: old.attendees?.length ? 'all' : 'none' }, json: patch, signal: ctx.signal })
        ctx.log('confirm', `Termin geändert: ${e.summary}`)
        return `Geändert: ${formatEventTime(e.start, e.end, tz)} · ${e.summary}`
      }
    },
    {
      name: 'termin_loeschen',
      short: 'kalender',
      description: 'Löscht einen Termin. ID aus termine_anzeigen. Der Nutzer bestätigt vorher.',
      parameters: {
        type: 'object',
        properties: { id: { type: 'string', description: 'ID des Termins (genau wie in termine_anzeigen)' }, kalender: { type: 'string', description: 'Kalender-ID, falls nicht Hauptkalender' }, konto: KONTO_SCHREIBEN },
        required: ['id']
      },
      label: (a) => `Termin ${String(a.id ?? '')}`,
      async run(args, ctx) {
        const { account, id } = g.split(str(args, 'id'), str(args, 'konto', false))
        const api = g.api(account)
        const url = `${BASE}/calendars/${encodeURIComponent(calId(args))}/events/${encodeURIComponent(id)}`
        const old = await api.request<CalEvent>(url, { signal: ctx.signal })
        const ok = await ctx.confirm({
          tool: 'kalender',
          title: 'Termin löschen?',
          detail: describe(old, tz),
          note: old.attendees?.length ? 'Die Gäste bekommen eine Absage.' : undefined
        })
        if (!ok) throw new ToolDenied('Der Nutzer möchte den Termin behalten.')
        await api.request(url, { method: 'DELETE', query: { sendUpdates: old.attendees?.length ? 'all' : 'none' }, signal: ctx.signal })
        ctx.log('confirm', `Termin gelöscht: ${old.summary}`)
        return `Gelöscht: ${old.summary}`
      }
    }
  ]
}

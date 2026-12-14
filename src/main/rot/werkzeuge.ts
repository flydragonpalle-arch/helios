// Tresor-Werkzeuge (Stufe Rot). Die KI sieht nur Namen und Feldbezeichnungen, nie die Werte.

import type { TresorField, TresorShownField } from '../../shared/types'
import { str, type ToolDef } from '../werkzeuge/types'
import { rotFreigabe, type RotDeps } from './freigabe'

const GEHEIM = /pass|kennw|pin|tan|code|geheim|schlüssel|schluessel|iban|karte|cvc|cvv|puk|token|key/i

/** Feldbezeichnungen aus den Argumenten; Standard: Benutzer + Passwort. */
export function parseFields(raw: unknown): TresorField[] {
  let labels: string[] = []
  if (Array.isArray(raw)) labels = raw.map(String)
  else if (typeof raw === 'string' && raw.trim()) labels = raw.split(/[,;\n]/)
  labels = labels.map((l) => l.replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 40)).filter(Boolean).slice(0, 12)
  if (!labels.length) labels = ['Benutzer', 'Passwort']
  return labels.map((label, i) => ({ key: `f${i}`, label, secret: GEHEIM.test(label) }))
}

export function tresorTools(deps: RotDeps): ToolDef[] {
  const notFound = (name: string) => {
    const names = deps.store.list().map((e) => e.name)
    return new Error(`„${name}“ ist nicht im Tresor.${names.length ? ` Vorhanden: ${names.join(', ')}` : ' Der Tresor ist leer.'}`)
  }
  return [
    {
      name: 'tresor_liste',
      short: 'tresor',
      description: 'Zeigt, welche Einträge im Tresor liegen (nur Namen und Feldbezeichnungen, nie Werte).',
      parameters: { type: 'object', properties: {}, required: [] },
      label: () => 'Einträge',
      async run() {
        if (!deps.store.isSetUp()) return 'Der Tresor ist noch nicht eingerichtet (Einstellungen › Stufe Rot).'
        const l = deps.store.list()
        if (!l.length) return 'Der Tresor ist leer.'
        return l.map((e) => `- ${e.name} (${e.fields.map((f) => f.label).join(', ')})`).join('\n')
      }
    },
    {
      name: 'tresor_zeigen',
      short: 'tresor_zeigen',
      description:
        'Zeigt dem Nutzer einen Tresor-Eintrag (z. B. ein Passwort) in einer roten Box, nach Masterpasswort. Du selbst bekommst den Inhalt nie zu sehen.',
      parameters: { type: 'object', properties: { name: { type: 'string', description: 'Name des Eintrags, z. B. „WLAN Zuhause“' } }, required: ['name'] },
      label: (a) => String(a.name ?? ''),
      async run(args, ctx) {
        const name = str(args, 'name')
        const e = deps.store.find(name)
        if (!e) throw notFound(name)
        const { password } = await rotFreigabe(ctx, deps, {
          tool: 'tresor_zeigen', art: 'tresor', title: `Tresor: ${e.name}`, confirmLabel: 'öffnen',
          detail: `Helios zeigt dir „${e.name}“ (${e.fields.map((f) => f.label).join(', ')}).`, note: 'Die KI sieht den Inhalt nicht.'
        })
        const full = await deps.store.get(e.id, password!)
        const tokens: string[] = []
        const fields: TresorShownField[] = full.fields.map((f) => {
          if (!f.secret) return { key: f.key, label: f.label, secret: false, value: f.value }
          const token = deps.reveal.add(f.value)
          tokens.push(token)
          return { key: f.key, label: f.label, secret: true, token }
        })
        try {
          await ctx.interact({ kind: 'tresor', name: full.name, fields })
        } finally {
          deps.reveal.drop(tokens)
        }
        return `„${full.name}“ wurde dem Nutzer angezeigt. Den Inhalt kennst du nicht: wiederhole ihn nicht und frag nicht danach.`
      }
    },
    {
      name: 'tresor_anlegen',
      short: 'tresor_anlegen',
      description:
        'Legt einen Eintrag im Tresor an oder ändert ihn. Der Nutzer tippt die Werte selbst in die rote Box; du gibst nur Name und Feldbezeichnungen an, nie Werte.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'z. B. „Netflix“ oder „Girokonto Sparkasse“' },
          felder: { type: 'array', items: { type: 'string' }, description: 'Feldbezeichnungen, z. B. ["Benutzer", "Passwort"] oder ["IBAN", "BIC"]. Standard: Benutzer, Passwort' }
        },
        required: ['name']
      },
      label: (a) => String(a.name ?? ''),
      async run(args, ctx) {
        const name = str(args, 'name').replace(/\s+/g, ' ').trim().slice(0, 80)
        const old = deps.store.list().find((e) => e.name.toLowerCase() === name.toLowerCase())
        const fields = args.felder !== undefined || !old ? parseFields(args.felder) : old.fields
        const { password, values } = await rotFreigabe(ctx, deps, {
          tool: 'tresor_anlegen', art: 'tresor', fields, confirmLabel: 'im Tresor speichern',
          title: old ? `Tresor: „${name}“ ändern` : `Tresor: „${name}“ anlegen`,
          detail: `Name:   ${name}\nFelder: ${fields.map((f) => f.label + (f.secret ? ' (geheim)' : '')).join(', ')}`,
          note: 'Tippe die Werte hier ein, nicht in den Chat. Die KI sieht sie nicht.'
        })
        await deps.store.save({ id: old?.id, name, fields: fields.map((f) => ({ ...f, value: values[f.key] ?? '' })) }, password!)
        deps.changed()
        ctx.log('info', `Tresor: „${name}“ ${old ? 'geändert' : 'angelegt'}`)
        return `Im Tresor ${old ? 'geändert' : 'gespeichert'}: „${name}“ (${fields.map((f) => f.label).join(', ')}). Die Werte kennst du nicht.`
      }
    },
    {
      name: 'tresor_loeschen',
      short: 'tresor_loeschen',
      description: 'Löscht einen Eintrag aus dem Tresor (nach Masterpasswort).',
      parameters: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] },
      label: (a) => String(a.name ?? ''),
      async run(args, ctx) {
        const name = str(args, 'name')
        const e = deps.store.find(name)
        if (!e) throw notFound(name)
        const { password } = await rotFreigabe(ctx, deps, {
          tool: 'tresor_loeschen', art: 'tresor', title: `Tresor: „${e.name}“ löschen`, confirmLabel: 'endgültig löschen',
          detail: `„${e.name}“ wird endgültig aus dem Tresor gelöscht.`
        })
        await deps.store.remove(e.id, password!)
        deps.changed()
        ctx.log('info', `Tresor: „${e.name}“ gelöscht`)
        return `„${e.name}“ wurde aus dem Tresor gelöscht.`
      }
    }
  ]
}

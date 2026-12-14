// Werkzeuge zum Anlegen und Verwalten von Automatisierungen (Gelb: anlegen, ändern, löschen mit [j]).

import type { Routine } from '../../shared/types'
import { str, ToolDenied, type ToolDef } from '../werkzeuge/types'
import { nextRun, type AutoStore } from './routinen'
import { parseTage, parseUhrzeit, tageText } from './zeitplan'

export interface AutoDeps {
  store: AutoStore
  projectId: string
  now: () => Date
  changed(list: Routine[]): void
}

const fmtNext = (r: Routine, now: Date) => {
  const n = nextRun(r, now)
  return n ? n.toLocaleString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : '–'
}

export function describe(r: Routine, now: Date): string {
  return `- ${r.name}: ${tageText(r.tage)} um ${r.uhrzeit}${r.aktiv ? '' : ' (pausiert)'} · nächster Lauf ${fmtNext(r, now)} · Auftrag: ${r.auftrag}`
}

export function autoTools(d: AutoDeps): ToolDef[] {
  const changed = () => d.changed(d.store.list())
  const mustFind = (name: string) => {
    const r = d.store.find(name)
    if (!r) throw new Error(`Keine Automatisierung „${name}“. Vorhanden: ${d.store.list().map((x) => x.name).join(', ') || 'keine'}`)
    return r
  }
  return [
    {
      name: 'automatisierung_liste',
      short: 'automatisierung',
      description: 'Zeigt alle Automatisierungen (wiederkehrende Aufgaben) mit Zeitplan und nächstem Lauf.',
      parameters: { type: 'object', properties: {}, required: [] },
      label: () => 'Liste',
      async run() {
        const l = d.store.list()
        return l.length ? l.map((r) => describe(r, d.now())).join('\n') : 'Noch keine Automatisierungen.'
      }
    },
    {
      name: 'automatisierung_anlegen',
      short: 'automatisierung',
      description:
        'Legt eine wiederkehrende Aufgabe an, z. B. ein Morgenbriefing. Läuft nur, solange Helios offen ist (Verpasstes holt er beim Start nach), darf dabei nur lesen und recherchieren. Der Nutzer bestätigt mit [j].',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'kurz, z. B. „Morgenbriefing“' },
          auftrag: { type: 'string', description: 'Was Helios jedes Mal tun soll, vollständig und eigenständig verständlich' },
          tage: { type: 'string', description: 'z. B. „täglich“, „Mo-Fr“, „Sa, So“, „Fr“' },
          uhrzeit: { type: 'string', description: 'HH:MM' }
        },
        required: ['name', 'auftrag', 'tage', 'uhrzeit']
      },
      label: (a) => String(a.name ?? ''),
      async run(args, ctx) {
        const tage = parseTage(args.tage)
        const uhrzeit = parseUhrzeit(args.uhrzeit)
        const name = str(args, 'name')
        const auftrag = str(args, 'auftrag')
        const ok = await ctx.confirm({
          tool: 'automatisierung_anlegen',
          title: 'Neue Automatisierung',
          detail: [
            `Name:     ${name}`,
            `Wann:     ${tageText(tage)} um ${uhrzeit}  (nur wenn Helios offen ist, sonst beim nächsten Start)`,
            `Auftrag:  ${auftrag}`,
            'Darf:     nur lesen und recherchieren (Grün). Senden, Ändern, Handeln: nie automatisch.',
            `Ergebnis: Mac-Mitteilung + Agent/Automatisierung/${name}/`
          ].join('\n')
        })
        if (!ok) throw new ToolDenied('Vom Nutzer abgelehnt.')
        const r = await d.store.add({ name, auftrag, tage, uhrzeit, projectId: d.projectId })
        changed()
        ctx.log('info', `Automatisierung „${r.name}“ angelegt: ${tageText(r.tage)} um ${r.uhrzeit}`)
        return `Angelegt: ${describe(r, d.now())}`
      }
    },
    {
      name: 'automatisierung_aendern',
      short: 'automatisierung',
      description: 'Ändert eine Automatisierung: pausieren/fortsetzen, Zeitplan oder Auftrag. Der Nutzer bestätigt mit [j].',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          aktiv: { type: 'boolean', description: 'false = pausieren' },
          tage: { type: 'string' },
          uhrzeit: { type: 'string' },
          auftrag: { type: 'string' }
        },
        required: ['name']
      },
      label: (a) => String(a.name ?? ''),
      async run(args, ctx) {
        const r = mustFind(str(args, 'name'))
        const patch: Partial<Routine> = {}
        if (typeof args.aktiv === 'boolean') patch.aktiv = args.aktiv
        if (args.tage !== undefined && args.tage !== '') patch.tage = parseTage(args.tage)
        if (args.uhrzeit !== undefined && args.uhrzeit !== '') patch.uhrzeit = parseUhrzeit(args.uhrzeit)
        if (typeof args.auftrag === 'string' && args.auftrag.trim()) patch.auftrag = args.auftrag.trim().slice(0, 2000)
        if (!Object.keys(patch).length) throw new Error('Keine Änderung angegeben')
        const after = { ...r, ...patch }
        const ok = await ctx.confirm({ tool: 'automatisierung_aendern', title: `Automatisierung „${r.name}“ ändern`, detail: `vorher: ${describe(r, d.now()).slice(2)}\nnachher: ${describe(after, d.now()).slice(2)}` })
        if (!ok) throw new ToolDenied('Vom Nutzer abgelehnt.')
        const saved = await d.store.update(r.id, patch)
        changed()
        ctx.log('info', `Automatisierung „${r.name}“ geändert`)
        return `Geändert: ${describe(saved, d.now())}`
      }
    },
    {
      name: 'automatisierung_loeschen',
      short: 'automatisierung',
      description: 'Löscht eine Automatisierung. Der Nutzer bestätigt mit [j]. Bisherige Ergebnisse in Obsidian bleiben.',
      parameters: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] },
      label: (a) => String(a.name ?? ''),
      async run(args, ctx) {
        const r = mustFind(str(args, 'name'))
        const ok = await ctx.confirm({ tool: 'automatisierung_loeschen', title: `Automatisierung „${r.name}“ löschen`, detail: describe(r, d.now()).slice(2) })
        if (!ok) throw new ToolDenied('Vom Nutzer abgelehnt.')
        await d.store.remove(r.id)
        changed()
        ctx.log('info', `Automatisierung „${r.name}“ gelöscht`)
        return `Gelöscht: ${r.name}. Bisherige Ergebnisse in Obsidian bleiben.`
      }
    }
  ]
}

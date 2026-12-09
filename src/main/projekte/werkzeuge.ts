// Werkzeuge für Projekte (alle Stufe Grün: sie schreiben nur in Agent/Projekte/).

import type { Project } from '../../shared/types'
import type { ToolDef } from '../werkzeuge'
import { list, num, str } from '../werkzeuge/types'
import type { ProjectFiles } from './projekte'
import { DATE_RE, daysUntil, isoDay } from './projektdatei'

export interface ProjectToolEnv {
  files: ProjectFiles
  projects(): Project[]
  /** Projekt des aktuellen Chats */
  currentId: string
  addProject(name: string): Promise<Project>
  changed(projectId: string): void
  now(): Date
}

const PROJECT_PARAM = { type: 'string' as const, description: 'Name des Projekts. Weglassen = Projekt des aktuellen Chats.' }

function pick(env: ProjectToolEnv, args: Record<string, unknown>): Project {
  const name = str(args, 'projekt', false).trim().toLowerCase()
  const all = env.projects()
  const p = name ? all.find((x) => x.name.toLowerCase() === name) : all.find((x) => x.id === env.currentId)
  if (!p) throw new Error(`Projekt „${String(args.projekt)}“ gibt es nicht. Vorhanden: ${all.map((x) => x.name).join(', ')}`)
  return p
}

function date(v: unknown, what: string): string | undefined {
  if (v === undefined || v === null || v === '') return undefined
  const s = String(v).trim()
  if (!DATE_RE.test(s)) throw new Error(`${what} „${s}“ bitte als JJJJ-MM-TT angeben`)
  return s
}

export async function describeProject(env: ProjectToolEnv, p: Project): Promise<string> {
  const info = await env.files.info(p)
  const today = env.now()
  const lines = [`Projekt: ${p.name}`, `Ziel: ${info.goal || '(noch keins)'}`]
  if (info.due) lines.push(`Termin: ${info.due} (${relDays(daysUntil(info.due, today))})`)
  const open = info.tasks.filter((t) => !t.done).length
  lines.push('', `Aufgaben (${info.tasks.length - open} von ${info.tasks.length} erledigt):`)
  for (const t of info.tasks) lines.push(`${t.nr}. [${t.done ? 'x' : ' '}] ${t.text}${t.due ? ` · fällig ${t.due}` : ''}`)
  if (!info.tasks.length) lines.push('(keine)')
  if (info.files.length) lines.push('', `Weitere Notizen im Projektordner: ${info.files.join(', ')}`)
  lines.push('', `Notiz: ${info.notePath}`)
  return lines.join('\n')
}

export function relDays(d: number): string {
  if (d === 0) return 'heute'
  if (d === 1) return 'morgen'
  if (d > 0) return `in ${d} Tagen`
  return d === -1 ? 'seit gestern vorbei' : `seit ${-d} Tagen vorbei`
}

export function projectTools(env: ProjectToolEnv): ToolDef[] {
  return [
    {
      name: 'projekt_anzeigen',
      short: 'projekt',
      description: 'Zeigt Ziel, Termin und Aufgaben (mit Nummern) eines Projekts.',
      parameters: { type: 'object', properties: { projekt: PROJECT_PARAM }, required: [] },
      label: (a) => `${String(a.projekt ?? '') || 'aktuelles Projekt'} ansehen`,
      run: async (args) => describeProject(env, pick(env, args))
    },
    {
      name: 'projekt_anlegen',
      short: 'projekt',
      description: 'Legt ein neues Projekt an (Ordner in Agent/Projekte/), optional mit Ziel und Termin.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Kurzer Projektname' },
          ziel: { type: 'string', description: 'Was am Ende erreicht sein soll' },
          termin: { type: 'string', description: 'Termin als JJJJ-MM-TT' }
        },
        required: ['name']
      },
      label: (a) => `${String(a.name ?? '')} anlegen`,
      async run(args) {
        const termin = date(args.termin, 'Termin')
        const name = str(args, 'name')
        const existing = env.projects().find((x) => x.name.toLowerCase() === name.trim().toLowerCase())
        const p = existing ?? (await env.addProject(name))
        const ziel = str(args, 'ziel', false)
        if (ziel || termin) await env.files.setGoal(p.name, ziel || undefined, termin)
        env.changed(p.id)
        return `${existing ? 'Projekt gab es schon' : 'Projekt angelegt'}: ${p.name}\n\n${await describeProject(env, p)}`
      }
    },
    {
      name: 'projekt_ziel_setzen',
      short: 'projekt',
      description: 'Setzt oder ändert Ziel und/oder Termin eines Projekts.',
      parameters: {
        type: 'object',
        properties: {
          projekt: PROJECT_PARAM,
          ziel: { type: 'string', description: 'Neues Ziel' },
          termin: { type: 'string', description: 'Neuer Termin als JJJJ-MM-TT, leer lassen = unverändert' }
        },
        required: []
      },
      label: (a) => `Ziel: ${String(a.ziel ?? a.termin ?? '')}`,
      async run(args) {
        const p = pick(env, args)
        const ziel = str(args, 'ziel', false)
        const termin = date(args.termin, 'Termin')
        if (!ziel && !termin) throw new Error('Gib ein Ziel oder einen Termin an')
        await env.files.setGoal(p.name, ziel || undefined, termin)
        env.changed(p.id)
        return `Gespeichert für ${p.name}.${ziel ? ` Ziel: ${ziel}.` : ''}${termin ? ` Termin: ${termin}.` : ''}`
      }
    },
    {
      name: 'aufgaben_hinzufuegen',
      short: 'projekt',
      description:
        'Fügt einem Projekt Aufgaben hinzu, jede optional mit Fälligkeitsdatum. Für Lernpläne: eine Aufgabe pro Lerneinheit mit Datum.',
      parameters: {
        type: 'object',
        properties: {
          projekt: PROJECT_PARAM,
          aufgaben: {
            type: 'array',
            description: 'Die neuen Aufgaben',
            items: {
              type: 'object',
              properties: {
                text: { type: 'string', description: 'Was zu tun ist' },
                faellig: { type: 'string', description: 'Fällig am, JJJJ-MM-TT' }
              },
              required: ['text']
            }
          }
        },
        required: ['aufgaben']
      },
      label: (a) => {
        const n = Array.isArray(a.aufgaben) ? a.aufgaben.length : 0
        return `${n} ${n === 1 ? 'Aufgabe' : 'Aufgaben'}${a.projekt ? ` → ${String(a.projekt)}` : ''}`
      },
      async run(args) {
        const p = pick(env, args)
        const tasks = list(args, 'aufgaben').slice(0, 60).map((x) => ({ text: String(x.text ?? ''), due: date(x.faellig, 'Fälligkeit') }))
        await env.files.addTasks(p.name, tasks)
        env.changed(p.id)
        return `${tasks.length} ${tasks.length === 1 ? 'Aufgabe' : 'Aufgaben'} zu ${p.name} hinzugefügt.\n\n${await describeProject(env, p)}`
      }
    },
    {
      name: 'aufgabe_erledigt',
      short: 'projekt',
      description: 'Hakt eine Projektaufgabe ab (oder öffnet sie wieder). Nummern liefert projekt_anzeigen.',
      parameters: {
        type: 'object',
        properties: {
          projekt: PROJECT_PARAM,
          nummer: { type: 'integer', description: 'Nummer der Aufgabe' },
          erledigt: { type: 'boolean', description: 'false = wieder öffnen; Standard true' }
        },
        required: ['nummer']
      },
      label: (a) => `Aufgabe ${String(a.nummer ?? '')} ${a.erledigt === false ? 'wieder offen' : 'erledigt'}`,
      async run(args) {
        const p = pick(env, args)
        const done = !(args.erledigt === false || args.erledigt === 'false')
        const t = await env.files.setTaskDone(p.name, num(args, 'nummer') as number, done)
        env.changed(p.id)
        return `${done ? 'Erledigt' : 'Wieder offen'}: ${t.nr}. ${t.text}`
      }
    }
  ]
}

/** Kurzfassung für den System-Prompt: Ziel, Termin und offene Aufgaben des aktuellen Projekts. */
export async function projectBrief(files: ProjectFiles, p: Project, now: Date): Promise<string> {
  const info = await files.info(p)
  if (!info.vaultReady || (!info.goal && !info.due && !info.tasks.length)) return ''
  const lines: string[] = []
  if (info.goal) lines.push(`Ziel: ${info.goal}`)
  if (info.due) lines.push(`Termin: ${info.due} (${relDays(daysUntil(info.due, now))})`)
  const open = info.tasks.filter((t) => !t.done)
  if (info.tasks.length) lines.push(`Aufgaben: ${info.tasks.length - open.length} von ${info.tasks.length} erledigt.`)
  const today = isoDay(now)
  for (const t of open.slice(0, 12)) lines.push(`${t.nr}. ${t.text}${t.due ? ` · fällig ${t.due}${t.due < today ? ' (überfällig)' : ''}` : ''}`)
  if (open.length > 12) lines.push(`… und ${open.length - 12} weitere offene`)
  return lines.join('\n')
}

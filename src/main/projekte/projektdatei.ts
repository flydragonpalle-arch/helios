// Liest und ändert die Projektnotiz Agent/Projekte/<Name>/<Name>.md.
// Alles außer Ziel, Termin und Aufgaben bleibt Zeichen für Zeichen erhalten,
// damit du die Notiz in Obsidian frei weiterschreiben kannst.
//
// Format:
//   ---
//   typ: helios-projekt
//   ziel: "Mathe-Abi mit mindestens 12 Punkten"
//   termin: 2027-04-20
//   ---
//   # Name
//   (freier Text)
//   ## Aufgaben
//   - [ ] Analysis wiederholen · fällig 2026-12-20
//   - [x] Formelsammlung besorgen

import type { ProjectTask } from '../../shared/types'

export const TASK_HEADING = '## Aufgaben'
const TASK_RE = /^(\s*)- \[( |x|X)\] (.*)$/
const DUE_RE = /\s*·\s*fällig\s+(\d{4}-\d{2}-\d{2})\s*$/
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export interface ProjectNote {
  goal: string
  due?: string
  tasks: ProjectTask[]
}

interface Split {
  fm: string[] | null
  body: string[]
}

function split(text: string): Split {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  if (lines[0] === '---') {
    const end = lines.indexOf('---', 1)
    if (end > 0) return { fm: lines.slice(1, end), body: lines.slice(end + 1) }
  }
  return { fm: null, body: lines }
}

function join(s: Split): string {
  return (s.fm ? ['---', ...s.fm, '---', ...s.body] : s.body).join('\n')
}

function fmValue(fm: string[] | null, key: string): string {
  const line = fm?.find((l) => l.startsWith(`${key}:`))
  if (!line) return ''
  const raw = line.slice(key.length + 1).trim()
  if (raw.startsWith('"')) {
    try {
      return String(JSON.parse(raw))
    } catch {
      return raw.replace(/^"|"$/g, '')
    }
  }
  return raw
}

function setFm(s: Split, key: string, value: string | null): void {
  if (!s.fm) s.fm = ['typ: helios-projekt']
  if (!s.fm.some((l) => l.startsWith('typ:'))) s.fm.unshift('typ: helios-projekt')
  const i = s.fm.findIndex((l) => l.startsWith(`${key}:`))
  if (value === null) {
    if (i >= 0) s.fm.splice(i, 1)
    return
  }
  const line = `${key}: ${key === 'termin' ? value : JSON.stringify(value)}`
  if (i >= 0) s.fm[i] = line
  else s.fm.push(line)
}

/** Bereich der Aufgabenliste im Text: [Start, Ende) der Zeilen nach der Überschrift. */
function taskRange(body: string[]): [number, number] | null {
  const h = body.findIndex((l) => l.trim() === TASK_HEADING)
  if (h < 0) return null
  let end = body.length
  for (let i = h + 1; i < body.length; i++) {
    if (/^#{1,2} /.test(body[i])) {
      end = i
      break
    }
  }
  return [h + 1, end]
}

function taskLines(body: string[]): { index: number; task: ProjectTask }[] {
  const r = taskRange(body)
  if (!r) return []
  const out: { index: number; task: ProjectTask }[] = []
  for (let i = r[0]; i < r[1]; i++) {
    const m = TASK_RE.exec(body[i])
    if (!m || m[1].length > 0) continue // eingerückte Unterpunkte zählen nicht
    let text = m[3]
    const d = DUE_RE.exec(text)
    let due: string | undefined
    if (d) {
      due = d[1]
      text = text.slice(0, d.index)
    }
    out.push({ index: i, task: { nr: out.length + 1, text: text.trim(), done: m[2] !== ' ', due } })
  }
  return out
}

export function parseProjectNote(text: string): ProjectNote {
  const s = split(text)
  const due = fmValue(s.fm, 'termin')
  return {
    goal: fmValue(s.fm, 'ziel'),
    due: DATE_RE.test(due) ? due : undefined,
    tasks: taskLines(s.body).map((t) => t.task)
  }
}

export function newProjectNote(name: string): string {
  return [
    '---',
    'typ: helios-projekt',
    'ziel: ""',
    '---',
    `# ${name}`,
    '',
    'Projektnotiz von Helios. Ziel und Termin stehen oben in den Eigenschaften, die Aufgaben darunter. Alles andere hier kannst du frei schreiben.',
    '',
    TASK_HEADING,
    ''
  ].join('\n')
}

export function setGoal(text: string, goal: string | undefined, due: string | null | undefined): string {
  const s = split(text)
  if (goal !== undefined) setFm(s, 'ziel', clean(goal))
  if (due !== undefined) {
    if (due !== null && !DATE_RE.test(due)) throw new Error('Termin bitte als JJJJ-MM-TT angeben')
    setFm(s, 'termin', due)
  }
  return join(s)
}

function taskLine(text: string, due?: string): string {
  if (due && !DATE_RE.test(due)) throw new Error(`Fälligkeit „${due}“ bitte als JJJJ-MM-TT angeben`)
  return `- [ ] ${clean(text)}${due ? ` · fällig ${due}` : ''}`
}

export function addTasks(text: string, tasks: { text: string; due?: string }[]): string {
  const s = split(text)
  const lines = tasks.filter((t) => clean(t.text)).map((t) => taskLine(t.text, t.due))
  if (!lines.length) throw new Error('Keine Aufgabe angegeben')
  const r = taskRange(s.body)
  if (!r) {
    while (s.body.length && s.body[s.body.length - 1].trim() === '') s.body.pop()
    s.body.push('', TASK_HEADING, ...lines, '')
    return join(s)
  }
  // nach der letzten Aufgabe (oder direkt unter der Überschrift) einfügen
  const existing = taskLines(s.body)
  const at = existing.length ? existing[existing.length - 1].index + 1 : r[0]
  s.body.splice(at, 0, ...lines)
  return join(s)
}

export function setTaskDone(text: string, nr: number, done: boolean): { text: string; task: ProjectTask } {
  const s = split(text)
  const hit = taskLines(s.body).find((t) => t.task.nr === nr)
  if (!hit) throw new Error(`Aufgabe ${nr} gibt es nicht`)
  s.body[hit.index] = s.body[hit.index].replace(/- \[( |x|X)\]/, done ? '- [x]' : '- [ ]')
  return { text: join(s), task: { ...hit.task, done } }
}

function clean(s: string): string {
  return s.replace(/\s+/g, ' ').trim().slice(0, 300)
}

/** Tage bis zu einem Datum (negativ = vorbei). */
export function daysUntil(date: string, today: Date): number {
  const [y, m, d] = date.split('-').map(Number)
  const a = Date.UTC(y, m - 1, d)
  const b = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())
  return Math.round((a - b) / 86_400_000)
}

export function isoDay(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

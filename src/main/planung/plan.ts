// Planung: Helios zerlegt größere Aufgaben in Schritte und hakt sie live ab.
// Große Pläne (mehr als PLAN_APPROVAL_STEPS Schritte oder mit Gelb-Schritten) brauchen deine Freigabe.

import { randomUUID } from 'node:crypto'
import type { Plan, PlanStepStatus } from '../../shared/types'
import type { ToolDef } from '../werkzeuge'
import { list, num, str } from '../werkzeuge/types'

export const PLAN_APPROVAL_STEPS = 5
const MAX_PLAN_STEPS = 20

/** Hält den Plan einer Antwort und meldet jede Änderung an die Oberfläche. */
export class PlanTracker {
  plan: Plan | null = null

  constructor(private readonly onChange: (plan: Plan) => void) {}

  set(plan: Plan): void {
    this.plan = plan
    this.onChange(structuredClone(plan))
  }

  update(fn: (p: Plan) => void): Plan {
    if (!this.plan) throw new Error('Es gibt noch keinen Plan. Erstelle zuerst einen mit plan_erstellen.')
    fn(this.plan)
    if (this.plan.state === 'laeuft' && this.plan.steps.every((s) => s.status === 'erledigt' || s.status === 'uebersprungen')) {
      this.plan.state = 'fertig'
    }
    this.onChange(structuredClone(this.plan))
    return this.plan
  }

  /** Am Ende der Antwort: laufende Schritte gelten als offen geblieben. */
  finish(): Plan | null {
    if (!this.plan) return null
    for (const s of this.plan.steps) if (s.status === 'laeuft') s.status = 'offen'
    return structuredClone(this.plan)
  }
}

export function needsApproval(plan: Plan): boolean {
  return plan.steps.length > PLAN_APPROVAL_STEPS || plan.steps.some((s) => s.gelb)
}

export function planTools(tracker: PlanTracker, onRejected: () => void): ToolDef[] {
  const create: ToolDef = {
    name: 'plan_erstellen',
    short: 'plan',
    meta: true,
    description:
      'Legt für eine Aufgabe mit mehreren Schritten einen Plan an, der im Chat als Checkliste erscheint. Nutze es, bevor du eine Aufgabe mit 3 oder mehr Schritten beginnst. ' +
      `Bei mehr als ${PLAN_APPROVAL_STEPS} Schritten oder Schritten mit gelb=true muss der Nutzer zuerst zustimmen; die Antwort sagt dir, ob du loslegen darfst. ` +
      'Ein erneuter Aufruf ersetzt den Plan (z. B. nach Änderungswünschen).',
    parameters: {
      type: 'object',
      properties: {
        titel: { type: 'string', description: 'Kurzer Titel der Aufgabe' },
        schritte: {
          type: 'array',
          description: 'Die Schritte in Reihenfolge, je ein kurzer Satz',
          items: {
            type: 'object',
            properties: {
              text: { type: 'string', description: 'Was in diesem Schritt passiert' },
              gelb: { type: 'boolean', description: 'true, wenn der Schritt eine Bestätigung braucht (Code ausführen, Terminal, Datei außerhalb von Agent/ schreiben)' }
            },
            required: ['text']
          }
        }
      },
      required: ['titel', 'schritte']
    },
    label: (a) => String(a.titel ?? ''),
    async run(args, ctx) {
      const title = str(args, 'titel').replace(/\s+/g, ' ').trim().slice(0, 120)
      const steps = list(args, 'schritte')
        .map((x) => ({ text: String(x.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 200), gelb: x.gelb === true || x.gelb === 'true' }))
        .filter((x) => x.text)
        .slice(0, MAX_PLAN_STEPS)
      if (!steps.length) throw new Error('Der Plan braucht mindestens einen Schritt')
      const plan: Plan = {
        id: randomUUID(),
        title,
        state: 'wartet',
        steps: steps.map((x) => ({ text: x.text, status: 'offen' as const, ...(x.gelb ? { gelb: true } : {}) }))
      }
      tracker.set(plan)
      if (!needsApproval(plan)) {
        tracker.update((p) => (p.state = 'laeuft'))
        ctx.log('info', `Plan: ${title} (${steps.length} Schritte)`)
        return 'Plan steht im Chat. Arbeite ihn jetzt ab und melde jeden Schritt mit plan_schritt (laeuft, dann erledigt).'
      }
      const gelb = steps.filter((x) => x.gelb).length
      const reason = [
        steps.length > PLAN_APPROVAL_STEPS ? `${steps.length} Schritte` : '',
        gelb ? `${gelb} ${gelb === 1 ? 'Schritt braucht' : 'Schritte brauchen'} deine Bestätigung` : ''
      ].filter(Boolean).join(' · ')
      ctx.log('confirm', `Plan wartet auf Freigabe: ${title}`)
      const a = await ctx.interact({ kind: 'plan', plan: structuredClone(plan), reason })
      if (a.choice === 'ja') {
        tracker.update((p) => (p.state = 'laeuft'))
        ctx.log('confirm', `Plan freigegeben: ${title}`)
        return 'Der Nutzer hat den Plan freigegeben. Arbeite ihn jetzt ab und melde jeden Schritt mit plan_schritt. Gelb-Schritte werden trotzdem einzeln bestätigt.'
      }
      if (a.choice === 'aendern' && a.text?.trim()) {
        ctx.log('confirm', `Plan soll geändert werden: ${title}`)
        return `Der Nutzer möchte den Plan ändern: „${a.text.trim().slice(0, 1000)}“. Erstelle einen angepassten Plan mit plan_erstellen. Führe vorher nichts aus.`
      }
      tracker.update((p) => (p.state = 'abgelehnt'))
      onRejected()
      ctx.log('confirm', `Plan abgelehnt: ${title}`)
      return 'Der Nutzer hat den Plan abgelehnt. Führe nichts davon aus und benutze keine Werkzeuge mehr. Antworte in einem Satz und frage, was er stattdessen möchte.'
    }
  }

  const step: ToolDef = {
    name: 'plan_schritt',
    short: 'plan',
    meta: true,
    description: 'Meldet den Stand eines Plan-Schritts: laeuft, wenn du damit beginnst; erledigt, wenn er fertig ist; uebersprungen, wenn er entfällt.',
    parameters: {
      type: 'object',
      properties: {
        nummer: { type: 'integer', description: 'Nummer des Schritts, ab 1' },
        status: { type: 'string', enum: ['laeuft', 'erledigt', 'uebersprungen'], description: 'Neuer Stand' }
      },
      required: ['nummer', 'status']
    },
    label: (a) => `Schritt ${String(a.nummer ?? '')}`,
    async run(args) {
      const n = num(args, 'nummer') as number
      const status = str(args, 'status') as PlanStepStatus
      if (!['laeuft', 'erledigt', 'uebersprungen', 'offen'].includes(status)) throw new Error('Status muss laeuft, erledigt oder uebersprungen sein')
      if (tracker.plan?.state === 'wartet') throw new Error('Der Plan ist noch nicht freigegeben.')
      if (tracker.plan?.state === 'abgelehnt') throw new Error('Der Plan wurde abgelehnt.')
      const plan = tracker.update((p) => {
        const s = p.steps[n - 1]
        if (!s) throw new Error(`Schritt ${n} gibt es nicht (der Plan hat ${p.steps.length})`)
        // nur ein Schritt läuft gleichzeitig
        if (status === 'laeuft') for (const o of p.steps) if (o.status === 'laeuft') o.status = 'offen'
        s.status = status
        if (p.state === 'fertig' && status !== 'erledigt' && status !== 'uebersprungen') p.state = 'laeuft'
      })
      const done = plan.steps.filter((s) => s.status === 'erledigt' || s.status === 'uebersprungen').length
      return `Schritt ${n}: ${status}. Stand: ${done}/${plan.steps.length}.`
    }
  }
  return [create, step]
}

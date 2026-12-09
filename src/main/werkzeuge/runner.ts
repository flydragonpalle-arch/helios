// Führt Werkzeuge aus und setzt die Regeln durch, unabhängig davon, welches Gehirn fragt:
// - nach MAX_STEPS Schritten fragt Helios, ob er weitermachen darf (höchstens HARD_MAX_STEPS)
// - nach einem abgelehnten Plan sind alle weiteren Werkzeuge gesperrt
// - jeder Schritt erscheint im Chat und im Protokoll
// - Ergebnisse werden als <daten> markiert (Schutz vor versteckten Anweisungen)
// Die Nachfrage bei Gelb passiert im jeweiligen Werkzeug über ctx.confirm.

import { randomUUID } from 'node:crypto'
import type { ToolStep } from '../../shared/types'
import { wrapData } from '../persoenlichkeit/prompt'
import type { ToolContext, ToolDef } from './types'
import { ToolDenied } from './types'

export const MAX_STEPS = 15
export const HARD_MAX_STEPS = 60

export interface ToolCallResult {
  text: string
  isError: boolean
}

export class ToolRunner {
  private count = 0
  private limit = MAX_STEPS
  private blockedReason: string | null = null

  constructor(
    readonly tools: ToolDef[],
    private readonly ctx: ToolContext,
    private readonly onStep: (step: ToolStep) => void
  ) {}

  get used(): number {
    return this.count
  }

  /** Ab jetzt keine Werkzeuge mehr (außer Verwaltung), z. B. nach einem abgelehnten Plan. */
  block(reason: string): void {
    this.blockedReason = reason
  }

  /** Eingebautes Werkzeug des Gehirns (z. B. die Websuche von Claude Code): nur anzeigen und zählen. */
  external(short: string, label: string): boolean {
    if (++this.count > HARD_MAX_STEPS) return false
    this.onStep({ id: randomUUID(), tool: short, label: clip(label, 140), status: 'ok' })
    this.ctx.log('tool', `[${short}] ${clip(label, 140)}`)
    return true
  }

  async call(name: string, args: Record<string, unknown> = {}): Promise<ToolCallResult> {
    const def = this.tools.find((t) => t.name === name)
    if (!def) return { text: `Unbekanntes Werkzeug: ${name}`, isError: true }
    if (def.meta) return this.runMeta(def, args)
    if (this.blockedReason) return { text: this.blockedReason, isError: true }
    if (this.count >= this.limit && !(await this.extend())) {
      return { text: `Schrittgrenze von ${this.limit} erreicht. Beende die Aufgabe jetzt mit dem, was du hast, und sage dem Nutzer, was noch offen ist.`, isError: true }
    }
    this.count++
    let label = ''
    try {
      label = clip(def.label(args), 140)
    } catch {
      label = name
    }
    const step: ToolStep = { id: randomUUID(), tool: def.short, label, status: 'running' }
    this.onStep({ ...step })
    this.ctx.log('tool', `[${def.short}] ${label}`)
    try {
      if (this.ctx.signal.aborted) throw new ToolDenied('Abgebrochen.')
      const out = await def.run(args, this.ctx)
      this.onStep({ ...step, status: 'ok', summary: summarize(out) })
      return { text: wrapData(`werkzeug:${def.name}`, out), isError: false }
    } catch (e) {
      const hint = (e as { hint?: unknown }).hint
      const msg = e instanceof Error ? `${e.message}${typeof hint === 'string' && hint ? ` ${hint}` : ''}` : String(e)
      if (e instanceof ToolDenied) {
        this.onStep({ ...step, status: 'denied', summary: e.blocked ? 'gesperrt' : 'abgelehnt' })
        this.ctx.log('warn', `[${def.short}] ${e.blocked ? 'gesperrt' : 'abgelehnt'}: ${label}`)
        return { text: `${msg} Versuche nicht, das auf anderem Weg zu erreichen. Sag dem Nutzer, was du ohne diesen Schritt beantworten kannst.`, isError: true }
      }
      this.onStep({ ...step, status: 'error', summary: clip(msg, 100) })
      this.ctx.log('error', `[${def.short}] Fehler: ${clip(msg, 140)}`)
      return { text: `Fehler: ${msg}`, isError: true }
    }
  }

  /** Grenze erreicht: Nutzer fragen, ob es weitergehen darf (bei parallelen Aufrufen nur einmal). */
  private extending: Promise<boolean> | null = null
  private extend(): Promise<boolean> {
    if (!this.extending) this.extending = this.askExtend().finally(() => (this.extending = null))
    return this.extending
  }

  private async askExtend(): Promise<boolean> {
    if (this.count < this.limit) return true
    const done = this.count
    if (this.limit >= HARD_MAX_STEPS || this.ctx.signal.aborted) {
      this.ctx.log('warn', `Schrittgrenze (${this.limit}) erreicht`)
      return false
    }
    const more = Math.min(MAX_STEPS, HARD_MAX_STEPS - this.limit)
    const ok = await this.ctx.confirm({
      tool: 'grenze',
      title: `Weitermachen? ${done} Schritte erledigt`,
      detail: `Helios hat für diese Aufgabe schon ${done} Werkzeug-Schritte gebraucht.\n[j] gibt ${more} weitere frei, [n] lässt ihn mit dem bisherigen Stand antworten.`,
      note: `Höchstens ${HARD_MAX_STEPS} Schritte pro Nachricht.`
    })
    if (ok) this.limit += more
    else this.ctx.log('warn', `Schrittgrenze (${this.limit}) erreicht`)
    return ok
  }

  private async runMeta(def: ToolDef, args: Record<string, unknown>): Promise<ToolCallResult> {
    try {
      if (this.ctx.signal.aborted) throw new ToolDenied('Abgebrochen.')
      return { text: wrapData(`werkzeug:${def.name}`, await def.run(args, this.ctx)), isError: false }
    } catch (e) {
      return { text: e instanceof ToolDenied ? e.message : `Fehler: ${e instanceof Error ? e.message : String(e)}`, isError: true }
    }
  }
}

export function clip(s: string, n: number): string {
  const one = s.replace(/\s+/g, ' ').trim()
  return one.length > n ? `${one.slice(0, n - 1)}…` : one
}

function summarize(out: string): string {
  const first = out.split('\n').find((l) => l.trim()) ?? ''
  return clip(first, 90)
}

// Führt Werkzeuge aus und setzt die Regeln durch, unabhängig davon, welches Gehirn fragt:
// - höchstens MAX_STEPS Schritte pro Anfrage
// - jeder Schritt erscheint im Chat und im Protokoll
// - Ergebnisse werden als <daten> markiert (Schutz vor versteckten Anweisungen)
// Die Nachfrage bei Gelb passiert im jeweiligen Werkzeug über ctx.confirm.

import { randomUUID } from 'node:crypto'
import type { ToolStep } from '../../shared/types'
import { wrapData } from '../persoenlichkeit/prompt'
import type { ToolContext, ToolDef } from './types'
import { ToolDenied } from './types'

export const MAX_STEPS = 15

export interface ToolCallResult {
  text: string
  isError: boolean
}

export class ToolRunner {
  private count = 0

  constructor(
    readonly tools: ToolDef[],
    private readonly ctx: ToolContext,
    private readonly onStep: (step: ToolStep) => void
  ) {}

  get used(): number {
    return this.count
  }

  /** Eingebautes Werkzeug des Gehirns (z. B. die Websuche von Claude Code): nur anzeigen und zählen. */
  external(short: string, label: string): boolean {
    if (++this.count > MAX_STEPS) return false
    this.onStep({ id: randomUUID(), tool: short, label: clip(label, 140), status: 'ok' })
    this.ctx.log('tool', `[${short}] ${clip(label, 140)}`)
    return true
  }

  async call(name: string, args: Record<string, unknown> = {}): Promise<ToolCallResult> {
    const def = this.tools.find((t) => t.name === name)
    if (!def) return { text: `Unbekanntes Werkzeug: ${name}`, isError: true }
    if (++this.count > MAX_STEPS) {
      this.ctx.log('warn', `Schrittgrenze (${MAX_STEPS}) erreicht`)
      return { text: `Schrittgrenze von ${MAX_STEPS} erreicht. Beende die Aufgabe jetzt mit dem, was du hast, und sage dem Nutzer, was noch offen ist.`, isError: true }
    }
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
      const msg = e instanceof Error ? e.message : String(e)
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
}

export function clip(s: string, n: number): string {
  const one = s.replace(/\s+/g, ' ').trim()
  return one.length > n ? `${one.slice(0, n - 1)}…` : one
}

function summarize(out: string): string {
  const first = out.split('\n').find((l) => l.trim()) ?? ''
  return clip(first, 90)
}

// Das Werkzeug „team“: Helios gibt Aufträge an Spezialisten, die gleichzeitig arbeiten.
// Jeder Spezialist ist eine eigene Anfrage an dasselbe Gehirn, mit eigenem Prompt,
// eigenen Werkzeugen (Teilmenge von Helios') und eigener Schrittgrenze.
// Bestätigungen laufen über Helios' Chat: dieselben roten Boxen, mit Namen davor.

import { randomUUID } from 'node:crypto'
import type { SpezialistId, TeamMember, ToolStep, UsageInfo } from '../../shared/types'
import { ProviderError, type Provider } from '../gehirn/types'
import { extractProposals } from '../gedaechtnis/markers'
import type { HeliosMcpServer } from '../werkzeuge/mcpServer'
import { ToolRunner, clip } from '../werkzeuge/runner'
import { list, type ToolContext, type ToolDef } from '../werkzeuge/types'
import { SPEZIALISTEN, SPEZIALIST_IDS, darf, type Spezialist } from './spezialisten'

export const MAX_AUFTRAEGE = 4
/** Länge eines Berichts, die Helios zurückbekommt */
const MAX_BERICHT = 12_000

export interface TeamDeps {
  provider: Provider
  /** Helios' eigene Werkzeuge in dieser Runde (ohne „team“) */
  tools: () => ToolDef[]
  mcp?: HeliosMcpServer
  /** System-Prompt für einen Spezialisten */
  system: (sp: Spezialist) => string
  /** Jede Änderung an einem Auftrag (für die Live-Ansicht) */
  onMember: (m: TeamMember) => void
  onUsage?: (u: UsageInfo) => void
  /** Millisekunden, für die Dauer (Tests) */
  clock?: () => number
}

/** Wie viele Spezialisten gleichzeitig arbeiten: Gemini (kostenlos) hat enge Grenzen. */
export function parallelFor(provider: Provider): number {
  return provider.id === 'gemini' ? 2 : MAX_AUFTRAEGE
}

export function teamTool(deps: TeamDeps): ToolDef {
  const namen = SPEZIALIST_IDS.map((id) => `${id} (${SPEZIALISTEN[id].name}: ${SPEZIALISTEN[id].wofuer})`).join('; ')
  return {
    name: 'team',
    short: 'team',
    description: `Gibt Aufträge an Spezialisten deines Teams, die gleichzeitig arbeiten, und liefert ihre Berichte. Spezialisten: ${namen}. Nur für größere Aufgaben mit unabhängigen Teilen. Jeder Auftrag muss für sich verständlich sein: Die Spezialisten sehen den Chat nicht.`,
    parameters: {
      type: 'object',
      properties: {
        auftraege: {
          type: 'array',
          description: `1 bis ${MAX_AUFTRAEGE} Aufträge`,
          items: {
            type: 'object',
            properties: {
              spezialist: { type: 'string', enum: SPEZIALIST_IDS, description: 'Wer den Auftrag bekommt' },
              auftrag: { type: 'string', description: 'Vollständiger Auftrag mit Ziel, allen nötigen Angaben und gewünschter Form des Berichts' }
            },
            required: ['spezialist', 'auftrag']
          }
        }
      },
      required: ['auftraege']
    },
    label: (args) => {
      try {
        return parseAuftraege(args).map((a) => SPEZIALISTEN[a.spezialist].name).join(', ')
      } catch {
        return 'Team'
      }
    },
    run: (args, ctx) => runTeam(deps, parseAuftraege(args), ctx)
  }
}

export function parseAuftraege(args: Record<string, unknown>): { spezialist: SpezialistId; auftrag: string }[] {
  const items = list(args, 'auftraege')
  if (!items.length) throw new Error('Keine Aufträge angegeben')
  if (items.length > MAX_AUFTRAEGE) throw new Error(`Höchstens ${MAX_AUFTRAEGE} Aufträge auf einmal`)
  return items.map((x) => {
    const id = String(x.spezialist ?? '').toLowerCase().trim() as SpezialistId
    if (!SPEZIALIST_IDS.includes(id)) throw new Error(`Unbekannter Spezialist „${String(x.spezialist ?? '')}“. Möglich: ${SPEZIALIST_IDS.join(', ')}`)
    const auftrag = String(x.auftrag ?? x.text ?? '').trim()
    if (!auftrag) throw new Error(`Auftrag für ${SPEZIALISTEN[id].name} fehlt`)
    return { spezialist: id, auftrag: auftrag.slice(0, 4000) }
  })
}

async function runTeam(deps: TeamDeps, auftraege: { spezialist: SpezialistId; auftrag: string }[], ctx: ToolContext): Promise<string> {
  const clock = deps.clock ?? Date.now
  const members: TeamMember[] = auftraege.map((a) => ({ id: randomUUID(), spezialist: a.spezialist, auftrag: a.auftrag, status: 'running', steps: [] }))
  for (const m of members) deps.onMember(copy(m))
  ctx.log('info', `Team: ${members.map((m) => SPEZIALISTEN[m.spezialist].name).join(', ')} ${members.length === 1 ? 'arbeitet' : 'arbeiten'}`)

  const queue = [...members]
  const worker = async () => {
    for (let m = queue.shift(); m; m = queue.shift()) await runMember(deps, m, ctx, clock)
  }
  await Promise.all(Array.from({ length: Math.min(parallelFor(deps.provider), members.length) }, worker))

  return members
    .map((m) => {
      const sp = SPEZIALISTEN[m.spezialist]
      const head = `## ${sp.name} (${m.status === 'done' ? 'fertig' : 'Fehler'}${m.secs !== undefined ? `, ${m.secs} s` : ''}, ${m.steps.length} ${m.steps.length === 1 ? 'Schritt' : 'Schritte'})`
      const body = m.status === 'done' ? cut(m.result ?? '', MAX_BERICHT) : `Fehler: ${m.error ?? 'unbekannt'}`
      return `${head}\nAuftrag: ${clip(m.auftrag, 200)}\n\n${body}`
    })
    .join('\n\n')
}

async function runMember(deps: TeamDeps, m: TeamMember, parent: ToolContext, clock: () => number): Promise<void> {
  const sp = SPEZIALISTEN[m.spezialist]
  const started = clock()
  const update = () => deps.onMember(copy(m))
  let waits = 0
  const waiting = async <T>(fn: () => Promise<T>): Promise<T> => {
    if (waits++ === 0) {
      m.status = 'waiting'
      update()
    }
    try {
      return await fn()
    } finally {
      if (--waits === 0 && m.status === 'waiting') {
        m.status = 'running'
        update()
      }
    }
  }
  const ctx: ToolContext = {
    ...parent,
    confirm: (req) => waiting(() => parent.confirm({ ...req, title: `${sp.name}: ${req.title}` })),
    choose: (req) => waiting(() => parent.choose({ ...req, title: `${sp.name}: ${req.title}` })),
    interact: (req) => waiting(() => parent.interact(req)),
    log: (level, text) => parent.log(level, `[${sp.name}] ${text}`)
  }
  const onStep = (step: ToolStep) => {
    const i = m.steps.findIndex((x) => x.id === step.id)
    if (i >= 0) m.steps[i] = step
    else m.steps.push(step)
    update()
  }
  const tools = deps.tools().filter((t) => darf(sp, t.name))
  const runner = new ToolRunner(tools, ctx, onStep)
  let session: { url: string; close(): void } | undefined
  try {
    if (parent.signal.aborted) throw new ProviderError('Abgebrochen.')
    if (deps.provider.id === 'claude-code' && deps.mcp) session = await deps.mcp.open(runner)
    const answer = await deps.provider.send({
      system: deps.system(sp),
      messages: [{ role: 'user', text: m.auftrag }],
      signal: parent.signal,
      onDelta: () => undefined,
      onUsage: deps.onUsage,
      tools: runner,
      mcpUrl: session?.url
    })
    // Gedächtnis-Vorschläge sind Sache von Helios, nicht der Spezialisten.
    const text = extractProposals(answer).text.trim()
    if (!text) throw new ProviderError('Leerer Bericht')
    m.result = text
    m.status = 'done'
    parent.log('info', `[${sp.name}] fertig (${runner.used} ${runner.used === 1 ? 'Schritt' : 'Schritte'})`)
  } catch (e) {
    m.status = 'error'
    m.error = parent.signal.aborted ? 'abgebrochen' : e instanceof Error ? e.message : String(e)
    parent.log(parent.signal.aborted ? 'warn' : 'error', `[${sp.name}] ${m.error}`)
  } finally {
    session?.close()
    m.steps = m.steps.map((x) => (x.status === 'running' ? { ...x, status: 'error' as const, summary: 'abgebrochen' } : x))
    m.secs = Math.max(0, Math.round((clock() - started) / 1000))
    update()
  }
}

function copy(m: TeamMember): TeamMember {
  return { ...m, steps: m.steps.map((s) => ({ ...s })) }
}

function cut(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n)}\n[… gekürzt]` : s
}

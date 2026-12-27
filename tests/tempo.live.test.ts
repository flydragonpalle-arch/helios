// Live-Messung Tempo schnell gegen gründlich (nur auf dem Mac, kostet etwas Abo-Kontingent).
// Start: HELIOS_LIVE=1 npx vitest run tests/tempo.live.test.ts

import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import type { ToolStep } from '../src/shared/types'
import { ClaudeCodeProvider } from '../src/main/gehirn/claudeCode'
import { buildSystemPrompt } from '../src/main/persoenlichkeit/prompt'
import { DEFAULT_RULES } from '../src/main/persoenlichkeit/personality'
import { baseTools, ToolRunner, WEBPAGE_TOOL } from '../src/main/werkzeuge'
import { HeliosMcpServer } from '../src/main/werkzeuge/mcpServer'

const FRAGEN = [
  'Wie wird das Wetter morgen in Hamburg?',
  'Was gibt es Neues bei Nvidia?',
  'Erklär mir in drei Sätzen, was ein ETF ist.'
]

describe.runIf(process.env.HELIOS_LIVE === '1')('Live: Tempo', () => {
  it('misst schnell gegen gründlich', async () => {
    const server = new HeliosMcpServer()
    const rows: string[] = []
    try {
      for (const fast of [true, false]) {
        for (const q of FRAGEN) {
          const steps: ToolStep[] = []
          const runner = new ToolRunner([...baseTools('Europe/Berlin'), ...(fast ? [WEBPAGE_TOOL] : [])], {
            signal: new AbortController().signal, home: os.homedir(), vaultPath: null, workDir: path.join(os.tmpdir(), 'helios-live'), blockedDirs: [],
            confirm: async () => false, choose: async () => null, interact: async () => { throw new Error('keine Eingabe im Test') }, log: () => {}
          }, (s) => { const i = steps.findIndex((x) => x.id === s.id); if (i >= 0) steps[i] = s; else steps.push(s) })
          const session = await server.open(runner)
          const system = buildSystemPrompt({ rules: DEFAULT_RULES, memory: [], includeMemory: false, projectName: 'Allgemein', now: new Date(), depth: 'normal', tools: true, timeZone: 'Europe/Berlin', fast })
          const t0 = Date.now()
          let first = 0
          const answer = await new ClaudeCodeProvider(() => ({ path: '', model: '' }), path.join(os.tmpdir(), 'helios-live-cwd')).send({
            system, messages: [{ role: 'user', text: q }], signal: new AbortController().signal,
            onDelta: () => { first ||= Date.now() - t0 }, tools: runner, mcpUrl: session.url, fast
          })
          session.close()
          const s = (ms: number) => `${(ms / 1000).toFixed(1)} s`
          rows.push(`${fast ? 'schnell   ' : 'gründlich '} ${s(Date.now() - t0).padStart(7)} (erstes Wort ${s(first)}) · ${steps.map((x) => x.tool).join(', ') || 'ohne Werkzeug'} · ${q}\n      → ${answer.replace(/\s+/g, ' ').slice(0, 160)}`)
          expect(answer.length).toBeGreaterThan(10)
        }
      }
    } finally {
      server.stop()
      console.log('\n' + rows.join('\n'))
    }
  }, 600_000)
})

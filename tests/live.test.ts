// Live-Test mit dem echten Claude Code (nur auf dem Mac, kostet etwas Abo-Kontingent).
// Start: HELIOS_LIVE=1 npx vitest run tests/live.test.ts

import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import type { ToolStep } from '../src/shared/types'
import { ClaudeCodeProvider } from '../src/main/gehirn/claudeCode'
import { baseTools, ToolRunner } from '../src/main/werkzeuge'
import { HeliosMcpServer } from '../src/main/werkzeuge/mcpServer'

describe.runIf(process.env.HELIOS_LIVE === '1')('Live: Claude Code mit Helios-Werkzeugen', () => {
  it('nutzt den Rechner von Helios und die Websuche', async () => {
    const steps: ToolStep[] = []
    const server = new HeliosMcpServer()
    const runner = new ToolRunner(baseTools(), {
      signal: new AbortController().signal, home: os.homedir(), vaultPath: null, workDir: path.join(os.tmpdir(), 'helios-live'), blockedDirs: [],
      confirm: async () => false, choose: async () => null, interact: async () => { throw new Error('keine Eingabe im Test') },
      log: () => {}
    }, (s) => steps.push(s))
    const session = await server.open(runner)
    try {
      const provider = new ClaudeCodeProvider(() => ({ path: '', model: '' }), path.join(os.tmpdir(), 'helios-live-cwd'))
      const answer = await provider.send({
        system: 'Du bist ein Test. Nutze für Rechnungen immer das Werkzeug rechnen. Antworte kurz auf Deutsch.',
        messages: [{ role: 'user', text: 'Rechne 1234 * 5678 mit dem Werkzeug rechnen. Suche danach im Web, wie hoch die Zugspitze ist. Antworte in zwei Zeilen.' }],
        signal: new AbortController().signal,
        onDelta: () => {},
        tools: runner,
        mcpUrl: session.url
      })
      console.log('Antwort:', answer)
      console.log('Schritte:', steps.map((s) => `[${s.tool}] ${s.label} ${s.status}`).join('\n'))
      expect(steps.some((s) => s.tool === 'rechner' && s.status === 'ok')).toBe(true)
      expect(steps.some((s) => s.tool === 'websuche')).toBe(true)
      expect(answer.replace(/\D/g, '')).toContain('7006652')
    } finally {
      session.close()
      server.stop()
    }
  }, 180_000)
})

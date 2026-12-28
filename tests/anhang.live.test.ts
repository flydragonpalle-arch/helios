// Live: sieht Claude ein angehängtes Foto? (nur auf dem Mac)
// Start: HELIOS_LIVE=1 npx vitest run tests/anhang.live.test.ts
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { ClaudeCodeProvider } from '../src/main/gehirn/claudeCode'

describe.runIf(process.env.HELIOS_LIVE === '1')('Live: Foto an Claude', () => {
  it('liest den Text auf dem Bild', async () => {
    const answer = await new ClaudeCodeProvider(() => ({ path: '', model: '' }), path.join(os.tmpdir(), 'helios-live-cwd')).send({
      system: 'Antworte kurz auf Deutsch.',
      messages: [{ role: 'user', text: 'Welcher Satz steht groß in der Mitte des Bildes? Gib nur den Satz wieder.' }],
      files: [{ path: path.resolve('docs/vorschau/stufe7-m-gate.png'), mime: 'image/png', kind: 'bild', name: 'gate.png' }],
      signal: new AbortController().signal, onDelta: () => {}, fast: true
    })
    console.log('Antwort:', answer)
    expect(answer.toLowerCase()).toContain('nicht gekoppelt')
  }, 120_000)
})

// Gehirn "Claude Code": nutzt das auf dem Mac installierte Claude Code mit
// deinem Claude-Abo. Helios ruft es im Print-Modus ohne Werkzeuge auf; die
// Werkzeuge und Berechtigungen bleiben bei Helios selbst.

import { spawn } from 'node:child_process'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { UsageInfo } from '../../shared/types'
import { transcriptText } from '../persoenlichkeit/prompt'
import { ProviderError, type Provider, type ProviderRequest } from './types'

export function claudeArgs(system: string, model: string): string[] {
  const args = [
    '-p',
    '--output-format', 'stream-json',
    '--verbose',
    '--include-partial-messages',
    '--tools', '',
    '--strict-mcp-config',
    '--setting-sources', '',
    '--no-session-persistence',
    '--system-prompt', system
  ]
  if (model.trim()) args.push('--model', model.trim())
  return args
}

export interface StreamState {
  text: string
  result: string | null
  error: string | null
}

/** Verarbeitet eine Zeile der stream-json-Ausgabe. */
export function handleStreamLine(line: string, st: StreamState, onDelta: (t: string) => void, onUsage?: (u: UsageInfo) => void): void {
  if (!line.trim()) return
  let ev: any
  try {
    ev = JSON.parse(line)
  } catch {
    return
  }
  if (ev.type === 'stream_event' && ev.event?.type === 'content_block_delta' && ev.event.delta?.type === 'text_delta') {
    const t = String(ev.event.delta.text ?? '')
    st.text += t
    onDelta(t)
  } else if (ev.type === 'result') {
    if (ev.is_error || (ev.subtype && ev.subtype !== 'success')) {
      st.error = String(ev.result ?? ev.error ?? ev.subtype ?? 'Unbekannter Fehler')
    } else {
      st.result = typeof ev.result === 'string' ? ev.result : st.text
    }
  } else if (ev.type === 'rate_limit_event' && onUsage) {
    const info = ev.rate_limit_info ?? {}
    const win = info.unifiedWindows?.five_hour
    if (win && typeof win.utilization === 'number') {
      onUsage({ provider: 'claude-code', utilization: win.utilization, window: '5 Std.', resetsAt: win.resetsAt })
    }
  }
}

const CANDIDATES = (home: string) => [
  path.join(home, '.local', 'bin', 'claude'),
  path.join(home, '.claude', 'local', 'claude'),
  '/opt/homebrew/bin/claude',
  '/usr/local/bin/claude',
  '/usr/bin/claude'
]

/** Sucht die claude-Datei. Apps aus dem Dock erben den PATH der Shell nicht. */
export async function findClaude(configured: string): Promise<string | null> {
  if (configured.trim()) return (await isExecutable(configured.trim())) ? configured.trim() : null
  for (const c of CANDIDATES(os.homedir())) if (await isExecutable(c)) return c
  const shell = process.env.SHELL || '/bin/zsh'
  const found = await new Promise<string>((resolve) => {
    const p = spawn(shell, ['-lc', 'command -v claude'], { stdio: ['ignore', 'pipe', 'ignore'] })
    let out = ''
    p.stdout.on('data', (d) => (out += d))
    p.on('close', () => resolve(out.trim().split('\n').pop() ?? ''))
    p.on('error', () => resolve(''))
    setTimeout(() => p.kill(), 5000)
  })
  return found && (await isExecutable(found)) ? found : null
}

async function isExecutable(p: string): Promise<boolean> {
  try {
    await fs.access(p, fs.constants.X_OK)
    return true
  } catch {
    return false
  }
}

export class ClaudeCodeProvider implements Provider {
  id = 'claude-code' as const
  label = 'Claude Code'

  constructor(
    private readonly getConfig: () => { path: string; model: string },
    private readonly workDir: string
  ) {}

  async send(req: ProviderRequest): Promise<string> {
    const cfg = this.getConfig()
    const bin = await findClaude(cfg.path)
    if (!bin) {
      throw new ProviderError(
        'Claude Code wurde auf diesem Mac nicht gefunden.',
        'Installiere Claude Code oder trage den Pfad unter Einstellungen › Gehirn ein (Terminal: "command -v claude").'
      )
    }
    await fs.mkdir(this.workDir, { recursive: true })
    const input = transcriptText(req.messages)
    const st: StreamState = { text: '', result: null, error: null }

    return new Promise<string>((resolve, reject) => {
      const child = spawn(bin, claudeArgs(req.system, cfg.model), {
        cwd: this.workDir,
        env: cleanEnv(bin),
        stdio: ['pipe', 'pipe', 'pipe']
      })
      let buf = ''
      let stderr = ''
      const onAbort = () => child.kill('SIGTERM')
      req.signal.addEventListener('abort', onAbort, { once: true })

      child.stdout.setEncoding('utf8')
      child.stdout.on('data', (chunk: string) => {
        buf += chunk
        let nl: number
        while ((nl = buf.indexOf('\n')) >= 0) {
          handleStreamLine(buf.slice(0, nl), st, req.onDelta, req.onUsage)
          buf = buf.slice(nl + 1)
        }
      })
      child.stderr.on('data', (d) => (stderr += String(d)).length > 8000 && (stderr = stderr.slice(-8000)))
      child.on('error', (e) => reject(new ProviderError(`Claude Code konnte nicht gestartet werden: ${e.message}`)))
      child.on('close', (code) => {
        req.signal.removeEventListener('abort', onAbort)
        if (buf) handleStreamLine(buf, st, req.onDelta, req.onUsage)
        if (req.signal.aborted) return reject(new ProviderError('Abgebrochen.'))
        if (st.error) return reject(explain(st.error))
        if (code !== 0 && !st.result) return reject(explain(stderr.trim() || `Claude Code wurde mit Code ${code} beendet.`))
        resolve(st.result ?? st.text)
      })
      child.stdin.end(input)
    })
  }
}

/** Variablen, die eine fremde Claude-Sitzung setzt (z. B. wenn Helios aus Claude Code heraus gestartet wurde).
 *  Sie würden das Programm "claude" auf deren Anmeldung umlenken statt auf deine eigene. */
const FOREIGN_SESSION_VARS = /^(CLAUDE|ANTHROPIC_|USE_STAGING_OAUTH$|USE_LOCAL_OAUTH$)/

export function cleanEnv(bin: string, env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const out: NodeJS.ProcessEnv = {}
  for (const [k, v] of Object.entries(env)) if (!FOREIGN_SESSION_VARS.test(k)) out[k] = v
  out.PATH = `${path.dirname(bin)}:${env.PATH ?? '/usr/bin:/bin'}`
  return out
}

function explain(msg: string): ProviderError {
  if (/log ?in|auth|credential|401/i.test(msg)) {
    return new ProviderError(`Claude Code ist nicht angemeldet: ${msg}`, 'Öffne das Terminal, starte "claude" und melde dich mit deinem Claude-Konto an.')
  }
  if (/rate|limit|usage/i.test(msg)) {
    return new ProviderError(`Abo-Limit erreicht: ${msg}`, 'Warte, bis das Limit zurückgesetzt ist, oder wechsle oben auf Gemini.')
  }
  return new ProviderError(msg)
}

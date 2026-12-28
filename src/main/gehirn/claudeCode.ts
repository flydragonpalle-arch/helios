// Gehirn "Claude Code": nutzt das auf dem Mac installierte Claude Code mit
// deinem Claude-Abo. Claude Code bekommt nur seine Websuche (WebSearch, WebFetch)
// und die Helios-Werkzeuge über die lokale Schnittstelle (MCP). Alle anderen
// eingebauten Werkzeuge sind aus; Regeln und Bestätigungen bleiben bei Helios.

import { spawn } from 'node:child_process'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { UsageInfo } from '../../shared/types'
import { transcriptText } from '../persoenlichkeit/prompt'
import { ProviderError, type Provider, type ProviderFile, type ProviderRequest } from './types'

/** Eingebaute Werkzeuge von Claude Code, die Helios erlaubt (nur lesend im Internet). */
export const CLAUDE_WEB_TOOLS = ['WebSearch', 'WebFetch']

/** Bildformate, die Claude direkt sieht; größere Bilder als ~3,7 MB lehnt die API ab */
const CLAUDE_IMAGE = /^image\/(jpeg|png|gif|webp)$/
const CLAUDE_IMAGE_MAX = 3_700_000

/** Stufe 8: Mit Bildern geht die Nachricht als stream-json (Text + Bilder), sonst wie bisher als Text. */
export async function claudeInput(text: string, files: ProviderFile[] = []): Promise<{ stdin: string; json: boolean; notes: string[] }> {
  const images: { type: 'image'; source: { type: 'base64'; media_type: string; data: string } }[] = []
  const notes: string[] = []
  for (const f of files) {
    if (f.kind !== 'bild') continue
    if (!CLAUDE_IMAGE.test(f.mime)) { notes.push(`${f.name}: Bildformat ${f.mime} kann Claude nicht öffnen`); continue }
    const data = await fs.readFile(f.path)
    if (data.length > CLAUDE_IMAGE_MAX) { notes.push(`${f.name}: Bild zu groß für Claude`); continue }
    images.push({ type: 'image', source: { type: 'base64', media_type: f.mime, data: data.toString('base64') } })
  }
  const full = notes.length ? `${text}\n\n[Hinweis von Helios: ${notes.join('; ')}]` : text
  if (!images.length) return { stdin: full, json: false, notes }
  const line = JSON.stringify({ type: 'user', message: { role: 'user', content: [...images, { type: 'text', text: full }] } })
  return { stdin: line + '\n', json: true, notes }
}

/** Modell im Tempo schnell, wenn in den Einstellungen keins eingetragen ist */
export const FAST_MODEL = 'sonnet'

export function claudeArgs(system: string, model: string, mcpUrl?: string, webTools: string[] = CLAUDE_WEB_TOOLS): string[] {
  const args = [
    '-p',
    '--output-format', 'stream-json',
    '--verbose',
    '--include-partial-messages',
    '--strict-mcp-config',
    '--setting-sources', '',
    '--no-session-persistence',
    '--system-prompt', system
  ]
  if (mcpUrl) {
    const config = { mcpServers: { helios: { type: 'http', url: mcpUrl } } }
    args.push(
      '--tools', webTools.join(','),
      '--mcp-config', JSON.stringify(config),
      '--allowedTools', ['mcp__helios', ...webTools].join(',')
    )
  } else {
    args.push('--tools', '')
  }
  if (model.trim()) args.push('--model', model.trim())
  return args
}

export interface StreamHooks {
  onDelta: (t: string) => void
  onUsage?: (u: UsageInfo) => void
  /** Neuer Antwortabschnitt (nach einem Werkzeug). */
  onTurn?: () => void
  /** Eingebautes Werkzeug von Claude Code wird benutzt. false = Schrittgrenze erreicht. */
  onBuiltinTool?: (name: string, input: Record<string, unknown>) => boolean
}

export interface StreamState {
  text: string
  result: string | null
  error: string | null
  limitReached?: boolean
}

/** Verarbeitet eine Zeile der stream-json-Ausgabe. */
export function handleStreamLine(line: string, st: StreamState, hooks: StreamHooks): void {
  if (!line.trim()) return
  let ev: any
  try {
    ev = JSON.parse(line)
  } catch {
    return
  }
  if (ev.type === 'stream_event') {
    const e = ev.event
    if (e?.type === 'message_start' && !ev.parent_tool_use_id) {
      if (st.text) {
        st.text = ''
        hooks.onTurn?.()
      }
    } else if (e?.type === 'content_block_delta' && e.delta?.type === 'text_delta' && !ev.parent_tool_use_id) {
      const t = String(e.delta.text ?? '')
      st.text += t
      hooks.onDelta(t)
    }
  } else if (ev.type === 'assistant' && Array.isArray(ev.message?.content)) {
    for (const block of ev.message.content) {
      if (block?.type === 'tool_use' && CLAUDE_WEB_TOOLS.includes(block.name) && hooks.onBuiltinTool) {
        if (!hooks.onBuiltinTool(block.name, block.input ?? {})) st.limitReached = true
      }
    }
  } else if (ev.type === 'result') {
    if (ev.is_error || (ev.subtype && ev.subtype !== 'success')) {
      st.error = String(ev.result ?? ev.error ?? ev.subtype ?? 'Unbekannter Fehler')
    } else {
      st.result = typeof ev.result === 'string' ? ev.result : st.text
    }
  } else if (ev.type === 'rate_limit_event' && hooks.onUsage) {
    const info = ev.rate_limit_info ?? {}
    const win = info.unifiedWindows?.five_hour
    if (win && typeof win.utilization === 'number') {
      hooks.onUsage({ provider: 'claude-code', utilization: win.utilization, window: '5 Std.', resetsAt: win.resetsAt })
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
    const input = await claudeInput(transcriptText(req.messages), req.files)
    const st: StreamState = { text: '', result: null, error: null }

    return new Promise<string>((resolve, reject) => {
      // Tempo schnell: Sonnet statt des Abo-Standards (außer du hast ein Modell eingetragen),
      // und statt WebFetch liest Helios Seiten selbst (webseite_lesen, ohne Zusammenfassung durch ein zweites Modell).
      const model = cfg.model.trim() || (req.fast ? FAST_MODEL : '')
      const web = req.fast ? ['WebSearch'] : CLAUDE_WEB_TOOLS
      const args = claudeArgs(req.system, model, req.tools ? req.mcpUrl : undefined, web)
      if (input.json) args.push('--input-format', 'stream-json')
      const child = spawn(bin, args, {
        cwd: this.workDir,
        // Quiz, Karteikarten und Bestätigungen warten auf dich: Werkzeuge dürfen bis zu einer Stunde dauern.
        env: { ...cleanEnv(bin), MCP_TOOL_TIMEOUT: '3600000' },
        stdio: ['pipe', 'pipe', 'pipe']
      })
      let buf = ''
      let stderr = ''
      const hooks: StreamHooks = {
        onDelta: req.onDelta,
        onUsage: req.onUsage,
        onTurn: req.onTurn,
        onBuiltinTool: (name, input) =>
          req.tools?.external(
            name === 'WebSearch' ? 'websuche' : 'webseite',
            String(name === 'WebSearch' ? (input.query ?? '') : (input.url ?? ''))
          ) ?? true
      }
      const onAbort = () => child.kill('SIGTERM')
      req.signal.addEventListener('abort', onAbort, { once: true })

      child.stdout.setEncoding('utf8')
      child.stdout.on('data', (chunk: string) => {
        buf += chunk
        let nl: number
        while ((nl = buf.indexOf('\n')) >= 0) {
          handleStreamLine(buf.slice(0, nl), st, hooks)
          buf = buf.slice(nl + 1)
          if (st.limitReached) child.kill('SIGTERM')
        }
      })
      child.stderr.on('data', (d) => (stderr += String(d)).length > 8000 && (stderr = stderr.slice(-8000)))
      child.on('error', (e) => reject(new ProviderError(`Claude Code konnte nicht gestartet werden: ${e.message}`)))
      child.on('close', (code) => {
        req.signal.removeEventListener('abort', onAbort)
        if (buf) handleStreamLine(buf, st, hooks)
        if (req.signal.aborted) return reject(new ProviderError('Abgebrochen.'))
        if (st.limitReached) {
          return reject(new ProviderError('Schrittgrenze von 15 Werkzeug-Schritten erreicht.', 'Stell die Frage enger oder teile sie in mehrere Schritte auf.'))
        }
        if (st.error) return reject(explain(st.error))
        if (code !== 0 && !st.result) return reject(explain(stderr.trim() || `Claude Code wurde mit Code ${code} beendet.`))
        resolve(st.result ?? st.text)
      })
      child.stdin.end(input.stdin)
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

// Code und Terminal-Befehle ausführen. Jede Ausführung braucht dein [j] (Stufe Gelb).
// - code_ausfuehren: Python oder JavaScript im eigenen Arbeitsordner von Helios
// - terminal: ein Befehl in einem Ordner deines Benutzerordners (z. B. deinem Projekt)

import { spawn } from 'node:child_process'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { readAccess } from './dateien'
import type { ToolDef } from './types'
import { ToolDenied, str } from './types'

const MAX_OUT = 20_000
const CODE_TIMEOUT = 60_000
const TERMINAL_TIMEOUT = 120_000

/** Umgebungsvariablen ohne fremde Claude-Sitzungen und ohne Electron-Eigenheiten. */
function childEnv(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {}
  for (const [k, v] of Object.entries(process.env)) {
    if (/^(CLAUDE|ANTHROPIC_|ELECTRON_|USE_STAGING_OAUTH$|USE_LOCAL_OAUTH$)/.test(k)) continue
    env[k] = v
  }
  return { ...env, ...extra }
}

export interface RunResult {
  code: number | null
  stdout: string
  stderr: string
  timedOut: boolean
}

export function runProcess(cmd: string, args: string[], opts: { cwd: string; timeoutMs: number; signal: AbortSignal; env?: NodeJS.ProcessEnv }): Promise<RunResult> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd: opts.cwd, env: opts.env ?? childEnv(), stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' })
    let stdout = ''
    let stderr = ''
    let timedOut = false
    const kill = () => {
      try {
        if (child.pid && process.platform !== 'win32') process.kill(-child.pid, 'SIGKILL')
        else child.kill('SIGKILL')
      } catch {
        /* schon beendet */
      }
    }
    const timer = setTimeout(() => { timedOut = true; kill() }, opts.timeoutMs)
    opts.signal.addEventListener('abort', kill, { once: true })
    child.stdout.on('data', (d) => { if (stdout.length < MAX_OUT) stdout += String(d) })
    child.stderr.on('data', (d) => { if (stderr.length < MAX_OUT) stderr += String(d) })
    child.on('error', (e) => { stderr += e.message })
    child.on('close', (code) => {
      clearTimeout(timer)
      opts.signal.removeEventListener('abort', kill)
      resolve({ code, stdout: stdout.slice(0, MAX_OUT), stderr: stderr.slice(0, MAX_OUT), timedOut })
    })
  })
}

export function formatRun(r: RunResult, timeoutMs: number): string {
  const parts: string[] = []
  if (r.timedOut) parts.push(`[abgebrochen nach ${timeoutMs / 1000} Sekunden]`)
  parts.push(`Exit-Code: ${r.code ?? 'keiner'}`)
  if (r.stdout.trim()) parts.push(`Ausgabe:\n${r.stdout.trimEnd()}`)
  if (r.stderr.trim()) parts.push(`Fehlerausgabe:\n${r.stderr.trimEnd()}`)
  if (!r.stdout.trim() && !r.stderr.trim()) parts.push('(keine Ausgabe)')
  if (r.stdout.length >= MAX_OUT || r.stderr.length >= MAX_OUT) parts.push('[Ausgabe gekürzt]')
  return parts.join('\n\n')
}

const shell = () => process.env.SHELL || '/bin/zsh'

export const RUN_TOOLS: ToolDef[] = [
  {
    name: 'code_ausfuehren',
    short: 'code',
    description:
      'Führt Python- oder JavaScript-Code aus, z. B. für Berechnungen, Datenanalyse (CSV, JSON) oder um Lernbeispiele zu zeigen. ' +
      'Läuft im Arbeitsordner von Helios, höchstens 60 Sekunden. Der Nutzer muss jede Ausführung bestätigen, also nur einsetzen, wenn es wirklich nötig ist. ' +
      'Dateien des Nutzers mit absolutem Pfad ansprechen. Ergebnisse mit print bzw. console.log ausgeben.',
    parameters: {
      type: 'object',
      properties: {
        sprache: { type: 'string', description: 'python oder javascript', enum: ['python', 'javascript'] },
        code: { type: 'string', description: 'Der vollständige Code' }
      },
      required: ['sprache', 'code']
    },
    label: (a) => (a.sprache === 'javascript' ? 'JavaScript' : 'Python'),
    async run(args, ctx) {
      const lang = args.sprache === 'javascript' ? 'javascript' : 'python'
      const code = str(args, 'code')
      const ok = await ctx.confirm({
        tool: 'code',
        title: `${lang === 'python' ? 'Python' : 'JavaScript'}-Code ausführen?`,
        detail: code,
        note: `Arbeitsordner: ${ctx.workDir} · Zeitlimit 60 Sekunden`
      })
      if (!ok) throw new ToolDenied('Der Nutzer hat die Ausführung abgelehnt.')
      await fs.mkdir(ctx.workDir, { recursive: true })
      const file = path.join(ctx.workDir, `lauf-${Date.now()}.${lang === 'python' ? 'py' : 'mjs'}`)
      await fs.writeFile(file, code, 'utf8')
      try {
        const r =
          lang === 'python'
            ? await runProcess(shell(), ['-lc', 'exec python3 "$0"', file], { cwd: ctx.workDir, timeoutMs: CODE_TIMEOUT, signal: ctx.signal })
            : await runProcess(process.execPath, [file], { cwd: ctx.workDir, timeoutMs: CODE_TIMEOUT, signal: ctx.signal, env: childEnv({ ELECTRON_RUN_AS_NODE: '1' }) })
        return formatRun(r, CODE_TIMEOUT)
      } finally {
        await fs.rm(file, { force: true })
      }
    }
  },
  {
    name: 'terminal',
    short: 'terminal',
    description:
      'Führt einen Terminal-Befehl (zsh) in einem Ordner im Benutzerordner aus, z. B. um ein Projekt zu testen, zu bauen oder Fehler zu finden. ' +
      'Höchstens 120 Sekunden, keine interaktiven Befehle. Der Nutzer muss jeden Befehl bestätigen. Keine Befehle mit sudo.',
    parameters: {
      type: 'object',
      properties: {
        befehl: { type: 'string', description: 'Der Befehl, z. B. "npm test" oder "python3 main.py"' },
        ordner: { type: 'string', description: 'Arbeitsordner, z. B. ~/Projekte/app' }
      },
      required: ['befehl', 'ordner']
    },
    label: (a) => String(a.befehl ?? ''),
    async run(args, ctx) {
      const command = str(args, 'befehl')
      if (/(^|[;&|\s])sudo(\s|$)/.test(command)) throw new ToolDenied('Befehle mit sudo sind gesperrt.', true)
      const a = await readAccess(str(args, 'ordner'), ctx)
      if (a.access === 'gesperrt') throw new ToolDenied(`Gesperrt: ${a.path} ${a.reason}.`, true)
      if (!(a.path === ctx.home || a.path.startsWith(ctx.home + path.sep)) || a.reason?.includes("außerhalb")) throw new ToolDenied('Terminal-Befehle laufen nur in Ordnern deines Benutzerordners.', true)
      const stat = await fs.stat(a.path).catch(() => null)
      if (!stat?.isDirectory()) return `Ordner nicht gefunden: ${a.path}`
      const ok = await ctx.confirm({ tool: 'terminal', title: 'Terminal-Befehl ausführen?', detail: command, note: `Ordner: ${a.path} · Zeitlimit 120 Sekunden` })
      if (!ok) throw new ToolDenied('Der Nutzer hat den Befehl abgelehnt.')
      const r = await runProcess(shell(), ['-lc', command], { cwd: a.path, timeoutMs: TERMINAL_TIMEOUT, signal: ctx.signal })
      return formatRun(r, TERMINAL_TIMEOUT)
    }
  }
]

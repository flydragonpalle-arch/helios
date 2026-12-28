// Dateizugriff mit festen Regeln:
// - Lesen: im Benutzerordner frei. Nachfrage bei ~/Library, versteckten Dateien und Ordnern,
//   privaten Obsidian-Notizen (außerhalb von Agent/, nur bei Gemini; Stufe 8) und allem außerhalb des Benutzerordners.
// - Schreiben: in Agent/ frei, sonst im Benutzerordner nur nach [j], außerhalb gesperrt.
// - Gesperrt (nie, auch nicht mit [j]): Schlüssel, Passwörter, Zugangsdaten (siehe BLOCKED_*).

import { promises as fs } from 'node:fs'
import path from 'node:path'
import type { ToolContext, ToolDef } from './types'
import { ToolDenied, str } from './types'

export type Access = 'frei' | 'fragen' | 'gesperrt'

/** Ordner relativ zum Benutzerordner, die nie gelesen oder beschrieben werden. */
const BLOCKED_DIRS = [
  '.ssh', '.gnupg', '.aws', '.azure', '.kube', '.docker', '.password-store', '.claude',
  '.config/gh', '.config/gcloud', '.config/op', '.local/share/keyrings',
  'Library/Keychains', 'Library/Cookies', 'Library/Safari', 'Library/Accounts',
  'Library/Application Support/Google/Chrome', 'Library/Application Support/BraveSoftware',
  'Library/Application Support/Firefox', 'Library/Application Support/Microsoft Edge',
  'Library/Application Support/1Password', 'Library/Group Containers/2BUA8C4S2C.com.1password'
]

/** Dateinamen, die Zugangsdaten enthalten. */
const BLOCKED_FILES = /^(\.env(\..*)?|\.netrc|\.npmrc|\.pypirc|\.git-credentials|id_(rsa|dsa|ecdsa|ed25519)(\.pub)?|.*\.(pem|key|p12|pfx|keychain|keychain-db|kdbx|ovpn)|credentials(\.json)?|geheimnisse\.json)$/i

const MAX_READ = 300_000

export function expandPath(p: string, home: string): string {
  const t = p.trim().replace(/^["']|["']$/g, '')
  if (t === '~') return home
  if (t.startsWith('~/')) return path.join(home, t.slice(2))
  return path.resolve(home, t)
}

/** macOS unterscheidet Groß/Klein nicht und speichert Umlaute zerlegt: beides vereinheitlichen. */
const norm = (p: string) => p.normalize('NFC').toLowerCase()

function inside(child: string, parent: string): boolean {
  const rel = path.relative(norm(parent), norm(child))
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))
}

/** Löst Symlinks auf, auch wenn die Datei selbst noch nicht existiert. */
export async function realPath(p: string): Promise<string> {
  let cur = p
  const rest: string[] = []
  for (;;) {
    try {
      return path.join(await fs.realpath(cur), ...rest.reverse())
    } catch {
      const parent = path.dirname(cur)
      if (parent === cur) return p
      rest.push(path.basename(cur))
      cur = parent
    }
  }
}

function isBlocked(p: string, ctx: Pick<ToolContext, 'home' | 'blockedDirs'>): boolean {
  if (BLOCKED_FILES.test(path.basename(p))) return true
  for (const d of BLOCKED_DIRS) if (inside(p, path.join(ctx.home, d))) return true
  for (const d of ctx.blockedDirs) if (inside(p, d)) return true
  return false
}

function needsAsk(p: string, ctx: Pick<ToolContext, 'home' | 'vaultPath' | 'vaultOpen'>): string | null {
  // Stufe 8: der ganze Vault ist frei lesbar (Wunsch des Nutzers), außer bei Gemini
  if (ctx.vaultOpen && ctx.vaultPath && inside(p, ctx.vaultPath)) return null
  if (!inside(p, ctx.home)) return 'liegt außerhalb deines Benutzerordners'
  if (ctx.vaultPath && inside(p, ctx.vaultPath) && !inside(p, path.join(ctx.vaultPath, 'Agent'))) {
    return 'ist eine private Obsidian-Notiz (außerhalb von Agent/)'
  }
  const rel = path.relative(norm(ctx.home), norm(p))
  if (rel.split(path.sep)[0] === 'library') return 'liegt in ~/Library (System- und App-Daten)'
  if (rel.split(path.sep).some((seg) => seg.startsWith('.') && seg.length > 1)) return 'ist eine versteckte Datei oder liegt in einem versteckten Ordner (dort stehen oft Zugangsdaten)'
  return null
}

/** Prüft beide Varianten (wie angegeben und nach Auflösen von Symlinks); die strengere gilt. */
type AccessCtx = Pick<ToolContext, 'home' | 'vaultPath' | 'blockedDirs' | 'workDir' | 'vaultOpen'>

/** Dieselben Ordner mit aufgelösten Symlinks (z. B. /var → /private/var auf macOS). */
async function resolvedCtx(ctx: AccessCtx): Promise<AccessCtx> {
  return {
    home: await realPath(ctx.home),
    vaultPath: ctx.vaultPath ? await realPath(ctx.vaultPath) : null,
    vaultOpen: ctx.vaultOpen,
    workDir: await realPath(ctx.workDir),
    blockedDirs: await Promise.all(ctx.blockedDirs.map(realPath))
  }
}

export async function readAccess(raw: string, ctx: AccessCtx): Promise<{ path: string; access: Access; reason?: string }> {
  const abs = expandPath(raw, ctx.home)
  const real = await realPath(abs)
  const rctx = await resolvedCtx(ctx)
  // Der eigene Arbeitsordner von Helios (Ergebnisse von Code) ist immer frei, auch wenn er im gesperrten App-Ordner liegt.
  if (inside(abs, ctx.workDir) && inside(real, rctx.workDir)) return { path: abs, access: 'frei' }
  if (isBlocked(abs, ctx) || isBlocked(real, rctx)) return { path: abs, access: 'gesperrt', reason: 'enthält Zugangsdaten oder Schlüssel' }
  const reason = needsAsk(abs, ctx) ?? needsAsk(real, rctx)
  return reason ? { path: abs, access: 'fragen', reason } : { path: abs, access: 'frei' }
}

export async function writeAccess(raw: string, ctx: AccessCtx): Promise<{ path: string; access: Access; reason?: string }> {
  const abs = expandPath(raw, ctx.home)
  const real = await realPath(abs)
  const rctx = await resolvedCtx(ctx)
  if (inside(abs, ctx.workDir) && inside(real, rctx.workDir)) return { path: abs, access: 'frei' }
  if (isBlocked(abs, ctx) || isBlocked(real, rctx)) return { path: abs, access: 'gesperrt', reason: 'enthält Zugangsdaten oder Schlüssel' }
  if (!inside(abs, ctx.home) || !inside(real, rctx.home)) return { path: abs, access: 'gesperrt', reason: 'liegt außerhalb deines Benutzerordners' }
  const agent = ctx.vaultPath ? path.join(ctx.vaultPath, 'Agent') : null
  const ragent = rctx.vaultPath ? path.join(rctx.vaultPath, 'Agent') : null
  if (agent && ragent && inside(abs, agent) && inside(real, ragent)) return { path: abs, access: 'frei' }
  return { path: abs, access: 'fragen', reason: 'Schreiben außerhalb von Agent/' }
}

/** Prüft Lesezugriff und fragt bei Bedarf nach. Wirft ToolDenied bei Ablehnung. */
async function allowRead(raw: string, ctx: ToolContext, what: string): Promise<string> {
  const a = await readAccess(raw, ctx)
  if (a.access === 'gesperrt') throw new ToolDenied(`Gesperrt: ${a.path} ${a.reason}. Helios liest so etwas nie.`, true)
  if (a.access === 'fragen') {
    const ok = await ctx.confirm({ tool: 'datei', title: `${what} erlauben?`, detail: a.path, note: `Grund für die Nachfrage: ${a.reason}` })
    if (!ok) throw new ToolDenied(`Der Nutzer hat den Zugriff auf ${a.path} abgelehnt.`)
  }
  return a.path
}

function shortPath(p: string, home: string): string {
  return inside(p, home) ? `~/${path.relative(home, p)}`.replace(/\/$/, '') : p
}

function formatSize(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1024 ** 2).toFixed(1)} MB`
}

const SKIP_IN_SEARCH = new Set(['node_modules', '.git', 'Library', '.Trash', 'dist', 'build', '.venv', 'venv', '__pycache__'])

export const FILE_TOOLS: ToolDef[] = [
  {
    name: 'datei_lesen',
    short: 'datei',
    description: 'Liest eine Textdatei auf dem Mac des Nutzers (z. B. Code, Notizen, CSV, Markdown). Pfade mit ~ für den Benutzerordner. Gibt höchstens 300 KB zurück.',
    parameters: { type: 'object', properties: { pfad: { type: 'string', description: 'Pfad zur Datei, z. B. ~/Projekte/app/main.py' } }, required: ['pfad'] },
    label: (a) => String(a.pfad ?? ''),
    async run(args, ctx) {
      const p = await allowRead(str(args, 'pfad'), ctx, 'Datei lesen')
      const stat = await fs.stat(p).catch(() => null)
      if (!stat) return `Datei nicht gefunden: ${shortPath(p, ctx.home)}`
      if (stat.isDirectory()) return `${shortPath(p, ctx.home)} ist ein Ordner. Nutze ordner_auflisten.`
      const fh = await fs.open(p, 'r')
      try {
        const buf = Buffer.alloc(Math.min(stat.size, MAX_READ))
        await fh.read(buf, 0, buf.length, 0)
        if (buf.subarray(0, 8000).includes(0)) return `${shortPath(p, ctx.home)} ist eine Binärdatei (${formatSize(stat.size)}) und kann nicht als Text gelesen werden.`
        const more = stat.size > MAX_READ ? `\n\n[gekürzt: nur die ersten ${formatSize(MAX_READ)} von ${formatSize(stat.size)}]` : ''
        return buf.toString('utf8') + more
      } finally {
        await fh.close()
      }
    }
  },
  {
    name: 'ordner_auflisten',
    short: 'ordner',
    description: 'Listet Dateien und Unterordner eines Ordners mit Größe auf.',
    parameters: { type: 'object', properties: { pfad: { type: 'string', description: 'Ordner, z. B. ~/Documents' } }, required: ['pfad'] },
    label: (a) => String(a.pfad ?? ''),
    async run(args, ctx) {
      const p = await allowRead(str(args, 'pfad'), ctx, 'Ordner ansehen')
      const entries = await fs.readdir(p, { withFileTypes: true }).catch(() => null)
      if (!entries) return `Ordner nicht gefunden: ${shortPath(p, ctx.home)}`
      const lines: string[] = []
      for (const e of entries.sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name)).slice(0, 300)) {
        const full = path.join(p, e.name)
        if (isBlocked(full, ctx)) { lines.push(`${e.name}  [gesperrt]`); continue }
        if (e.isDirectory()) lines.push(`${e.name}/`)
        else {
          const st = await fs.stat(full).catch(() => null)
          lines.push(`${e.name}  ${st ? formatSize(st.size) : ''}`)
        }
      }
      if (entries.length > 300) lines.push(`… und ${entries.length - 300} weitere`)
      return `${shortPath(p, ctx.home)} (${entries.length} Einträge)\n${lines.join('\n')}`
    }
  },
  {
    name: 'dateien_suchen',
    short: 'suche',
    description: 'Sucht Dateien und Ordner nach Namen (Teil des Namens, Groß/Klein egal) unterhalb eines Ordners. Überspringt Library, versteckte Ordner und node_modules. Höchstens 100 Treffer.',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Teil des Dateinamens, z. B. "rechnung" oder ".csv"' },
        ordner: { type: 'string', description: 'Startordner, Standard ~' }
      },
      required: ['name']
    },
    label: (a) => `"${String(a.name ?? '')}" in ${String(a.ordner ?? '~')}`,
    async run(args, ctx) {
      const needle = str(args, 'name').toLowerCase()
      const root = await allowRead(str(args, 'ordner', false) || '~', ctx, 'Ordner durchsuchen')
      const hits: string[] = []
      const deadline = Date.now() + 6000
      const walk = async (dir: string, depth: number): Promise<void> => {
        if (hits.length >= 100 || depth > 7 || Date.now() > deadline || ctx.signal.aborted) return
        const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => [])
        for (const e of entries) {
          if (hits.length >= 100) return
          const full = path.join(dir, e.name)
          if (isBlocked(full, ctx)) continue
          if (e.name.toLowerCase().includes(needle)) hits.push(shortPath(full, ctx.home) + (e.isDirectory() ? '/' : ''))
          if (e.isDirectory() && !e.name.startsWith('.') && !SKIP_IN_SEARCH.has(e.name)) await walk(full, depth + 1)
        }
      }
      await walk(root, 0)
      const note = Date.now() > deadline ? '\n[Suche nach 6 Sekunden beendet, eventuell unvollständig]' : ''
      return hits.length ? `${hits.length} Treffer:\n${hits.join('\n')}${note}` : `Keine Treffer für "${needle}".${note}`
    }
  },
  {
    name: 'datei_schreiben',
    short: 'schreiben',
    description: 'Schreibt oder ergänzt eine Textdatei. In Obsidian unter Agent/ ohne Nachfrage, sonst nur nach Bestätigung des Nutzers. Außerhalb des Benutzerordners gesperrt.',
    parameters: {
      type: 'object',
      properties: {
        pfad: { type: 'string', description: 'Zielpfad, z. B. ~/Projekte/notizen.md' },
        inhalt: { type: 'string', description: 'Der Text, der geschrieben wird' },
        modus: { type: 'string', description: 'ersetzen (Standard) oder anhaengen', enum: ['ersetzen', 'anhaengen'] }
      },
      required: ['pfad', 'inhalt']
    },
    label: (a) => String(a.pfad ?? ''),
    async run(args, ctx) {
      const content = typeof args.inhalt === 'string' ? args.inhalt : ''
      const append = args.modus === 'anhaengen'
      const a = await writeAccess(str(args, 'pfad'), ctx)
      if (a.access === 'gesperrt') throw new ToolDenied(`Gesperrt: ${a.path} ${a.reason}.`, true)
      const exists = await fs.stat(a.path).then((s) => s.isFile(), () => false)
      if (a.access === 'fragen') {
        const preview = content.length > 2000 ? `${content.slice(0, 2000)}\n… (${content.length} Zeichen insgesamt)` : content
        const ok = await ctx.confirm({
          tool: 'schreiben',
          title: append ? 'Text an Datei anhängen?' : exists ? 'Bestehende Datei überschreiben?' : 'Neue Datei anlegen?',
          detail: `${shortPath(a.path, ctx.home)}\n\n${preview}`,
          note: exists && !append ? 'Der bisherige Inhalt geht verloren.' : undefined
        })
        if (!ok) throw new ToolDenied(`Der Nutzer hat das Schreiben von ${a.path} abgelehnt.`)
      }
      await fs.mkdir(path.dirname(a.path), { recursive: true })
      if (append) await fs.appendFile(a.path, content, 'utf8')
      else await fs.writeFile(a.path, content, 'utf8')
      return `${append ? 'Angehängt an' : 'Geschrieben:'} ${shortPath(a.path, ctx.home)} (${content.length} Zeichen)`
    }
  }
]

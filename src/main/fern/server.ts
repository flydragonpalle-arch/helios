// Stufe 7: Handy-Zugang. Helios läuft weiter nur auf dem Mac; das Handy öffnet dieselbe
// Oberfläche im Browser und spricht über HTTP mit diesem Server.
//
// Sicherheit:
// - Nur Anfragen über Tailscale (100.64.0.0/10, fd7a:115c:a1e0::/48) oder vom Mac selbst.
//   Aus dem WLAN oder dem Internet antwortet der Server nicht.
// - Jedes Gerät braucht einmal den Kopplungs-Link (Schlüssel mit 256 Bit, im QR-Code).
//   Danach hält ein Cookie (HttpOnly, SameSite=Strict) das Gerät angemeldet.
// - Gefährliches bleibt am Mac: Tresor öffnen, Masterpasswort ändern, Google, Programme, Pfade.

import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'

export type Handler = (...args: unknown[]) => unknown

/** Was das Handy nicht darf (nur am Mac) */
export const MAC_ONLY = new Set([
  'rot:setup', 'rot:change', 'rot:resetRecovery', 'rot:resetEmailStart', 'rot:resetEmail',
  'tresor:get', 'tresor:save', 'tresor:delete', 'tresor:reveal', 'tresor:copy',
  'google:setClient', 'google:findClientFile', 'google:importClientFile', 'google:connect', 'google:cancel',
  'google:disconnect', 'google:rename', 'google:setDefault',
  'vault:choose', 'vault:setup', 'vault:openNote', 'secrets:setGeminiKey',
  'app:openExternal', 'boerse:openPlus500', 'archiv:import', 'fern:info', 'fern:setActive', 'fern:newKey'
])

/** Einstellungen, die das Handy nicht ändern darf (Pfade und Programme) */
export function remoteSettingsPatch(p: unknown): Record<string, unknown> {
  const out = { ...(p && typeof p === 'object' ? (p as Record<string, unknown>) : {}) }
  delete out.vaultPath
  delete out.claudeCode
  delete out.setupDone
  return out
}

export function isTailnetOrLocal(addr: string | undefined): boolean {
  if (!addr) return false
  const a = addr.replace(/^::ffff:/, '')
  if (a === '127.0.0.1' || a === '::1') return true
  const m = a.match(/^(\d+)\.(\d+)\.\d+\.\d+$/)
  if (m) return Number(m[1]) === 100 && Number(m[2]) >= 64 && Number(m[2]) <= 127
  return /^fd7a:115c:a1e0:/i.test(a)
}

/** Tailscale-Adresse dieses Macs (100.x), falls Tailscale läuft */
export function tailscaleAddress(): string | null {
  for (const list of Object.values(os.networkInterfaces())) {
    for (const i of list ?? []) if (i.family === 'IPv4' && isTailnetOrLocal(i.address) && !i.internal) return i.address
  }
  return null
}

const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex')
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.json': 'application/json', '.webmanifest': 'application/manifest+json'
}

interface State { active?: boolean; keyHash: string; devices: { id: string; tokenHash: string; name: string; added: string; seen: string }[] }

export interface FernOptions {
  file: string
  handlers: Map<string, Handler>
  /** Ordner mit der gebauten Oberfläche (out/renderer) */
  staticDir: string
  /** In der Entwicklung: Adresse des Vite-Servers statt staticDir */
  devUrl?: string
  port?: number
  log?: (text: string) => void
}

export class FernServer {
  private server: http.Server | null = null
  private state: State = { keyHash: '', devices: [] }
  private clients = new Set<http.ServerResponse>()
  private fails = 0
  private blockedUntil = 0
  /** Nur beim Anlegen bekannt, danach nur noch als Hash gespeichert */
  private freshKey: string | null = null
  readonly port: number

  constructor(private opts: FernOptions) {
    this.port = opts.port ?? 7777
  }

  async load(): Promise<void> {
    try { this.state = JSON.parse(await fs.readFile(this.opts.file, 'utf8')) as State } catch { /* neu */ }
    this.state.devices ??= []
  }

  private async save(): Promise<void> {
    await fs.mkdir(path.dirname(this.opts.file), { recursive: true })
    await fs.writeFile(this.opts.file, JSON.stringify(this.state, null, 2), { mode: 0o600 })
  }

  get running(): boolean { return this.server !== null }
  get active(): boolean { return this.state.active === true }

  /** Schaltet den Handy-Zugang dauerhaft an oder aus */
  async setActive(on: boolean): Promise<void> {
    this.state.active = on
    await this.save()
    if (on) await this.start()
    else this.stop()
  }
  get devices() { return this.state.devices.map(({ id, name, added, seen }) => ({ id, name, added, seen })) }

  /** Neuer Kopplungsschlüssel; alte Geräte bleiben gekoppelt, wenn keepDevices */
  async newKey(keepDevices = true): Promise<string> {
    const key = crypto.randomBytes(32).toString('base64url')
    this.state.keyHash = sha(key)
    if (!keepDevices) this.state.devices = []
    this.freshKey = key
    await this.save()
    return key
  }

  /** Kopplungs-Link (nur solange der Schlüssel in diesem Lauf erzeugt wurde) */
  async pairLink(): Promise<{ url: string | null; address: string | null }> {
    const address = tailscaleAddress()
    if (!this.freshKey) await this.newKey(true)
    const host = address ?? 'localhost'
    return { url: `http://${host}:${this.port}/#koppeln=${this.freshKey}`, address }
  }

  async removeDevice(id: string): Promise<void> {
    this.state.devices = this.state.devices.filter((d) => d.id !== id)
    await this.save()
  }

  start(): Promise<void> {
    if (this.server) return Promise.resolve()
    const server = http.createServer((req, res) => void this.route(req, res).catch((e) => {
      this.opts.log?.(`Handy-Zugang: ${(e as Error).message}`)
      if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: 'Fehler am Mac' }))
    }))
    // Erreichbar über alle Netze, aber route() antwortet nur Tailscale und dem Mac selbst.
    return new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(this.port, () => { this.server = server; resolve() })
    })
  }

  stop(): void {
    for (const c of this.clients) c.end()
    this.clients.clear()
    this.server?.close()
    this.server = null
  }

  /** Ereignis an alle verbundenen Handys */
  broadcast(event: string, payload: unknown): void {
    if (!this.clients.size) return
    const data = `event: ${event}\ndata: ${JSON.stringify(payload ?? null)}\n\n`
    for (const c of this.clients) c.write(data)
  }

  private device(req: http.IncomingMessage) {
    const tok = (req.headers.cookie ?? '').split(/;\s*/).find((c) => c.startsWith('helios_geraet='))?.slice(14)
    if (!tok) return null
    const h = sha(tok)
    return this.state.devices.find((d) => crypto.timingSafeEqual(Buffer.from(d.tokenHash), Buffer.from(h))) ?? null
  }

  private async route(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    if (!isTailnetOrLocal(req.socket.remoteAddress)) { req.socket.destroy(); return }
    const url = new URL(req.url ?? '/', 'http://x')
    const sec = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'Cache-Control': 'no-store' }
    const json = (code: number, body: unknown) => { res.writeHead(code, { ...sec, 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)) }

    if (url.pathname.startsWith('/api/')) {
      // Gegen fremde Seiten im Browser des Handys: nur Anfragen von dieser Seite selbst
      if (req.method === 'POST' && req.headers['x-helios'] !== '1') return json(403, { error: 'nicht erlaubt' })
      if (url.pathname === '/api/koppeln' && req.method === 'POST') return this.pair(req, res, json)
      const dev = this.device(req)
      if (!dev) return json(401, { error: 'nicht gekoppelt' })
      dev.seen = new Date().toISOString()
      if (url.pathname === '/api/ereignisse') return this.events(req, res, sec)
      if (url.pathname === '/api/aufruf' && req.method === 'POST') {
        // Anhänge (Fotos, Videos) dürfen groß sein; alles andere klein
        const body = JSON.parse(await readBody(req, 72_000_000)) as { name?: unknown; args?: unknown }
        const name = String(body.name ?? '')
        const args = Array.isArray(body.args) ? body.args : []
        if (MAC_ONLY.has(name)) return json(403, { error: 'Das geht nur am Mac.' })
        const fn = this.opts.handlers.get(name)
        if (!fn) return json(404, { error: 'unbekannt' })
        if (name === 'settings:update') args[0] = remoteSettingsPatch(args[0])
        try {
          return json(200, { ok: true, value: (await fn(...args)) ?? null })
        } catch (e) {
          return json(200, { ok: false, error: (e as Error).message })
        }
      }
      return json(404, { error: 'unbekannt' })
    }
    return this.serveStatic(url.pathname, res, sec)
  }

  private async pair(req: http.IncomingMessage, res: http.ServerResponse, json: (c: number, b: unknown) => void): Promise<void> {
    if (Date.now() < this.blockedUntil) return json(429, { error: 'Zu viele Versuche. Warte eine Minute.' })
    const body = JSON.parse(await readBody(req)) as { key?: unknown; name?: unknown }
    const key = String(body.key ?? '')
    const ok = !!this.state.keyHash && key.length > 20 &&
      crypto.timingSafeEqual(Buffer.from(sha(key)), Buffer.from(this.state.keyHash))
    if (!ok) {
      if (++this.fails >= 5) { this.blockedUntil = Date.now() + 60_000; this.fails = 0 }
      return json(401, { error: 'Kopplungs-Link ungültig. Erzeuge am Mac mit /phone einen neuen.' })
    }
    this.fails = 0
    const token = crypto.randomBytes(32).toString('base64url')
    const now = new Date().toISOString()
    const name = String(body.name ?? 'Handy').slice(0, 40) || 'Handy'
    this.state.devices.push({ id: crypto.randomBytes(6).toString('hex'), tokenHash: sha(token), name, added: now, seen: now })
    await this.save()
    this.opts.log?.(`Handy-Zugang: neues Gerät gekoppelt (${name})`)
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Set-Cookie': `helios_geraet=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=31536000`
    })
    res.end(JSON.stringify({ ok: true }))
  }

  private events(req: http.IncomingMessage, res: http.ServerResponse, sec: Record<string, string>): void {
    res.writeHead(200, { ...sec, 'Content-Type': 'text/event-stream', Connection: 'keep-alive' })
    res.write(': hallo\n\n')
    this.clients.add(res)
    const ping = setInterval(() => res.write(': ping\n\n'), 25_000)
    req.on('close', () => { clearInterval(ping); this.clients.delete(res) })
  }

  private async serveStatic(p: string, res: http.ServerResponse, sec: Record<string, string>): Promise<void> {
    if (this.opts.devUrl) {
      // Entwicklung: Dateien vom Vite-Server holen
      const r = await fetch(new URL(p === '/' ? '/' : p, this.opts.devUrl))
      const type = r.headers.get('content-type') ?? 'application/octet-stream'
      res.writeHead(r.status, { ...sec, 'Content-Type': type })
      res.end(Buffer.from(await r.arrayBuffer()))
      return
    }
    const rel = path.normalize(decodeURIComponent(p === '/' ? '/index.html' : p)).replace(/^(\.\.[/\\])+/, '')
    const file = path.join(this.opts.staticDir, rel)
    if (!file.startsWith(path.resolve(this.opts.staticDir))) { res.writeHead(404); res.end(); return }
    try {
      const data = await fs.readFile(file)
      res.writeHead(200, { ...sec, 'Content-Type': MIME[path.extname(file)] ?? 'application/octet-stream' })
      res.end(data)
    } catch {
      res.writeHead(404, sec)
      res.end('nicht gefunden')
    }
  }
}

function readBody(req: http.IncomingMessage, max = 1_000_000): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks: Buffer[] = []
    req.on('data', (c: Buffer) => {
      size += c.length
      if (size > max) { reject(new Error('zu groß')); req.destroy(); return }
      chunks.push(c)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8') || '{}'))
    req.on('error', reject)
  })
}

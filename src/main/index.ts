// Electron-Hauptprozess: Fenster, sichere Voreinstellungen und die Brücke (IPC) zur Oberfläche.

import { app, BrowserWindow, clipboard, dialog, ipcMain, Notification, safeStorage, shell } from 'electron'
import { execFile } from 'node:child_process'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { AnswerDepth, GoogleStatus, HeliosEvents, MemoryEntry, MemoryKind, ProviderCheck, ProviderId, Quote, Routine, RotStatus, Settings, TresorField } from '../shared/types'
import { HeliosCore, type Emit } from './kern/core'
import { sanitizeAnswer } from './kern/antworten'
import { ClaudeCodeProvider, cleanEnv, findClaude } from './gehirn/claudeCode'
import { GeminiProvider, listGeminiModels } from './gehirn/gemini'
import { SecretStore } from './speicher/secrets'
import { ChatStore, SettingsStore } from './speicher/store'
import { detectVaults, VaultService } from './obsidian/vault'
import { HeliosMcpServer } from './werkzeuge/mcpServer'
import { GoogleAccounts, GoogleAuth, GoogleError, localTimeZone } from './google'
import { findClientFile, readClientFile, type ClientFile } from './google/clientdatei'
import { b64url, buildMime } from './google/gmail'
import { EmailCode, RevealBox, RotStore, RotError, type Keychain } from './rot'
import { BoerseStore, QuoteSource } from './boerse'
import { PLUS500_URL } from './boerse/zettel'
import { AutoScheduler, AutoStore, nextRun } from './automatisierung'
import { autoExtension, boerseExtension, rotExtension } from './kern/bausteine'
import { safeFileName } from './obsidian/vault'
import QRCode from 'qrcode'
import { promises as fs } from 'node:fs'
import { FernServer, type Handler } from './fern/server'
import { findExports, loadExport, writeArchive } from './obsidian/archiv'
import { attachmentPath, kindOf, saveAttachment } from './obsidian/anhaenge'
import type { Attachment } from '../shared/types'

const here = path.dirname(fileURLToPath(import.meta.url))
let win: BrowserWindow | null = null
/** Stufe 7: Handy-Zugang (Ereignisse gehen auch ans Handy) */
let fern: FernServer | null = null

const emit: Emit = (event, payload) => {
  if (win && !win.isDestroyed()) win.webContents.send(`helios:event:${event}`, payload)
  fern?.broadcast(event, payload)
}

async function boot(): Promise<void> {
  const data = app.getPath('userData')
  const settings = new SettingsStore(path.join(data, 'einstellungen.json'))
  await settings.load()
  const secrets = new SecretStore(path.join(data, 'geheimnisse.json'))
  await secrets.load()
  const chats = new ChatStore(path.join(data, 'chats'))
  const vault = new VaultService(() => settings.get().vaultPath)
  const providers = {
    'claude-code': new ClaudeCodeProvider(() => settings.get().claudeCode, path.join(data, 'claude-arbeitsordner')),
    gemini: new GeminiProvider(() => secrets.get('geminiKey'), () => settings.get().gemini.model)
  }
  const mcp = new HeliosMcpServer()
  app.on('will-quit', () => mcp.stop())
  // Google: Anmeldung im Standardbrowser, nur über https zu accounts.google.com
  const googleAuth = new GoogleAuth(secrets, async (url) => {
    if (!url.startsWith('https://accounts.google.com/')) throw new Error('Unerwartete Anmeldeadresse')
    await shell.openExternal(url)
  })
  // Stufe 5a: mehrere Konten; Liste in den Einstellungen, Zugänge im Schlüsselbund
  const google = new GoogleAccounts(googleAuth, secrets, {
    get: () => ({ accounts: settings.get().google.accounts ?? [], defaultId: settings.get().google.defaultId ?? null }),
    save: async (accounts, defaultId) => {
      const def = accounts.find((a) => a.id === defaultId) ?? accounts[0]
      await settings.update({ google: { accounts, defaultId: def?.id ?? null, email: def?.email ?? null } })
    }
  })
  if (await google.migrate(settings.get().google.email)) console.log('Google: Verbindung aus Stufe 4a als erstes Konto übernommen')

  // ---------- Stufe 4b: Stufe Rot, Börse, Automatisierung ----------
  const keychain: Keychain = {
    wrap: (b) => {
      if (!safeStorage.isEncryptionAvailable()) throw new RotError('Schlüsselbund nicht verfügbar')
      return safeStorage.encryptString(b.toString('base64')).toString('base64')
    },
    unwrap: (s) => Buffer.from(safeStorage.decryptString(Buffer.from(s, 'base64')), 'base64')
  }
  const rotStore = new RotStore(path.join(data, 'tresor.json'), keychain)
  await rotStore.load()
  const emailCode = new EmailCode({
    address: () => google.default()?.email ?? null,
    send: async (to, subject, text) => {
      await google.api(google.pick()).request('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
        method: 'POST',
        json: { raw: b64url(buildMime({ to: [to], cc: [], subject, text })) }
      })
    }
  })
  const reveal = new RevealBox()
  const rotStatus = (): RotStatus => ({
    setUp: rotStore.isSetUp(), windowLeft: rotStore.windowLeft(), lockedFor: rotStore.lockedFor(), entries: rotStore.list(), emailReady: emailCode.ready()
  })
  const rotDeps = { store: rotStore, code: emailCode, reveal, changed: () => emit('rot:changed', rotStatus()) }

  const boerse = new BoerseStore(path.join(data, 'boerse.json'), async (md) => {
    if ((await vault.status()).agentFolderReady) await vault.writeAgentFile(['Börse', 'Übersicht.md'], md)
  })
  await boerse.load()
  const quotes = new QuoteSource()
  const boerseDeps = { quotes, store: boerse, broker: () => null, rot: rotDeps, changed: (d: ReturnType<typeof boerse.data>) => emit('boerse:changed', d), openPlus500: () => shell.openExternal(PLUS500_URL) }

  const autoStore = new AutoStore(path.join(data, 'automatisierung.json'))
  await autoStore.load()
  const autoChanged = (list: Routine[]) => emit('auto:changed', list)

  const core = new HeliosCore(settings, chats, vault, providers, emit, undefined, {
    home: os.homedir(),
    workDir: path.join(data, 'arbeitsordner'),
    // Der App-Ordner enthält die verschlüsselten Schlüssel und die Chats: für Werkzeuge gesperrt.
    blockedDirs: [data],
    mcp,
    google,
    timeZone: localTimeZone(),
    team: true,
    extensions: [rotExtension(rotDeps), boerseExtension(boerseDeps), autoExtension(autoStore, () => new Date(), autoChanged)]
  })

  const scheduler = new AutoScheduler(
    autoStore,
    async (r) => {
      if (core.isBusy()) return { status: 'busy', text: '', chatId: null }
      const chat = await core.createChat(settings.get().projects.some((p) => p.id === r.projectId) ? r.projectId : settings.get().projects[0]?.id)
      core.log('info', `Automatisierung „${r.name}“ startet`)
      const res = await core.send(chat.id, `[Automatisierung „${r.name}“] ${r.auftrag}`, 'normal', { auto: true, title: r.name })
      if (!res.ok) return { status: res.code === 'BUSY' ? 'busy' : 'fehler', text: res.message, chatId: chat.id }
      const last = (await core.getChat(chat.id))?.messages.at(-1)
      return { status: last?.error ? 'fehler' : 'ok', text: last?.error ?? last?.text ?? '', chatId: chat.id }
    },
    async (r, res) => {
      let note: string | null = null
      if ((await vault.status()).agentFolderReady) {
        const d = new Date()
        const p2 = (n: number) => String(n).padStart(2, '0')
        const stamp = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`
        const time = `${p2(d.getHours())}-${p2(d.getMinutes())}`
        const body = ['---', 'typ: helios-automatisierung', `automatisierung: ${r.name}`, `datum: ${stamp}`, `status: ${res.status}`, '---', '', `# ${r.name} · ${stamp}`, '', res.text || '(keine Antwort)', ''].join('\n')
        note = await vault.writeAgentFile(['Automatisierung', safeFileName(r.name), `${stamp} ${time}.md`], body).catch(() => null)
      }
      core.log(res.status === 'ok' ? 'info' : 'error', `Automatisierung „${r.name}“ ${res.status === 'ok' ? 'fertig' : 'fehlgeschlagen'}${note ? ` (${note})` : ''}`)
      if (Notification.isSupported()) {
        const n = new Notification({ title: `Helios: ${r.name}`, body: (res.text || 'Fertig.').replace(/[#*_`>]/g, '').replace(/\s+/g, ' ').slice(0, 180), silent: false })
        n.on('click', () => { win?.show(); win?.focus() })
        n.show()
      }
      return note
    },
    autoChanged
  )
  scheduler.start()
  app.on('will-quit', () => scheduler.stop())

  /** Alle Funktionen der Oberfläche; der Handy-Zugang nutzt dieselben (mit Sperrliste) */
  const handlers = new Map<string, Handler>()
  const handle = <A extends unknown[], R>(name: string, fn: (...args: A) => Promise<R> | R) => {
    const wrapped = async (...args: unknown[]) => {
      try {
        return await fn(...(args as A))
      } catch (e) {
        // Hinweise (z. B. „Einstellungen › Google …“) mit in die Meldung nehmen
        const hint = (e as { hint?: unknown }).hint
        if (e instanceof Error && typeof hint === 'string' && hint) throw new Error(`${e.message} ${hint}`)
        throw e
      }
    }
    handlers.set(name, wrapped)
    ipcMain.handle(`helios:${name}`, (_e, ...args) => wrapped(...args))
  }

  // Stufe 7: Handy-Zugang über Tailscale
  fern = new FernServer({
    file: path.join(data, 'handy.json'),
    handlers,
    staticDir: path.join(here, '../renderer'),
    devUrl: process.env.ELECTRON_RENDERER_URL,
    log: (t) => core.log('info', t)
  })
  await fern.load()
  const fernInfo = async () => {
    const f = fern!
    const link = f.active ? await f.pairLink() : { url: null, address: null }
    return {
      active: f.active,
      running: f.running,
      address: link.address,
      url: link.address ? link.url : null,
      qr: link.address && link.url ? await QRCode.toDataURL(link.url, { margin: 1, width: 360, color: { dark: '#000000', light: '#ffffff' } }) : null,
      devices: f.devices
    }
  }
  if (fern.active) await fern.start().catch((e) => core.log('warn', `Handy-Zugang startet nicht: ${(e as Error).message}`))
  app.on('will-quit', () => fern?.stop())
  handle('fern:info', fernInfo)
  handle('fern:setActive', async (on: boolean) => { await fern!.setActive(on === true); return fernInfo() })
  handle('fern:newKey', async () => { await fern!.newKey(false); return fernInfo() })
  handle('fern:removeDevice', async (id: string) => { await fern!.removeDevice(String(id)); return fernInfo() })

  handle('settings:get', () => settings.get())
  handle('settings:update', async (patch: Partial<Settings>) => {
    const before = settings.get()
    const next = await settings.update(sanitizeSettingsPatch(patch))
    if (patch.provider && patch.provider !== before.provider) {
      core.log('info', `Gehirn gewechselt: ${patch.provider === 'gemini' ? 'Gemini' : 'Claude Code'}`)
    }
    return next
  })
  handle('project:add', (name: string) => core.addProject(String(name)))
  handle('project:get', (id: string) => core.projectInfo(String(id)))
  handle('project:toggleTask', (id: string, nr: number, done: boolean) => core.toggleTask(String(id), Number(nr), done === true))
  handle('project:addTask', (id: string, text: string, due?: string) =>
    core.addTask(String(id), String(text ?? ''), typeof due === 'string' && due ? due : undefined))
  handle('project:setGoal', (id: string, goal: string, due: string | null) =>
    core.setProjectGoal(String(id), String(goal ?? ''), typeof due === 'string' && due ? due : null))
  handle('learn:due', () => core.dueCards())

  handle('chat:create', (projectId?: string) => core.createChat(projectId))
  handle('chat:list', () => core.listChats())
  handle('chat:get', (id: string) => core.getChat(String(id)))
  handle('chat:send', async (id: string, text: string, depth: AnswerDepth, attachments?: unknown) =>
    core.send(String(id), String(text ?? ''), depthOf(depth), { attachments: await checkAttachments(attachments) }))
  // Stufe 8: Anhänge (Fotos, Audio, Video, Dateien) landen in Obsidian unter Agent/Anhänge/
  handle('attach:upload', async (name: string, mime: string, base64: string) => {
    if (!(await vault.status()).agentFolderReady) throw new Error('Für Anhänge erst Obsidian einrichten (/settings › Obsidian).')
    const a = await saveAttachment(vault.agentPath(), String(name ?? 'Anhang'), String(mime ?? ''), String(base64 ?? ''))
    core.log('info', `Anhang gespeichert: ${a.rel}`)
    return a
  })
  /** Nur Anhänge, die wirklich in Agent/Anhänge/ liegen; Größe und Art ermittelt Helios selbst */
  async function checkAttachments(raw: unknown): Promise<Attachment[]> {
    const root = settings.get().vaultPath
    if (!Array.isArray(raw) || !root) return []
    const out: Attachment[] = []
    for (const r of raw.slice(0, 10) as Partial<Attachment>[]) {
      const rel = String(r?.rel ?? '')
      const abs = attachmentPath(root, rel)
      const st = await fs.stat(abs).catch(() => null)
      if (!st?.isFile()) continue
      const mime = String(r?.mime ?? 'application/octet-stream')
      out.push({ rel, name: String(r?.name ?? path.basename(abs)).slice(0, 80), mime, size: st.size, kind: kindOf(mime) })
    }
    return out
  }
  handle('chat:cancel', () => core.cancel())
  handle('chat:answer', (id: string, answer: unknown) => {
    const a = sanitizeAnswer(answer)
    if (a) core.answerInteraction(String(id), a)
  })
  handle('chat:pendingInteraction', () => core.pendingInteraction())
  handle('chat:setLearnMode', (id: string, on: boolean) => core.setLearnMode(String(id), on === true))
  handle('chat:consentGemini', (id: string) => core.consentGemini(String(id)))
  handle('chat:respondProposal', (chatId: string, messageId: string, proposalId: string, accept: boolean, kind: MemoryKind) =>
    core.respondProposal(String(chatId), String(messageId), String(proposalId), Boolean(accept), kind === 'fakten' ? 'fakten' : 'vorlieben'))

  handle('memory:list', () => core.listMemory())
  handle('memory:add', (kind: MemoryKind, text: string) => core.addMemory(kind === 'fakten' ? 'fakten' : 'vorlieben', String(text)))
  handle('memory:edit', (entry: MemoryEntry, text: string | null) => core.editMemory(entry, text === null ? null : String(text)))

  handle('log:list', () => core.recentLogs())

  handle('vault:status', () => vault.status())
  handle('vault:detect', () => detectVaults(os.homedir()))
  handle('vault:choose', async () => {
    const r = await dialog.showOpenDialog(win!, { title: 'Obsidian-Vault auswählen', properties: ['openDirectory'] })
    return r.canceled ? null : r.filePaths[0]
  })
  handle('vault:setup', async () => {
    const created = await vault.ensureStructure()
    core.log('info', created.length ? `Obsidian eingerichtet: ${created.length} Ordner/Dateien in Agent/ angelegt` : 'Obsidian: Agent/ war bereits eingerichtet')
    for (const p of settings.get().projects) await vault.ensureProjectFolder(p.name)
    return created
  })
  // Stufe 8: alte Chats aus Claude und ChatGPT (Datenexport) nach Obsidian
  const downloads = path.join(os.homedir(), 'Downloads')
  handle('archiv:find', () => findExports(downloads))
  handle('archiv:import', async (source: string) => {
    if (!(await vault.status()).agentFolderReady) throw new Error('Erst Obsidian einrichten (/settings › Obsidian).')
    let file: string
    if (source === 'waehlen') {
      const r = await dialog.showOpenDialog(win!, { title: 'Datenexport von Claude oder ChatGPT wählen', properties: ['openFile', 'openDirectory'], filters: [{ name: 'Export', extensions: ['zip', 'json'] }] })
      if (r.canceled || !r.filePaths[0]) return null
      file = r.filePaths[0]
    } else {
      const name = path.basename(String(source))
      if (!(await findExports(downloads)).some((x) => x.name === name)) throw new Error('Datei nicht gefunden.')
      file = path.join(downloads, name)
    }
    const chats = await loadExport(file)
    const res = await writeArchive(vault.agentPath(), chats)
    core.log('info', `Archiv: ${res.total} Chats aus ${res.source} in ${res.folder} (${res.written} neu/geändert)`)
    return res
  })
  handle('vault:openNote', async (rel: string) => {
    if (typeof rel !== 'string' || !rel.startsWith('Agent/')) throw new Error('Nur Notizen in Agent/ können geöffnet werden')
    const abs = vault.agentPath(...rel.split('/').slice(1))
    await shell.openExternal(`obsidian://open?path=${encodeURIComponent(abs)}`)
  })

  const googleStatus = (): GoogleStatus => ({
    configured: google.configured(),
    connected: google.connected(),
    email: google.default()?.email ?? null,
    missing: google.missing,
    accounts: google.status()
  })
  handle('google:status', () => googleStatus())
  handle('google:setClient', async (id: string, secret: string) => {
    const hadAccounts = google.status().length > 0
    await google.setClient(String(id ?? ''), String(secret ?? ''))
    core.log('info', 'Google: Client-ID und Clientschlüssel sicher im Schlüsselbund gespeichert')
    if (hadAccounts && !google.status().length) core.log('warn', 'Google: neuer Client, alle Konten wurden getrennt. Bitte neu verbinden.')
    return googleStatus()
  })
  // Client-Datei aus der Google Console: Pfad bleibt hier, der Schlüssel geht nie an die Oberfläche
  let clientFile: ClientFile | null = null
  handle('google:findClientFile', async () => {
    clientFile = await findClientFile(app.getPath('downloads'))
    return clientFile ? { name: clientFile.name, modified: clientFile.modified } : null
  })
  handle('google:importClientFile', async (source: unknown, trash: unknown) => {
    let file = source === 'gefunden' ? clientFile?.file : undefined
    if (source === 'waehlen') {
      const r = await dialog.showOpenDialog(win!, {
        title: 'Google-Client-Datei wählen',
        defaultPath: app.getPath('downloads'),
        filters: [{ name: 'Google-Client-Datei', extensions: ['json'] }],
        properties: ['openFile']
      })
      if (r.canceled || !r.filePaths[0]) return googleStatus()
      file = r.filePaths[0]
    }
    if (!file) throw new GoogleError('Keine Client-Datei gefunden.')
    const c = await readClientFile(file)
    const hadAccounts = google.status().length > 0
    await google.setClient(c.id, c.secret)
    core.log('info', `Google: Client aus ${path.basename(file)} sicher im Schlüsselbund gespeichert`)
    if (hadAccounts && !google.status().length) core.log('warn', 'Google: neuer Client, alle Konten wurden getrennt. Bitte neu verbinden.')
    if (trash === true) {
      await shell.trashItem(file).then(
        () => core.log('info', 'Google: Client-Datei in den Papierkorb gelegt'),
        () => core.log('warn', `Google: ${path.basename(file!)} konnte nicht in den Papierkorb, bitte selbst löschen`)
      )
    }
    clientFile = null
    return googleStatus()
  })
  handle('google:connect', async () => {
    core.log('info', 'Google: Anmeldung im Browser geöffnet')
    const a = await google.add()
    core.log('confirm', `Google-Konto verbunden: ${google.label(a)}`)
    if (google.missing.length) core.log('warn', `Google: ${google.missing.length} Berechtigungen nicht erteilt`)
    return googleStatus()
  })
  handle('google:cancel', () => googleAuth.cancelLogin())
  handle('google:disconnect', async (id: string) => {
    const a = google.status().find((x) => x.id === id)
    if (!a) throw new GoogleError('Konto nicht gefunden.')
    await google.remove(a.id)
    core.log('info', `Google-Konto getrennt, Zugang bei Google widerrufen: ${a.email}`)
    return googleStatus()
  })
  handle('google:rename', async (id: string, name: string) => {
    await google.rename(String(id ?? ''), String(name ?? ''))
    return googleStatus()
  })
  handle('google:setDefault', async (id: string) => {
    await google.setDefault(String(id ?? ''))
    core.log('info', `Google: Standardkonto ist jetzt ${google.default()?.email ?? '–'}`)
    return googleStatus()
  })

  // ---------- Stufe Rot ----------
  const pwArg = (v: unknown) => (typeof v === 'string' ? v.slice(0, 200) : '')
  const rotChanged = () => { const st = rotStatus(); emit('rot:changed', st); return st }
  handle('rot:status', () => rotStatus())
  handle('rot:setup', async (pw: string) => {
    const recoveryKey = await rotStore.setup(pwArg(pw))
    core.log('confirm', 'Stufe Rot: Masterpasswort eingerichtet (nur als sicherer Hash gespeichert)')
    return { recoveryKey, status: rotChanged() }
  })
  handle('rot:change', async (oldPw: string, newPw: string) => {
    await rotStore.changePassword(pwArg(oldPw), pwArg(newPw))
    core.log('confirm', 'Stufe Rot: Masterpasswort geändert')
    return rotChanged()
  })
  handle('rot:resetRecovery', async (key: string, newPw: string) => {
    await rotStore.resetWithRecoveryKey(String(key ?? '').slice(0, 60), pwArg(newPw))
    core.log('confirm', 'Stufe Rot: neues Masterpasswort mit dem Notfallschlüssel gesetzt')
    return rotChanged()
  })
  handle('rot:resetEmailStart', async () => {
    if (!rotStore.isSetUp()) throw new Error('Noch kein Masterpasswort eingerichtet')
    const to = await emailCode.start('reset', 'Neues Masterpasswort für Helios')
    core.log('info', `Stufe Rot: Code für ein neues Masterpasswort an ${to} gesendet`)
    return to
  })
  handle('rot:resetEmail', async (code: string, newPw: string) => {
    if (!emailCode.verify('reset', String(code ?? ''))) throw new Error('Code falsch oder abgelaufen')
    await rotStore.resetAfterEmailCode(pwArg(newPw))
    core.log('confirm', 'Stufe Rot: neues Masterpasswort nach E-Mail-Code gesetzt')
    return rotChanged()
  })
  handle('rot:lock', () => { rotStore.lock(); core.log('info', 'Stufe Rot gesperrt'); return rotChanged() })
  handle('tresor:get', (id: string, pw: string) => rotStore.get(String(id), pwArg(pw)))
  handle('tresor:save', async (entry: { id?: string; name: string; fields: (TresorField & { value: string })[] }, pw: string) => {
    const fields = Array.isArray(entry?.fields) ? entry.fields.map((f, i) => ({ key: String(f.key || `f${i}`).slice(0, 30), label: String(f.label ?? ''), secret: f.secret === true, value: String(f.value ?? '') })) : []
    const saved = await rotStore.save({ id: typeof entry?.id === 'string' ? entry.id : undefined, name: String(entry?.name ?? ''), fields }, pwArg(pw))
    core.log('info', `Tresor: „${saved.name}“ gespeichert`)
    rotChanged()
    return saved
  })
  handle('tresor:delete', async (id: string, pw: string) => {
    await rotStore.remove(String(id), pwArg(pw))
    core.log('info', 'Tresor: Eintrag gelöscht')
    return rotChanged()
  })
  handle('tresor:reveal', (token: string) => reveal.get(String(token)))
  // In die Zwischenablage, nach 30 s wieder leeren (wenn dort noch derselbe Text steht)
  handle('tresor:copy', (value: string | null, token?: string) => {
    const v = typeof token === 'string' && token ? reveal.get(token) : typeof value === 'string' ? value : null
    if (!v) return false
    clipboard.writeText(v)
    setTimeout(async () => { if ((await clipboard.readText()) === v) clipboard.clear() }, 30_000)
    return true
  })

  // ---------- Börse ----------
  handle('boerse:data', () => boerse.data())
  handle('boerse:quotes', async (symbols?: string[]) => {
    const list = Array.isArray(symbols) ? symbols.map(String).slice(0, 40) : boerse.data().watchlist.map((w) => w.symbol)
    const out: Quote[] = []
    for (const s of list) {
      try { out.push(await quotes.quote(s)) } catch { /* fehlt dann in der Anzeige */ }
    }
    return out
  })
  handle('boerse:watch', async (add: string[], remove: string[]) => {
    const found: { symbol: string; name: string }[] = []
    for (const a of (Array.isArray(add) ? add : []).map(String).slice(0, 5)) {
      const q = await quotes.resolve(a)
      found.push({ symbol: q.symbol, name: q.name })
    }
    const d = await boerse.watch(found, (Array.isArray(remove) ? remove : []).map(String))
    emit('boerse:changed', d)
    return d
  })
  handle('boerse:zettelStatus', async (id: unknown, status: unknown) => {
    if (typeof id !== 'string' || (status !== 'ausgefuehrt' && status !== 'verworfen')) throw new Error('Ungültiger Zettel')
    const z = await boerse.setZettelStatus(id, status)
    core.log('info', `Order-Zettel ${z.id}: ${status === 'ausgefuehrt' ? 'in Plus500 ausgeführt' : 'verworfen'}`)
    const d = boerse.data()
    emit('boerse:changed', d)
    return d
  })
  handle('boerse:openPlus500', () => shell.openExternal(PLUS500_URL))
  handle('boerse:resetMuster', async () => {
    await boerse.resetMuster()
    core.log('info', 'Musterdepot zurückgesetzt (10.000 € Spielgeld)')
    const d = boerse.data()
    emit('boerse:changed', d)
    return d
  })

  // ---------- Automatisierung ----------
  const autoList = () => autoStore.list().map((r) => ({ ...r, next: nextRun(r, new Date())?.toISOString() ?? null }))
  handle('auto:list', () => autoList())
  handle('auto:setActive', async (id: string, on: boolean) => {
    const r = await autoStore.update(String(id), { aktiv: on === true })
    core.log('info', `Automatisierung „${r.name}“ ${r.aktiv ? 'fortgesetzt' : 'pausiert'}`)
    autoChanged(autoStore.list())
    return autoList()
  })
  handle('auto:remove', async (id: string) => {
    const r = autoStore.find(String(id))
    await autoStore.remove(String(id))
    if (r) core.log('info', `Automatisierung „${r.name}“ gelöscht`)
    autoChanged(autoStore.list())
    return autoList()
  })
  handle('auto:runNow', async (id: string) => {
    const res = await scheduler.runNow(String(id))
    if (res.status === 'busy') throw new Error('Helios arbeitet gerade an etwas anderem. Versuch es gleich nochmal.')
    return autoList()
  })

  handle('secrets:status', () => ({ geminiKey: secrets.has('geminiKey') }))
  handle('secrets:setGeminiKey', async (key: string | null) => {
    const v = typeof key === 'string' ? key.trim() : null
    await secrets.set('geminiKey', v || null)
    core.log('info', v ? 'Gemini-Schlüssel sicher im Schlüsselbund gespeichert' : 'Gemini-Schlüssel entfernt')
  })
  handle('gemini:models', async () => {
    const key = secrets.get('geminiKey')
    if (!key) throw new Error('Kein Gemini-Schlüssel hinterlegt')
    return listGeminiModels(key)
  })
  handle('provider:check', async (id: ProviderId): Promise<ProviderCheck> => {
    if (id === 'gemini') {
      const key = secrets.get('geminiKey')
      if (!key) return { ok: false, detail: 'Kein Schlüssel hinterlegt' }
      try {
        const models = await listGeminiModels(key)
        return { ok: true, detail: `Schlüssel gültig, ${models.length} Modelle verfügbar` }
      } catch (e) {
        return { ok: false, detail: e instanceof Error ? e.message : String(e) }
      }
    }
    const bin = await findClaude(settings.get().claudeCode.path)
    if (!bin) return { ok: false, detail: 'Claude Code nicht gefunden' }
    const version = await new Promise<string>((resolve) =>
      execFile(bin, ['--version'], { timeout: 10000, env: cleanEnv(bin) },(err, out) => resolve(err ? '' : String(out).trim()))
    )
    return version ? { ok: true, detail: `${version} · ${bin}` } : { ok: false, detail: `Gefunden unter ${bin}, aber nicht startbar` }
  })
  handle('app:openExternal', async (url: string) => {
    if (typeof url === 'string' && /^https:\/\//.test(url)) await shell.openExternal(url)
  })

  core.log('info', 'Helios gestartet')
}

function depthOf(d: unknown): AnswerDepth {
  return d === 'more' || d === 'full' ? d : 'normal'
}

/** Nur bekannte Felder mit gültigen Werten übernehmen. */
function sanitizeSettingsPatch(p: Partial<Settings>): Partial<Settings> {
  const out: Partial<Settings> = {}
  if (typeof p.setupDone === 'boolean') out.setupDone = p.setupDone
  if (p.provider === 'claude-code' || p.provider === 'gemini') out.provider = p.provider
  if (p.animation && ['calm', 'live', 'power', 'max'].includes(p.animation)) out.animation = p.animation
  if (p.tempo === 'schnell' || p.tempo === 'gruendlich') out.tempo = p.tempo
  if (typeof p.autoSwitch === 'boolean') out.autoSwitch = p.autoSwitch
  if (p.vaultPath === null || typeof p.vaultPath === 'string') out.vaultPath = p.vaultPath ? path.resolve(p.vaultPath) : null
  if (p.claudeCode) out.claudeCode = { path: String(p.claudeCode.path ?? ''), model: String(p.claudeCode.model ?? '') } as Settings['claudeCode']
  if (p.gemini) out.gemini = { model: String(p.gemini.model ?? ''), sendMemory: Boolean(p.gemini.sendMemory) } as Settings['gemini']
  if (typeof p.activeProjectId === 'string') out.activeProjectId = p.activeProjectId
  if (typeof p.leftPanelOpen === 'boolean') out.leftPanelOpen = p.leftPanelOpen
  if (typeof p.rightPanelOpen === 'boolean') out.rightPanelOpen = p.rightPanelOpen
  return out
}

function createWindow(): void {
  win = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 720,
    minHeight: 640,
    title: 'Helios',
    backgroundColor: '#000000',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    show: false,
    webPreferences: {
      preload: path.join(here, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true
    }
  })
  win.once('ready-to-show', () => win?.show())
  // Keine fremden Seiten im App-Fenster; Links öffnen im Browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e) => e.preventDefault())

  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else void win.loadFile(path.join(here, '../renderer/index.html'))
}

app.whenReady().then(async () => {
  await boot()
  createWindow()
  app.on('activate', () => BrowserWindow.getAllWindows().length === 0 && createWindow())
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

export type { HeliosEvents }

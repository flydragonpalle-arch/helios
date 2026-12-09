// Electron-Hauptprozess: Fenster, sichere Voreinstellungen und die Brücke (IPC) zur Oberfläche.

import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { execFile } from 'node:child_process'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { AnswerDepth, GoogleStatus, HeliosEvents, MemoryEntry, MemoryKind, ProviderCheck, ProviderId, Settings } from '../shared/types'
import { HeliosCore, type Emit } from './kern/core'
import { sanitizeAnswer } from './kern/antworten'
import { ClaudeCodeProvider, cleanEnv, findClaude } from './gehirn/claudeCode'
import { GeminiProvider, listGeminiModels } from './gehirn/gemini'
import { SecretStore } from './speicher/secrets'
import { ChatStore, SettingsStore } from './speicher/store'
import { detectVaults, VaultService } from './obsidian/vault'
import { HeliosMcpServer } from './werkzeuge/mcpServer'
import { GoogleApi, GoogleAuth, GoogleError, localTimeZone } from './google'

const here = path.dirname(fileURLToPath(import.meta.url))
let win: BrowserWindow | null = null

const emit: Emit = (event, payload) => {
  if (win && !win.isDestroyed()) win.webContents.send(`helios:event:${event}`, payload)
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
  const google = new GoogleApi(googleAuth)
  const core = new HeliosCore(settings, chats, vault, providers, emit, undefined, {
    home: os.homedir(),
    workDir: path.join(data, 'arbeitsordner'),
    // Der App-Ordner enthält die verschlüsselten Schlüssel und die Chats: für Werkzeuge gesperrt.
    blockedDirs: [data],
    mcp,
    google,
    timeZone: localTimeZone()
  })

  const handle = <A extends unknown[], R>(name: string, fn: (...args: A) => Promise<R> | R) => {
    ipcMain.handle(`helios:${name}`, async (_e, ...args) => {
      try {
        return await fn(...(args as A))
      } catch (e) {
        // Hinweise (z. B. „Einstellungen › Google …“) mit in die Meldung nehmen
        const hint = (e as { hint?: unknown }).hint
        if (e instanceof Error && typeof hint === 'string' && hint) throw new Error(`${e.message} ${hint}`)
        throw e
      }
    })
  }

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
  handle('chat:send', (id: string, text: string, depth: AnswerDepth) => core.send(String(id), String(text ?? ''), depthOf(depth)))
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
  handle('vault:openNote', async (rel: string) => {
    if (typeof rel !== 'string' || !rel.startsWith('Agent/')) throw new Error('Nur Notizen in Agent/ können geöffnet werden')
    const abs = vault.agentPath(...rel.split('/').slice(1))
    await shell.openExternal(`obsidian://open?path=${encodeURIComponent(abs)}`)
  })

  const googleStatus = (): GoogleStatus => ({
    configured: googleAuth.configured(),
    connected: googleAuth.connected(),
    email: googleAuth.connected() ? settings.get().google.email : null,
    missing: googleAuth.missingScopes
  })
  handle('google:status', () => googleStatus())
  handle('google:setClient', async (id: string, secret: string) => {
    await googleAuth.setClient(String(id ?? ''), String(secret ?? ''))
    core.log('info', 'Google: Client-ID und Clientschlüssel sicher im Schlüsselbund gespeichert')
    return googleStatus()
  })
  handle('google:connect', async () => {
    core.log('info', 'Google: Anmeldung im Browser geöffnet')
    await googleAuth.connect()
    let email: string | null = null
    try {
      email = (await google.request<{ emailAddress?: string }>('https://gmail.googleapis.com/gmail/v1/users/me/profile')).emailAddress ?? null
    } catch (e) {
      core.log('warn', `Google verbunden, aber Gmail antwortet nicht: ${e instanceof GoogleError ? `${e.message} ${e.hint ?? ''}` : e}`)
    }
    await settings.update({ google: { email } })
    core.log('confirm', `Google verbunden${email ? ` als ${email}` : ''}`)
    if (googleAuth.missingScopes.length) core.log('warn', `Google: ${googleAuth.missingScopes.length} Berechtigungen nicht erteilt`)
    return googleStatus()
  })
  handle('google:cancel', () => googleAuth.cancelLogin())
  handle('google:disconnect', async () => {
    await googleAuth.disconnect()
    await settings.update({ google: { email: null } })
    core.log('info', 'Google getrennt, Zugang bei Google widerrufen')
    return googleStatus()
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
    minWidth: 1000,
    minHeight: 640,
    title: 'Helios',
    backgroundColor: '#0d0905',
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

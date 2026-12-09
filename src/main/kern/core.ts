// Der Kern von Helios: verbindet Gehirn, Gedächtnis, Vault, Chats und Protokoll.
// Unabhängig von Electron, damit er getestet werden kann.

import { randomUUID } from 'node:crypto'
import type {
  AgentState, AnswerDepth, Chat, ChatMessage, ChatSummary, HeliosEvents, LogEntry, LogLevel,
  MemoryEntry, MemoryKind, Project, ProviderId, SendResult, Settings, ToolConfirm, ToolStep
} from '../../shared/types'
import { extractProposals, hidePartialMarker } from '../gedaechtnis/markers'
import { addMemoryLine, editMemoryLine, looksSensitive } from '../gedaechtnis/memory'
import { DEFAULT_RULES } from '../persoenlichkeit/personality'
import { buildSystemPrompt, conversationFor } from '../persoenlichkeit/prompt'
import { ProviderError, type Provider } from '../gehirn/types'
import type { ChatStore, SettingsStore } from '../speicher/store'
import type { VaultService } from '../obsidian/vault'
import { baseTools, ToolRunner, type ConfirmRequest, type ToolContext } from '../werkzeuge'
import type { HeliosMcpServer } from '../werkzeuge/mcpServer'

/** Wo Werkzeuge laufen dürfen. Ohne diese Angabe antwortet Helios ohne Werkzeuge. */
export interface ToolEnvironment {
  home: string
  /** Arbeitsordner für Code */
  workDir: string
  /** Zusätzlich gesperrte Ordner (z. B. der App-Ordner mit den Schlüsseln) */
  blockedDirs: string[]
  /** Werkzeug-Schnittstelle für Claude Code */
  mcp?: HeliosMcpServer
}

export type Emit = <K extends keyof HeliosEvents>(event: K, payload: HeliosEvents[K]) => void

export const PROVIDER_LABEL: Record<ProviderId, string> = { 'claude-code': 'Claude Code', gemini: 'Gemini' }

const DEPTH_LABEL: Record<AnswerDepth, string> = { normal: '', more: '[+] mehr Details', full: '[++] vollständige Analyse' }

export class HeliosCore {
  private busy: AbortController | null = null
  private readonly logs: LogEntry[] = []
  private pending: { confirm: ToolConfirm; done: (ok: boolean) => void } | null = null
  private confirmChain: Promise<unknown> = Promise.resolve()

  constructor(
    private readonly settings: SettingsStore,
    private readonly chats: ChatStore,
    private readonly vault: VaultService,
    private readonly providers: Record<ProviderId, Provider>,
    private readonly emit: Emit,
    private readonly now: () => Date = () => new Date(),
    private readonly toolEnv?: ToolEnvironment
  ) {}

  // ---------- Protokoll ----------

  log(level: LogLevel, text: string): LogEntry {
    const entry: LogEntry = { id: randomUUID(), time: localIso(this.now()), level, text }
    this.logs.push(entry)
    if (this.logs.length > 300) this.logs.shift()
    this.emit('log:entry', entry)
    void this.vaultReady().then(async (ok) => {
      if (ok) await this.vault.appendLog(entry).catch(() => undefined)
    })
    return entry
  }

  recentLogs(): LogEntry[] {
    return [...this.logs]
  }

  private async vaultReady(): Promise<boolean> {
    try {
      return (await this.vault.status()).agentFolderReady
    } catch {
      return false
    }
  }

  // ---------- Projekte ----------

  async addProject(name: string): Promise<Settings> {
    const clean = name.replace(/\s+/g, ' ').trim().slice(0, 60)
    if (!clean) throw new Error('Projektname fehlt')
    const s = this.settings.get()
    if (s.projects.some((p) => p.name.toLowerCase() === clean.toLowerCase())) throw new Error('Dieses Projekt gibt es schon')
    const project: Project = { id: randomUUID().slice(0, 8), name: clean }
    const next = await this.settings.update({ projects: [...s.projects, project], activeProjectId: project.id })
    if (await this.vaultReady()) {
      await this.vault.ensureProjectFolder(clean)
      this.log('info', `Projekt „${clean}“ angelegt (Agent/Projekte/)`)
    } else {
      this.log('info', `Projekt „${clean}“ angelegt`)
    }
    return next
  }

  private projectName(id: string): string {
    return this.settings.get().projects.find((p) => p.id === id)?.name ?? 'Allgemein'
  }

  // ---------- Chats ----------

  async createChat(projectId?: string): Promise<Chat> {
    const ts = this.now().toISOString()
    const chat: Chat = {
      id: randomUUID(),
      title: 'Neuer Chat',
      projectId: projectId ?? this.settings.get().activeProjectId,
      createdAt: ts,
      updatedAt: ts,
      messages: []
    }
    await this.chats.save(chat)
    return chat
  }

  listChats(): Promise<ChatSummary[]> {
    return this.chats.list()
  }

  getChat(id: string): Promise<Chat | null> {
    return this.chats.get(id)
  }

  async consentGemini(chatId: string): Promise<void> {
    const chat = await this.mustChat(chatId)
    chat.geminiConsent = true
    await this.chats.save(chat)
    this.log('confirm', `Freigabe: Chat „${chat.title}“ darf an Gemini (Google) gesendet werden`)
  }

  cancel(): void {
    this.busy?.abort()
  }

  isBusy(): boolean {
    return this.busy !== null
  }

  async send(chatId: string, text: string, depth: AnswerDepth = 'normal'): Promise<SendResult> {
    if (this.busy) return { ok: false, code: 'BUSY', message: 'Helios arbeitet noch an der letzten Anfrage.' }
    const chat = await this.chats.get(chatId)
    if (!chat) return { ok: false, code: 'NOT_FOUND', message: 'Chat nicht gefunden.' }
    const userText = depth === 'normal' ? text.trim() : DEPTH_LABEL[depth]
    if (!userText) return { ok: false, code: 'EMPTY', message: 'Leere Nachricht.' }

    const s = this.settings.get()
    const providerId = s.provider
    if (providerId === 'gemini' && !chat.geminiConsent) {
      return {
        ok: false,
        code: 'GEMINI_CONSENT_REQUIRED',
        message: 'Dieser Chat geht an Google Gemini (kostenloses Kontingent). Google darf Eingaben dort zur Verbesserung seiner Produkte nutzen.'
      }
    }

    const controller = new AbortController()
    this.busy = controller

    const ts = this.now().toISOString()
    const userMsg: ChatMessage = { id: randomUUID(), role: 'user', text: userText, createdAt: ts, depth }
    chat.messages.push(userMsg)
    if (chat.title === 'Neuer Chat' && depth === 'normal') chat.title = makeTitle(userText)
    const reply: ChatMessage = { id: randomUUID(), role: 'assistant', text: '', createdAt: ts, provider: providerId, depth }
    chat.updatedAt = ts
    await this.chats.save(chat)
    this.emit('agent:done', { chatId, chat: structuredClone(chat) })
    this.setState(chatId, 'thinking', PROVIDER_LABEL[providerId])

    const started = Date.now()
    const provider = this.providers[providerId]
    const steps: ToolStep[] = []
    const onStep = (step: ToolStep) => {
      const i = steps.findIndex((x) => x.id === step.id)
      if (i >= 0) steps[i] = step
      else steps.push(step)
      this.emit('agent:step', { chatId, messageId: reply.id, step })
      if (!this.pending) this.setState(chatId, step.status === 'running' ? 'tool' : 'thinking', PROVIDER_LABEL[providerId])
    }
    let runner: ToolRunner | undefined
    let session: { url: string; close(): void } | undefined
    try {
      if (this.toolEnv) {
        const ctx: ToolContext = {
          signal: controller.signal,
          home: this.toolEnv.home,
          vaultPath: (await this.vaultReady()) ? s.vaultPath : null,
          workDir: this.toolEnv.workDir,
          blockedDirs: this.toolEnv.blockedDirs,
          confirm: (req) => this.askConfirm(chatId, req, controller.signal),
          log: (level, text) => this.log(level, text)
        }
        runner = new ToolRunner([...baseTools(), ...(provider.extraTools?.() ?? [])], ctx, onStep)
        if (providerId === 'claude-code' && this.toolEnv.mcp) session = await this.toolEnv.mcp.open(runner)
      }
      const [rules, memory] = await Promise.all([this.rulesText(), this.memoryForPrompt()])
      const includeMemory = providerId === 'claude-code' || s.gemini.sendMemory
      const system = buildSystemPrompt({
        rules, memory, includeMemory, projectName: this.projectName(chat.projectId), now: this.now(), depth, tools: !!runner
      })
      let raw = ''
      const answer = await provider.send({
        system,
        messages: conversationFor(chat.messages),
        signal: controller.signal,
        onDelta: (t) => {
          raw += t
          this.emit('agent:delta', { chatId, messageId: reply.id, text: hidePartialMarker(raw) })
        },
        onTurn: () => {
          raw = ''
          this.emit('agent:delta', { chatId, messageId: reply.id, text: '' })
        },
        onUsage: (u) => this.emit('usage', u),
        tools: runner,
        mcpUrl: session?.url
      })
      const { text: visible, proposals } = extractProposals(answer)
      reply.text = visible
      reply.proposals = proposals.map((p) => ({ id: randomUUID(), text: p, status: 'pending' as const }))
      const secs = ((Date.now() - started) / 1000).toFixed(1)
      const used = runner?.used ? `, ${runner.used} ${runner.used === 1 ? 'Schritt' : 'Schritte'}` : ''
      this.log('info', `Antwort von ${PROVIDER_LABEL[providerId]} (${secs} s${used})`)
      if (reply.proposals.length) this.log('confirm', 'Gedächtnis-Vorschlag wartet auf deine Bestätigung')
    } catch (e) {
      const err = e instanceof ProviderError ? e : new ProviderError(e instanceof Error ? e.message : String(e))
      reply.error = err.hint ? `${err.message.replace(/\s+$/, '')}${/[.!?:]$/.test(err.message.trim()) ? '' : '.'} ${err.hint}` : err.message
      this.log(controller.signal.aborted ? 'warn' : 'error', controller.signal.aborted ? 'Antwort abgebrochen' : err.message)
    } finally {
      session?.close()
      this.busy = null
    }

    // Schritte, die beim Abbruch noch liefen, als abgebrochen markieren.
    if (steps.length) reply.steps = steps.map((x) => (x.status === 'running' ? { ...x, status: 'error' as const, summary: 'abgebrochen' } : x))
    chat.messages.push(reply)
    chat.updatedAt = this.now().toISOString()
    await this.persist(chat)
    this.emit('agent:done', { chatId, chat })
    this.setState(chatId, reply.proposals?.some((p) => p.status === 'pending') ? 'confirm' : 'idle')
    return { ok: true }
  }

  // ---------- Bestätigungen (Stufe Gelb) ----------

  /** Fragt den Nutzer. Mehrere Anfragen werden nacheinander gestellt, nie gleichzeitig. */
  private askConfirm(chatId: string, req: ConfirmRequest, signal: AbortSignal): Promise<boolean> {
    const next = this.confirmChain.then(
      () =>
        new Promise<boolean>((resolve) => {
          if (signal.aborted) return resolve(false)
          const confirm: ToolConfirm = { id: randomUUID(), chatId, tool: req.tool, title: req.title, detail: req.detail, note: req.note }
          const onAbort = () => done(false)
          const done = (ok: boolean) => {
            if (this.pending?.confirm.id !== confirm.id) return
            this.pending = null
            signal.removeEventListener('abort', onAbort)
            this.emit('agent:confirm', { chatId, confirm: null })
            this.log('confirm', `${ok ? 'Erlaubt' : 'Abgelehnt'}: ${req.title}`)
            this.setState(chatId, ok ? 'tool' : 'thinking')
            resolve(ok)
          }
          signal.addEventListener('abort', onAbort, { once: true })
          this.pending = { confirm, done }
          this.emit('agent:confirm', { chatId, confirm })
          this.setState(chatId, 'confirm', req.title)
          this.log('confirm', `Wartet auf deine Bestätigung: ${req.title}`)
        })
    )
    this.confirmChain = next.catch(() => undefined)
    return next
  }

  /** Antwort aus der Oberfläche auf eine offene Bestätigung. */
  answerConfirm(confirmId: string, accept: boolean): void {
    if (this.pending?.confirm.id === confirmId) this.pending.done(accept)
  }

  pendingConfirm(): ToolConfirm | null {
    return this.pending?.confirm ?? null
  }

  private setState(chatId: string | null, state: AgentState, detail?: string): void {
    this.emit('agent:state', { chatId, state, detail })
  }

  /** Speichert den Chat in der App und, falls eingerichtet, als Notiz in Obsidian. */
  private async persist(chat: Chat): Promise<void> {
    await this.chats.save(chat)
    if (!(await this.vaultReady())) return
    try {
      const first = !chat.notePath
      chat.notePath = await this.vault.writeChatNote(chat, this.projectName(chat.projectId))
      await this.chats.save(chat)
      if (first) this.log('info', `Chat in Obsidian gespeichert: ${chat.notePath}`)
    } catch (e) {
      this.log('error', `Obsidian-Speichern fehlgeschlagen: ${e instanceof Error ? e.message : e}`)
    }
  }

  private async rulesText(): Promise<string> {
    return (await this.vaultReady()) ? this.vault.readRules(DEFAULT_RULES) : DEFAULT_RULES
  }

  private async memoryForPrompt(): Promise<MemoryEntry[]> {
    return (await this.vaultReady()) ? this.vault.readMemory() : []
  }

  // ---------- Gedächtnis ----------

  async listMemory(): Promise<MemoryEntry[]> {
    return this.memoryForPrompt()
  }

  async addMemory(kind: MemoryKind, text: string): Promise<MemoryEntry[]> {
    if (!(await this.vaultReady())) throw new Error('Das Gedächtnis braucht einen eingerichteten Obsidian-Vault (Einstellungen › Obsidian).')
    if (looksSensitive(text)) throw new Error('Passwörter, PINs und Bankdaten gehören nicht ins Gedächtnis. Dafür gibt es später den Tresor (Stufe Rot).')
    const content = await this.vault.readMemoryFile(kind)
    await this.vault.writeMemoryFile(kind, addMemoryLine(content, text))
    this.log('info', `Gedächtnis (${kind === 'vorlieben' ? 'Vorlieben' : 'Fakten'}): „${text.trim().slice(0, 80)}“ gespeichert`)
    return this.memoryChanged()
  }

  async editMemory(entry: MemoryEntry, text: string | null): Promise<MemoryEntry[]> {
    if (text !== null && looksSensitive(text)) throw new Error('Passwörter, PINs und Bankdaten gehören nicht ins Gedächtnis.')
    const content = await this.vault.readMemoryFile(entry.kind)
    await this.vault.writeMemoryFile(entry.kind, editMemoryLine(content, entry.id, text))
    this.log('info', text === null ? `Gedächtnis: „${entry.text.slice(0, 80)}“ gelöscht` : `Gedächtnis: Eintrag geändert`)
    return this.memoryChanged()
  }

  private async memoryChanged(): Promise<MemoryEntry[]> {
    const m = await this.listMemory()
    this.emit('memory:changed', m)
    return m
  }

  /** Antwort auf einen Gedächtnis-Vorschlag ([j] speichern / [n] verwerfen). */
  async respondProposal(chatId: string, messageId: string, proposalId: string, accept: boolean, kind: MemoryKind = 'vorlieben'): Promise<Chat> {
    const chat = await this.mustChat(chatId)
    const p = chat.messages.find((m) => m.id === messageId)?.proposals?.find((x) => x.id === proposalId)
    if (!p || p.status !== 'pending') throw new Error('Vorschlag nicht mehr offen')
    if (accept) {
      await this.addMemory(kind, p.text)
      p.status = 'saved'
    } else {
      p.status = 'rejected'
      this.log('info', 'Gedächtnis-Vorschlag verworfen')
    }
    await this.persist(chat)
    this.emit('agent:done', { chatId, chat })
    const pending = chat.messages.some((m) => m.proposals?.some((x) => x.status === 'pending'))
    this.setState(chatId, pending ? 'confirm' : 'idle')
    return chat
  }

  private async mustChat(id: string): Promise<Chat> {
    const c = await this.chats.get(id)
    if (!c) throw new Error('Chat nicht gefunden')
    return c
  }
}

export function makeTitle(text: string): string {
  const one = text.replace(/\s+/g, ' ').trim()
  if (one.length <= 50) return one
  const cut = one.slice(0, 50)
  const sp = cut.lastIndexOf(' ')
  return `${sp > 25 ? cut.slice(0, sp) : cut}…`
}

/** Lokale Zeit im ISO-Format ohne Zeitzone (für Protokoll-Dateien pro Tag). */
export function localIso(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

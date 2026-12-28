// Der Kern von Helios: verbindet Gehirn, Gedächtnis, Vault, Chats und Protokoll.
// Unabhängig von Electron, damit er getestet werden kann.

import { randomUUID } from 'node:crypto'
import type {
  AgentState, AnswerDepth, Chat, ChatMessage, ChatSummary, HeliosEvents, Interaction, InteractionAnswer, LogEntry, LogLevel,
  MemoryEntry, MemoryKind, Project, ProjectInfo, ProviderId, SendResult, Settings, TeamMember, ToolStep,
  Attachment, UsageInfo
} from '../../shared/types'
import { extractProposals, hidePartialMarker } from '../gedaechtnis/markers'
import { addMemoryLine, editMemoryLine, looksSensitive } from '../gedaechtnis/memory'
import { DEFAULT_RULES, TEAM_RULES } from '../persoenlichkeit/personality'
import { buildSystemPrompt, conversationFor } from '../persoenlichkeit/prompt'
import { ProviderError, type Provider, type ProviderFile } from '../gehirn/types'
import type { GeminiProvider } from '../gehirn/gemini'
import { attachmentPath } from '../obsidian/anhaenge'
import type { ChatStore, SettingsStore } from '../speicher/store'
import type { VaultService } from '../obsidian/vault'
import { baseTools, ToolRunner, WEBPAGE_TOOL, type InteractionRequest, type ToolContext, type ToolDef } from '../werkzeuge'
import type { HeliosMcpServer } from '../werkzeuge/mcpServer'
import { PlanTracker, planTools } from '../planung/plan'
import { ProjectFiles } from '../projekte/projekte'
import { isoDay } from '../projekte/projektdatei'
import { projectBrief, projectTools } from '../projekte/werkzeuge'
import { LearnFiles } from '../lernen/lernen'
import { QuizSession, learnTools } from '../lernen/werkzeuge'
import { googleTools, type GoogleAccounts } from '../google'
import { specialistPrompt, teamTool } from '../team'

/** Wo Werkzeuge laufen dürfen. Ohne diese Angabe antwortet Helios ohne Werkzeuge. */
export interface ToolEnvironment {
  home: string
  /** Arbeitsordner für Code */
  workDir: string
  /** Zusätzlich gesperrte Ordner (z. B. der App-Ordner mit den Schlüsseln) */
  blockedDirs: string[]
  /** Werkzeug-Schnittstelle für Claude Code */
  mcp?: HeliosMcpServer
  /** Google (Gmail, Kalender, Drive, YouTube), falls verbunden */
  google?: GoogleAccounts
  /** Zeitzone für Kalender, z. B. Europe/Berlin */
  timeZone?: string
  /** Weitere Bausteine (Stufe 4b: Tresor, Börse, Automatisierung) mit Werkzeugen und Regeln */
  extensions?: Extension[]
  /** Stufe 5: Helios darf Aufträge an Spezialisten geben (Werkzeug „team“) */
  team?: boolean
}

/** Ein Baustein, der Werkzeuge und Regeln beisteuert. */
export interface Extension {
  tools(o: { auto: boolean; projectId: string }): ToolDef[]
  rules?(o: { auto: boolean }): string | null
}

/** Eine Runde ohne dich: Automatisierung. Bestätigungen gibt es dann nicht, Gelb und Rot werden abgelehnt. */
export interface SendOptions {
  auto?: boolean
  /** Name der Automatisierung (für Protokoll und Chat-Titel) */
  title?: string
  /** Stufe 8: Anhänge (bereits in Agent/Anhänge/ gespeichert) */
  attachments?: Attachment[]
  /** Stufe 8: Gehirn für diese Nachricht erzwingen (Wechsel nach Limit) */
  forceProvider?: ProviderId
}

/** Ab dieser Auslastung des Claude-Abos geht Helios zu Gemini */
export const SWITCH_AT = 0.92

export type Emit = <K extends keyof HeliosEvents>(event: K, payload: HeliosEvents[K]) => void

export const PROVIDER_LABEL: Record<ProviderId, string> = { 'claude-code': 'Claude Code', gemini: 'Gemini' }

const DEPTH_LABEL: Record<AnswerDepth, string> = { normal: '', more: '[+] mehr Details', full: '[++] vollständige Analyse' }

export class HeliosCore {
  private busy: AbortController | null = null
  /** Letzte Meldung zur Abo-Auslastung (Stufe 8: automatischer Wechsel) */
  private usage: UsageInfo | null = null
  private readonly logs: LogEntry[] = []
  private pending: { interaction: Interaction; done: (a: InteractionAnswer) => void } | null = null
  private interactChain: Promise<unknown> = Promise.resolve()
  readonly projectFiles: ProjectFiles
  readonly learnFiles: LearnFiles

  constructor(
    private readonly settings: SettingsStore,
    private readonly chats: ChatStore,
    private readonly vault: VaultService,
    private readonly providers: Record<ProviderId, Provider>,
    private readonly emit: Emit,
    private readonly now: () => Date = () => new Date(),
    private readonly toolEnv?: ToolEnvironment
  ) {
    this.projectFiles = new ProjectFiles(vault, () => this.vaultReady())
    this.learnFiles = new LearnFiles(vault, () => this.vaultReady())
  }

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
    await this.createProject(name, true)
    return this.settings.get()
  }

  private async createProject(name: string, activate: boolean): Promise<Project> {
    const clean = name.replace(/\s+/g, ' ').trim().slice(0, 60)
    if (!clean) throw new Error('Projektname fehlt')
    const s = this.settings.get()
    if (s.projects.some((p) => p.name.toLowerCase() === clean.toLowerCase())) throw new Error('Dieses Projekt gibt es schon')
    const project: Project = { id: randomUUID().slice(0, 8), name: clean }
    await this.settings.update({ projects: [...s.projects, project], ...(activate ? { activeProjectId: project.id } : {}) })
    if (await this.vaultReady()) {
      await this.vault.ensureProjectFolder(clean)
      this.log('info', `Projekt „${clean}“ angelegt (Agent/Projekte/)`)
    } else {
      this.log('info', `Projekt „${clean}“ angelegt`)
    }
    return project
  }

  private mustProject(id: string): Project {
    const p = this.settings.get().projects.find((x) => x.id === id)
    if (!p) throw new Error('Projekt nicht gefunden')
    return p
  }

  /** Daten für die Projektseite. */
  projectInfo(id: string): Promise<ProjectInfo> {
    return this.projectFiles.info(this.mustProject(id))
  }

  async toggleTask(id: string, nr: number, done: boolean): Promise<ProjectInfo> {
    const p = this.mustProject(id)
    const t = await this.projectFiles.setTaskDone(p.name, nr, done)
    this.log('info', `Projekt ${p.name}: ${done ? 'erledigt' : 'wieder offen'} – ${t.text}`)
    return this.projectFiles.info(p)
  }

  async addTask(id: string, text: string, due?: string): Promise<ProjectInfo> {
    const p = this.mustProject(id)
    await this.projectFiles.addTasks(p.name, [{ text, due: due || undefined }])
    this.log('info', `Projekt ${p.name}: Aufgabe „${text.trim().slice(0, 80)}“ hinzugefügt`)
    return this.projectFiles.info(p)
  }

  async setProjectGoal(id: string, goal: string, due: string | null): Promise<ProjectInfo> {
    const p = this.mustProject(id)
    await this.projectFiles.setGoal(p.name, goal, due)
    this.log('info', `Projekt ${p.name}: Ziel und Termin gespeichert`)
    return this.projectFiles.info(p)
  }

  /** Stufe 8: Anhänge der neuen Nachricht für das Gehirn vorbereiten.
   *  Claude sieht Fotos selbst; Audio und Video schreibt Gemini vorher ab (wenn ein Schlüssel da ist). */
  private async withAttachments(all: ChatMessage[], attachments: Attachment[], providerId: ProviderId, chatId: string, signal: AbortSignal): Promise<{ messages: { role: 'user' | 'assistant'; text: string }[]; files: ProviderFile[] }> {
    const messages = conversationFor(all)
    const root = this.settings.get().vaultPath
    if (!attachments.length || !root) return { messages, files: [] }
    const files: ProviderFile[] = attachments.map((a) => ({ path: attachmentPath(root, a.rel), mime: a.mime, kind: a.kind, name: a.name }))
    if (providerId !== 'claude-code') return { messages, files }
    const extra: string[] = []
    const gemini = this.providers.gemini as Partial<GeminiProvider>
    for (const f of files.filter((x) => x.kind === 'audio' || x.kind === 'video')) {
      if (!gemini.describeMedia || !gemini.available?.()) {
        extra.push(`[Hinweis von Helios: ${f.name} kann Claude nicht hören oder sehen. Mit einem Gemini-Schlüssel (/settings) schreibt Helios Audio und Video vorher ab.]`)
        continue
      }
      this.setState(chatId, 'tool', `Gemini ${f.kind === 'audio' ? 'schreibt Audio ab' : 'schaut das Video'}`)
      try {
        const t = await gemini.describeMedia(f, signal)
        extra.push(`[${f.kind === 'audio' ? 'Abschrift' : 'Beschreibung'} von ${f.name} (durch Gemini):]\n${t}`)
        this.log('info', `Anhang ${f.name}: von Gemini ${f.kind === 'audio' ? 'abgeschrieben' : 'beschrieben'}`)
      } catch (e) {
        extra.push(`[Hinweis von Helios: ${f.name} konnte nicht ausgewertet werden: ${(e as Error).message}]`)
      }
    }
    const last = messages.at(-1)
    if (last && extra.length) last.text += '\n\n' + extra.join('\n\n')
    return { messages, files }
  }

  /** Stufe 8: Bei fast leerem Claude-Abo antwortet Gemini, bis das Fenster zurückgesetzt ist. */
  private chooseProvider(s: Settings): ProviderId {
    if (s.provider !== 'claude-code' || !this.canSwitch(s) || !this.usage) return s.provider
    const reset = this.usage.resetsAt ? (this.usage.resetsAt < 1e12 ? this.usage.resetsAt * 1000 : this.usage.resetsAt) : 0
    if (reset && reset <= Date.now()) { this.usage = null; return s.provider }
    return (this.usage.utilization ?? 0) >= SWITCH_AT ? 'gemini' : s.provider
  }

  private canSwitch(s: Settings): boolean {
    const g = this.providers.gemini as Partial<GeminiProvider>
    return s.autoSwitch !== false && !!g.available?.()
  }

  private tz(): string {
    return this.toolEnv?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'Europe/Berlin'
  }

  /** Anzahl heute fälliger Karteikarten. */
  dueCards(): Promise<number> {
    return this.learnFiles.countDue(isoDay(this.now()))
  }

  async setLearnMode(chatId: string, on: boolean): Promise<Chat> {
    const chat = await this.mustChat(chatId)
    chat.learnMode = on || undefined
    await this.chats.save(chat)
    this.log('info', `Erklär-Modus ${on ? 'an' : 'aus'} für „${chat.title}“`)
    return chat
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

  async send(chatId: string, text: string, depth: AnswerDepth = 'normal', opts: SendOptions = {}): Promise<SendResult> {
    const auto = opts.auto === true
    if (this.busy) return { ok: false, code: 'BUSY', message: 'Helios arbeitet noch an der letzten Anfrage.' }
    const chat = await this.chats.get(chatId)
    if (!chat) return { ok: false, code: 'NOT_FOUND', message: 'Chat nicht gefunden.' }
    const userText = depth === 'normal' ? text.trim() : DEPTH_LABEL[depth]
    const attachments = (opts.attachments ?? []).slice(0, 10)
    if (!userText && !attachments.length) return { ok: false, code: 'EMPTY', message: 'Leere Nachricht.' }

    const s = this.settings.get()
    const providerId = opts.forceProvider ?? this.chooseProvider(s)
    const switched = providerId !== s.provider
    if (switched && !opts.forceProvider) this.log('info', 'Claude-Abo fast aufgebraucht: diese Antwort kommt von Gemini')
    /** Tempo schnell (Standard): eigene Schnellsuche, schnelleres Modell, knappe Regeln */
    const fast = (s.tempo ?? 'schnell') === 'schnell'
    if (providerId === 'gemini' && !chat.geminiConsent) {
      return {
        ok: false,
        code: 'GEMINI_CONSENT_REQUIRED',
        message: (switched ? 'Dein Claude-Abo ist gerade fast aufgebraucht, Helios würde mit Gemini weitermachen. ' : '') +
          'Dieser Chat geht an Google Gemini (kostenloses Kontingent). Google darf Eingaben dort zur Verbesserung seiner Produkte nutzen.'
      }
    }

    const controller = new AbortController()
    this.busy = controller

    const ts = this.now().toISOString()
    const userMsg: ChatMessage = { id: randomUUID(), role: 'user', text: userText, createdAt: ts, depth, ...(attachments.length ? { attachments } : {}) }
    chat.messages.push(userMsg)
    if (chat.title === 'Neuer Chat' && depth === 'normal') chat.title = opts.title ? `⟳ ${opts.title}` : makeTitle(userText || attachments.map((a) => a.name).join(', '))
    const reply: ChatMessage = { id: randomUUID(), role: 'assistant', text: '', createdAt: ts, provider: providerId, depth }
    chat.updatedAt = ts
    await this.chats.save(chat)
    this.emit('agent:done', { chatId, chat: structuredClone(chat) })
    this.setState(chatId, 'thinking', PROVIDER_LABEL[providerId])

    const started = Date.now()
    let retryWithGemini = false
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
    const tracker = new PlanTracker((plan) => this.emit('agent:plan', { chatId, messageId: reply.id, plan }))
    const quiz = new QuizSession((item) => this.emit('agent:quiz', { chatId, messageId: reply.id, item }))
    const team: TeamMember[] = []
    const onMember = (m: TeamMember) => {
      const i = team.findIndex((x) => x.id === m.id)
      if (i >= 0) team[i] = m
      else team.push(m)
      this.emit('agent:team', { chatId, messageId: reply.id, member: m })
    }
    try {
      const vaultOk = await this.vaultReady()
      const [rules, memory] = await Promise.all([this.rulesText(), this.memoryForPrompt()])
      const includeMemory = providerId === 'claude-code' || s.gemini.sendMemory
      if (this.toolEnv) {
        const ctx: ToolContext = {
          signal: controller.signal,
          home: this.toolEnv.home,
          vaultPath: vaultOk ? s.vaultPath : null,
          vaultOpen: providerId === 'claude-code',
          workDir: this.toolEnv.workDir,
          blockedDirs: this.toolEnv.blockedDirs,
          confirm: async (req) => {
            if (auto) return this.skipInAuto(opts.title, req.title)
            return (await this.interact(chatId, { kind: 'confirm', ...req }, controller.signal)).ok
          },
          choose: async (req) => {
            if (auto) return (this.skipInAuto(opts.title, req.title), null)
            const a = await this.interact(chatId, { kind: 'confirm', ...req }, controller.signal)
            // Nur Möglichkeiten aus der Anfrage zählen; „nein“ oder Abbruch = null
            const c = req.choices.find((x) => x.value === a.choice)
            return a.ok && c ? c.value : null
          },
          interact: (req) => {
            if (!auto) return this.interact(chatId, req, controller.signal)
            // Ohne dich: Pläne laufen (Gelbes wird ohnehin abgelehnt), alles andere wird abgelehnt
            type A = Extract<InteractionAnswer, { kind: typeof req.kind }>
            if (req.kind === 'plan') return Promise.resolve({ kind: 'plan', choice: 'ja' } as A)
            this.skipInAuto(opts.title, 'title' in req ? String(req.title) : req.kind)
            return Promise.resolve(DECLINE[req.kind] as A)
          },
          log: (level, text) => this.log(level, text)
        }
        const tools = [
          ...baseTools(this.tz()),
          // Tempo schnell mit Claude: Seiten liest Helios selbst statt WebFetch
          ...(fast && providerId === 'claude-code' ? [WEBPAGE_TOOL] : []),
          ...(provider.extraTools?.() ?? []),
          ...planTools(tracker, () => runner?.block('Der Plan wurde abgelehnt. Benutze keine Werkzeuge mehr, antworte nur noch.')),
          ...(vaultOk
            ? [
                ...projectTools({
                  files: this.projectFiles,
                  projects: () => this.settings.get().projects,
                  currentId: chat.projectId,
                  addProject: (name) => this.createProject(name, false),
                  changed: (projectId) => this.emit('projects:changed', { projectId }),
                  now: () => this.now()
                }),
                ...learnTools({
                  files: this.learnFiles,
                  quiz,
                  today: () => isoDay(this.now()),
                  changed: () => void this.dueCards().then((due) => this.emit('learn:changed', { due }))
                })
              ]
            : []),
          ...(this.toolEnv.google?.connected() ? googleTools(this.toolEnv.google, this.tz(), () => isoDay(this.now())) : []),
          ...(this.toolEnv.extensions ?? []).flatMap((x) => x.tools({ auto, projectId: chat.projectId }))
        ]
        if (this.toolEnv.team) {
          const own = [...tools]
          tools.push(
            teamTool({
              provider,
              tools: () => own,
              mcp: this.toolEnv.mcp,
              system: (sp) =>
                specialistPrompt(sp, { now: this.now(), timeZone: this.tz(), projectName: this.projectName(chat.projectId), memory: includeMemory ? memory : [], auto }),
              onMember,
              onUsage: (u) => this.emit('usage', u)
            })
          )
        }
        runner = new ToolRunner(tools, ctx, onStep)
        if (providerId === 'claude-code' && this.toolEnv.mcp) session = await this.toolEnv.mcp.open(runner)
      }
      const project = this.settings.get().projects.find((p) => p.id === chat.projectId)
      const brief = vaultOk && project ? await projectBrief(this.projectFiles, project, this.now()).catch(() => '') : ''
      const system = buildSystemPrompt({
        rules, memory, includeMemory, projectName: this.projectName(chat.projectId), now: this.now(), depth,
        tools: !!runner, vault: vaultOk, projectBrief: brief, learnMode: !!chat.learnMode,
        google: runner && this.toolEnv?.google?.connected() ? { email: this.toolEnv.google.default()?.email ?? s.google.email, accounts: this.toolEnv.google.promptInfo() } : undefined,
        timeZone: this.tz(),
        auto,
        fast,
        extraRules: runner
          ? [...(this.toolEnv?.extensions ?? []).map((x) => x.rules?.({ auto }) ?? null), this.toolEnv?.team ? TEAM_RULES : null].filter((x): x is string => !!x)
          : []
      })
      let raw = ''
      const { messages, files } = await this.withAttachments(chat.messages, attachments, providerId, chatId, controller.signal)
      const answer = await provider.send({
        system,
        messages,
        files,
        signal: controller.signal,
        onDelta: (t) => {
          raw += t
          this.emit('agent:delta', { chatId, messageId: reply.id, text: hidePartialMarker(raw) })
        },
        onTurn: () => {
          raw = ''
          this.emit('agent:delta', { chatId, messageId: reply.id, text: '' })
        },
        onUsage: (u) => { if (u.provider === 'claude-code') this.usage = u; this.emit('usage', u) },
        tools: runner,
        mcpUrl: session?.url,
        fast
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
      // Stufe 8: Claude-Limit erreicht → gleich noch einmal mit Gemini
      if (providerId === 'claude-code' && !auto && !controller.signal.aborted && /^Abo-Limit erreicht/.test(err.message)) {
        this.usage = { provider: 'claude-code', utilization: 1, resetsAt: Date.now() + 30 * 60_000 }
        if (this.canSwitch(s)) retryWithGemini = true
      }
      reply.error = err.hint ? `${err.message.replace(/\s+$/, '')}${/[.!?:]$/.test(err.message.trim()) ? '' : '.'} ${err.hint}` : err.message
      this.log(controller.signal.aborted ? 'warn' : 'error', controller.signal.aborted ? 'Antwort abgebrochen' : err.message)
    } finally {
      session?.close()
      this.busy = null
    }

    // Schritte, die beim Abbruch noch liefen, als abgebrochen markieren.
    if (steps.length) reply.steps = steps.map((x) => (x.status === 'running' ? { ...x, status: 'error' as const, summary: 'abgebrochen' } : x))
    const plan = tracker.finish()
    if (plan) reply.plan = plan
    if (team.length) reply.team = team
    if (quiz.items.length) {
      reply.quiz = quiz.items
      await this.recordQuiz(quiz)
    }
    if (retryWithGemini) {
      // Die fehlgeschlagene Runde verwerfen und dieselbe Nachricht an Gemini geben
      chat.messages = chat.messages.filter((m) => m.id !== userMsg.id)
      await this.persist(chat)
      this.emit('agent:done', { chatId, chat: structuredClone(chat) })
      this.log('info', 'Claude-Limit erreicht: Helios fragt jetzt Gemini')
      return this.send(chatId, text, depth, { ...opts, forceProvider: 'gemini' })
    }
    chat.messages.push(reply)
    chat.updatedAt = this.now().toISOString()
    await this.persist(chat)
    this.emit('agent:done', { chatId, chat })
    this.setState(chatId, reply.proposals?.some((p) => p.status === 'pending') ? 'confirm' : 'idle')
    return { ok: true }
  }

  // ---------- Eingaben im Chat (Bestätigung, Plan-Freigabe, Quiz, Karteikarten) ----------

  /** Wartet auf eine Eingabe. Mehrere Anfragen werden nacheinander gestellt, nie gleichzeitig. */
  private interact<K extends InteractionRequest['kind']>(
    chatId: string,
    req: Extract<InteractionRequest, { kind: K }>,
    signal: AbortSignal
  ): Promise<Extract<InteractionAnswer, { kind: K }>> {
    type A = Extract<InteractionAnswer, { kind: K }>
    const fallback = DECLINE[req.kind] as A
    const next = this.interactChain.then(
      () =>
        new Promise<A>((resolve) => {
          if (signal.aborted) return resolve(fallback)
          const interaction = { ...req, id: randomUUID(), chatId } as Interaction
          const isConfirm = req.kind === 'confirm'
          const onAbort = () => done(fallback)
          const done = (a: InteractionAnswer) => {
            if (this.pending?.interaction.id !== interaction.id) return
            const answer = (a.kind === req.kind ? a : fallback) as A
            this.pending = null
            signal.removeEventListener('abort', onAbort)
            this.emit('agent:interaction', { chatId, interaction: null })
            if (isConfirm) {
              const a = answer as { ok: boolean; choice?: string }
              const label = (req as { choices?: { value: string; label: string }[] }).choices?.find((c) => c.value === a.choice)?.label
              this.log('confirm', `${a.ok ? (label ? `Gewählt „${label}“` : 'Erlaubt') : 'Abgelehnt'}: ${(req as { title: string }).title}`)
            }
            this.setState(chatId, 'thinking')
            resolve(answer)
          }
          signal.addEventListener('abort', onAbort, { once: true })
          this.pending = { interaction, done }
          this.emit('agent:interaction', { chatId, interaction })
          this.setState(chatId, 'confirm', WAIT_LABEL[req.kind] ?? (req as { title?: string }).title)
          if (isConfirm) this.log('confirm', `Wartet auf deine Bestätigung: ${(req as { title: string }).title}`)
        })
    )
    this.interactChain = next.catch(() => undefined)
    return next
  }

  /** Antwort aus der Oberfläche auf eine offene Eingabe. */
  answerInteraction(id: string, answer: InteractionAnswer): void {
    if (this.pending?.interaction.id === id) this.pending.done(answer)
  }

  pendingInteraction(): Interaction | null {
    return this.pending?.interaction ?? null
  }

  private async recordQuiz(quiz: QuizSession): Promise<void> {
    const { date, time } = { date: isoDay(this.now()), time: localIso(this.now()).slice(11, 16) }
    for (const r of quiz.results()) {
      try {
        await this.learnFiles.recordQuiz(r, date, time)
        this.log('info', `Quiz „${r.thema}“: ${r.richtig} von ${r.gesamt} richtig (Agent/Lernen/Quiz-Ergebnisse.md)`)
      } catch (e) {
        this.log('error', `Quiz-Ergebnis nicht gespeichert: ${e instanceof Error ? e.message : e}`)
      }
    }
  }

  /** In einer Automatisierung: Bestätigung nicht möglich, also ablehnen und protokollieren. */
  private skipInAuto(name: string | undefined, what: string): false {
    this.log('warn', `Automatisierung${name ? ` „${name}“` : ''}: „${what}“ übersprungen (braucht deine Bestätigung)`)
    return false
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

/** Antwort, wenn abgebrochen wird oder die Oberfläche etwas Falsches schickt: immer „nein“. */
const DECLINE: { [K in InteractionAnswer['kind']]: Extract<InteractionAnswer, { kind: K }> } = {
  confirm: { kind: 'confirm', ok: false },
  plan: { kind: 'plan', choice: 'nein' },
  quiz: { kind: 'quiz', choice: null, next: 'stopp' },
  cards: { kind: 'cards', ratings: [] },
  rot: { kind: 'rot', ok: false },
  tresor: { kind: 'tresor', ok: false }
}

const WAIT_LABEL: Partial<Record<InteractionAnswer['kind'], string>> = {
  plan: 'Plan wartet auf Freigabe',
  quiz: 'Quiz: deine Antwort',
  cards: 'Karteikarten',
  rot: 'Stufe Rot: Masterpasswort',
  tresor: 'Tresor geöffnet'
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

// Gemeinsame Typen für Hauptprozess, Preload und Oberfläche.

export type ProviderId = 'claude-code' | 'gemini'

export type AnimationLevel = 'calm' | 'live' | 'power' | 'max'

/** Zustand des Avatars: bestimmt Farbe und Tempo der Animation. */
export type AgentState = 'idle' | 'thinking' | 'tool' | 'confirm'

/** Antworttiefe: normal, [+] mehr Details, [++] vollständige Analyse. */
export type AnswerDepth = 'normal' | 'more' | 'full'

export interface Project {
  id: string
  name: string
}

export interface Settings {
  setupDone: boolean
  provider: ProviderId
  animation: AnimationLevel
  vaultPath: string | null
  claudeCode: {
    /** Pfad zur claude-Datei; leer = automatisch suchen. */
    path: string
    /** Modell-Alias für Claude Code, leer = Standard des Abos. */
    model: string
  }
  gemini: {
    model: string
    /** Ob gespeicherte Erinnerungen an Gemini mitgeschickt werden dürfen. */
    sendMemory: boolean
  }
  google: {
    /** Mit welchem Google-Konto Helios verbunden ist (nur zur Anzeige) */
    email: string | null
  }
  projects: Project[]
  activeProjectId: string
  leftPanelOpen: boolean
  rightPanelOpen: boolean
}

export type Role = 'user' | 'assistant'

export interface MemoryProposal {
  id: string
  text: string
  status: 'pending' | 'saved' | 'rejected'
}

/** Ein Werkzeug-Schritt, z. B. [websuche] Wetter Berlin. */
export interface ToolStep {
  id: string
  /** Kurzname für die Anzeige, z. B. websuche, datei, code, terminal. */
  tool: string
  label: string
  status: 'running' | 'ok' | 'error' | 'denied'
  /** Kurze Zusammenfassung des Ergebnisses. */
  summary?: string
}

/** Eine Aktion, die auf dein [j] oder [n] wartet (Stufe Gelb). */
export interface ToolConfirm {
  id: string
  chatId: string
  tool: string
  title: string
  /** Was genau passiert: Code, Befehl, Pfad oder Dateiinhalt. */
  detail: string
  /** Zusatzinfo, z. B. Arbeitsordner oder "überschreibt bestehende Datei". */
  note?: string
  /** Mehr als ja/nein, z. B. [j] senden / [e] als Entwurf / [n] nein. Die erste Wahl ist die Hauptaktion. */
  choices?: ConfirmChoice[]
}

export interface ConfirmChoice {
  /** Taste, z. B. "e" */
  key: string
  label: string
  value: string
}

// ---------- Stufe 3: Planung, Projekte, Lernen ----------

export type PlanStepStatus = 'offen' | 'laeuft' | 'erledigt' | 'uebersprungen'

export interface PlanStep {
  text: string
  status: PlanStepStatus
  /** Braucht dieser Schritt eine Bestätigung (Stufe Gelb)? */
  gelb?: boolean
}

export interface Plan {
  id: string
  title: string
  steps: PlanStep[]
  state: 'wartet' | 'laeuft' | 'fertig' | 'abgelehnt'
}

export interface QuizItem {
  id: string
  thema: string
  frage: string
  antworten: string[]
  /** Index der richtigen Antwort (0 = [a]) */
  richtig: number
  erklaerung: string
  nummer?: number
  gesamt?: number
  /** Index der gewählten Antwort; fehlt = noch offen, -1 = übersprungen */
  gewaehlt?: number
  /** Text über der Frage, z. B. eine genauere Erklärung zur vorigen Frage */
  einleitung?: string
}

export interface Flashcard {
  /** Stapel + Zeilennummer, z. B. "Ableitungen:4" */
  id: string
  stapel: string
  frage: string
  antwort: string
  /** Leitner-Stufe 0–5 */
  stufe: number
  /** Fällig ab (YYYY-MM-DD) */
  faellig: string
}

/** 1 = nochmal, 2 = schwer, 3 = gewusst */
export type CardRating = 1 | 2 | 3

export interface ProjectTask {
  /** Laufende Nummer in der Aufgabenliste, ab 1 */
  nr: number
  text: string
  done: boolean
  /** Fällig am (YYYY-MM-DD) */
  due?: string
}

export interface ProjectInfo {
  id: string
  name: string
  goal: string
  /** Termin des Projekts (YYYY-MM-DD) */
  due?: string
  tasks: ProjectTask[]
  /** Weitere Notizen im Projektordner (Dateinamen) */
  files: string[]
  /** Pfad der Projektnotiz relativ zum Vault */
  notePath?: string
  vaultReady: boolean
}

/** Alles, was auf eine Eingabe von dir wartet. */
export type Interaction =
  | ({ kind: 'confirm' } & ToolConfirm)
  | { kind: 'plan'; id: string; chatId: string; plan: Plan; reason: string }
  | { kind: 'quiz'; id: string; chatId: string; item: QuizItem }
  | { kind: 'cards'; id: string; chatId: string; cards: Flashcard[] }

export type InteractionAnswer =
  | { kind: 'confirm'; ok: boolean; choice?: string }
  | { kind: 'plan'; choice: 'ja' | 'aendern' | 'nein'; text?: string }
  /** choice: gewählte Antwort oder null; next: wie es weitergeht */
  | { kind: 'quiz'; choice: number | null; next: 'weiter' | 'erklaeren' | 'stopp' }
  | { kind: 'cards'; ratings: { id: string; rating: CardRating }[] }

export interface ChatMessage {
  id: string
  role: Role
  text: string
  createdAt: string
  provider?: ProviderId
  depth?: AnswerDepth
  error?: string
  proposals?: MemoryProposal[]
  steps?: ToolStep[]
  plan?: Plan
  quiz?: QuizItem[]
}

export interface Chat {
  id: string
  title: string
  projectId: string
  createdAt: string
  updatedAt: string
  messages: ChatMessage[]
  /** Datei im Vault, relativ zum Vault-Ordner (z. B. Agent/Chats/…md). */
  notePath?: string
  /** Hat der Nutzer zugestimmt, dass dieser Chat an Gemini geht? */
  geminiConsent?: boolean
  /** Erklär-Modus: Helios führt mit Hinweisen zur Lösung, statt sie zu verraten. */
  learnMode?: boolean
}

export interface ChatSummary {
  id: string
  title: string
  projectId: string
  updatedAt: string
}

export type LogLevel = 'info' | 'tool' | 'warn' | 'error' | 'confirm'

export interface LogEntry {
  id: string
  time: string
  level: LogLevel
  text: string
}

export type MemoryKind = 'vorlieben' | 'fakten'

export interface MemoryEntry {
  id: string
  kind: MemoryKind
  text: string
}

export interface VaultStatus {
  configured: boolean
  path: string | null
  exists: boolean
  agentFolderReady: boolean
}

export interface DetectedVault {
  path: string
  open: boolean
}

export interface ProviderCheck {
  ok: boolean
  detail: string
}

export interface UsageInfo {
  provider: ProviderId
  /** Auslastung des Abo-Fensters 0–1 (nur Claude Code). */
  utilization?: number
  window?: string
  resetsAt?: number
}

export type SendResult =
  | { ok: true }
  | { ok: false; code: 'GEMINI_CONSENT_REQUIRED' | 'BUSY' | 'NO_KEY' | 'EMPTY' | 'NOT_FOUND'; message: string }

/** Ereignisse vom Hauptprozess an die Oberfläche. */
export interface HeliosEvents {
  'agent:state': { chatId: string | null; state: AgentState; detail?: string }
  'agent:delta': { chatId: string; messageId: string; text: string }
  'agent:step': { chatId: string; messageId: string; step: ToolStep }
  'agent:interaction': { chatId: string; interaction: Interaction | null }
  'agent:plan': { chatId: string; messageId: string; plan: Plan }
  'agent:quiz': { chatId: string; messageId: string; item: QuizItem }
  'projects:changed': { projectId: string }
  'learn:changed': { due: number }
  'agent:done': { chatId: string; chat: Chat }
  'log:entry': LogEntry
  'memory:changed': MemoryEntry[]
  'usage': UsageInfo
}

export interface GoogleStatus {
  /** Client-ID und Clientschlüssel eingetragen */
  configured: boolean
  connected: boolean
  email: string | null
  /** Rechte, die bei der Anmeldung nicht erteilt wurden */
  missing: string[]
}

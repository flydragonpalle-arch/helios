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
}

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
  'agent:confirm': { chatId: string; confirm: ToolConfirm | null }
  'agent:done': { chatId: string; chat: Chat }
  'log:entry': LogEntry
  'memory:changed': MemoryEntry[]
  'usage': UsageInfo
}

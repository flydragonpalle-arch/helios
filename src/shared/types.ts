// Gemeinsame Typen für Hauptprozess, Preload und Oberfläche.

export type ProviderId = 'claude-code' | 'gemini'

export type AnimationLevel = 'calm' | 'live' | 'power' | 'max'
/** Stufe 6b: schnell = eigene Schnellsuche, schnelleres Modell, knappe Antworten; gruendlich = wie vorher */
export type Tempo = 'schnell' | 'gruendlich'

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
  /** fehlt bei alten Einstellungen = schnell */
  tempo?: Tempo
  /** Stufe 8: bei knappem Claude-Limit automatisch zu Gemini (fehlt = an) */
  autoSwitch?: boolean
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
    /** Adresse des Standardkontos (nur zur Anzeige und für den E-Mail-Code) */
    email: string | null
    /** Stufe 5a: verbundene Google-Konten (Zugänge liegen im Schlüsselbund) */
    accounts?: GoogleAccount[]
    /** Standardkonto für Neues (Mail, Termin, Drive) */
    defaultId?: string | null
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
  | RotInteraction
  | { kind: 'tresor'; id: string; chatId: string; name: string; fields: TresorShownField[] }

export type InteractionAnswer =
  | { kind: 'confirm'; ok: boolean; choice?: string }
  | { kind: 'plan'; choice: 'ja' | 'aendern' | 'nein'; text?: string }
  /** choice: gewählte Antwort oder null; next: wie es weitergeht */
  | { kind: 'quiz'; choice: number | null; next: 'weiter' | 'erklaeren' | 'stopp' }
  | { kind: 'cards'; ratings: { id: string; rating: CardRating }[] }
  /** Stufe Rot: Masterpasswort, E-Mail-Code und (beim Anlegen im Tresor) die Werte. Geht nie an die KI. */
  | { kind: 'rot'; ok: boolean; password?: string; code?: string; values?: Record<string, string> }
  | { kind: 'tresor'; ok: boolean }

/** Stufe 8: Anhang einer Nachricht (liegt in Obsidian unter Agent/Anhänge/) */
export type AttachmentKind = 'bild' | 'audio' | 'video' | 'datei'
export interface Attachment {
  name: string
  mime: string
  size: number
  kind: AttachmentKind
  /** Pfad im Vault, z. B. Agent/Anhänge/2026-12/… */
  rel: string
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
  plan?: Plan
  quiz?: QuizItem[]
  /** Stufe 5: Aufträge an Spezialisten in dieser Antwort */
  team?: TeamMember[]
  /** Stufe 8: Fotos, Audio, Videos, Dateien */
  attachments?: Attachment[]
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
/** Stufe 5: die Spezialisten im Team von Helios */
export type SpezialistId = 'recherche' | 'code' | 'finanzen' | 'lernen'

/** Ein Auftrag an einen Spezialisten, live im Chat sichtbar. */
export interface TeamMember {
  id: string
  spezialist: SpezialistId
  auftrag: string
  status: 'running' | 'waiting' | 'done' | 'error'
  steps: ToolStep[]
  /** Bericht an Helios (aufklappbar) */
  result?: string
  error?: string
  /** Dauer in Sekunden, wenn fertig */
  secs?: number
}

/** Stufe 7: Handy-Zugang */
export interface FernInfo {
  active: boolean
  running: boolean
  /** Tailscale-Adresse des Macs, null = Tailscale läuft nicht */
  address: string | null
  /** Kopplungs-Link (nur wenn Tailscale läuft) */
  url: string | null
  /** QR-Code des Links als Bild */
  qr: string | null
  devices: { id: string; name: string; added: string; seen: string }[]
}

export interface HeliosEvents {
  'agent:state': { chatId: string | null; state: AgentState; detail?: string }
  'agent:delta': { chatId: string; messageId: string; text: string }
  'agent:step': { chatId: string; messageId: string; step: ToolStep }
  'agent:interaction': { chatId: string; interaction: Interaction | null }
  'agent:plan': { chatId: string; messageId: string; plan: Plan }
  'agent:quiz': { chatId: string; messageId: string; item: QuizItem }
  'agent:team': { chatId: string; messageId: string; member: TeamMember }
  'projects:changed': { projectId: string }
  'learn:changed': { due: number }
  'agent:done': { chatId: string; chat: Chat }
  'log:entry': LogEntry
  'memory:changed': MemoryEntry[]
  'usage': UsageInfo
  'rot:changed': RotStatus
  'boerse:changed': BoerseData
  'auto:changed': Routine[]
}

export interface GoogleStatus {
  /** Client-ID und Clientschlüssel eingetragen */
  configured: boolean
  connected: boolean
  /** Adresse des Standardkontos */
  email: string | null
  /** Rechte, die bei der Anmeldung nicht erteilt wurden */
  missing: string[]
  /** Alle Konten mit Status */
  accounts: GoogleAccountStatus[]
}

/** Ein Google-Konto in Helios. Name frei wählbar, z. B. Privat oder Schule. */
export interface GoogleAccount {
  /** Kurze Kennung, z. B. k1 */
  id: string
  name: string
  email: string
}

export interface GoogleAccountStatus extends GoogleAccount {
  isDefault: boolean
  /** Zugang vorhanden (false = abgelaufen, neu verbinden) */
  ok: boolean
}

// ---------- Stufe 4b: Stufe Rot, Tresor, Börse, Automatisierung ----------

/** Rote Box: genaue Vorschau, Masterpasswort und ggf. Code aus der E-Mail. */
export interface RotInteraction {
  kind: 'rot'
  id: string
  chatId: string
  tool: string
  title: string
  /** Genaue Vorschau (Betrag, Empfänger, Wertpapier …) */
  detail: string
  note?: string
  /** Masterpasswort nötig (sonst gilt noch das 5-Minuten-Fenster) */
  password: boolean
  /** Code per E-Mail nötig: an diese (gekürzte) Adresse geschickt */
  emailTo: string | null
  /** Eingabefelder, z. B. beim Anlegen im Tresor */
  fields?: TresorField[]
  /** Fehler vom letzten Versuch, z. B. „Masterpasswort falsch“ */
  error?: string
  /** Beschriftung der Hauptaktion, z. B. „Order senden“ */
  confirmLabel: string
}

export interface TresorField {
  key: string
  label: string
  /** Wird verdeckt eingegeben und angezeigt */
  secret: boolean
}

/** Feld in der Tresor-Anzeige. Geheime Werte kommen nur über das token (kopieren/zeigen). */
export interface TresorShownField extends TresorField {
  value?: string
  token?: string
}

export interface TresorIndexEntry {
  id: string
  name: string
  fields: TresorField[]
  updatedAt: string
}

export interface TresorEntry {
  id: string
  name: string
  fields: (TresorField & { value: string })[]
  updatedAt: string
}

export interface RotStatus {
  /** Masterpasswort eingerichtet */
  setUp: boolean
  /** Restzeit des 5-Minuten-Fensters für echtes Geld in Sekunden (0 = gesperrt) */
  windowLeft: number
  /** Nach zu vielen Fehlversuchen gesperrt: Sekunden bis zum nächsten Versuch */
  lockedFor: number
  entries: TresorIndexEntry[]
  /** E-Mail-Code möglich (Google verbunden) */
  emailReady: boolean
}

export interface Quote {
  symbol: string
  name: string
  /** Handelswährung, z. B. USD */
  currency: string
  price: number
  /** Kurs in Euro */
  priceEur: number
  /** Änderung heute in Prozent */
  changePct: number
  /** Änderung über einen Monat in Prozent */
  monthPct: number
  /** Schlusskurse der letzten Wochen in Euro, für den Verlauf */
  spark: number[]
  /** Zeitpunkt des Kurses (ISO) */
  time: string
}

export interface DepotPosition {
  symbol: string
  name: string
  stueck: number
  /** Durchschnittlicher Einstand pro Stück in Euro */
  einstand: number
}

export interface DepotOrder {
  zeit: string
  aktion: 'kauf' | 'verkauf'
  symbol: string
  name: string
  stueck: number
  kurs: number
}

export interface BoerseData {
  watchlist: { symbol: string; name: string }[]
  muster: { start: number; cash: number; positions: DepotPosition[]; orders: DepotOrder[] }
  marktlage: { zeit: string; punkte: { titel: string; text: string }[]; quellen: string[] } | null
  /** Name des verbundenen Brokers oder null */
  broker: string | null
  /** Stufe 5b: vorbereitete Orders für Plus500 (Helios sendet nichts, der Nutzer tippt sie selbst ein) */
  zettel?: OrderZettel[]
}

/** Ein Order-Zettel für Plus500 (CFD). Kurse und Beträge in Euro. */
export interface OrderZettel {
  id: string
  zeit: string
  aktion: 'kauf' | 'verkauf'
  symbol: string
  name: string
  /** Einheiten (Plus500 „Menge“) */
  menge: number
  /** Kurs beim Erstellen (verzögert) */
  kurs: number
  hebel: number
  stopLoss: number | null
  takeProfit: number | null
  /** Positionswert = Menge × Kurs */
  positionswert: number
  /** Nötige Sicherheitsleistung = Positionswert / Hebel */
  margin: number
  /** Verlust, wenn der Stop-Loss greift */
  risiko: number | null
  /** Gewinn, wenn Take-Profit erreicht wird */
  chance: number | null
  grund: string
  status: 'offen' | 'ausgefuehrt' | 'verworfen'
  /** Tatsächlicher Kurs beim Eintippen, falls genannt */
  ausgefuehrtZu?: number
}

export interface Routine {
  id: string
  name: string
  /** Auftrag an Helios, z. B. „Termine heute, wichtige Mails, Watchlist“ */
  auftrag: string
  /** Wochentage 1 = Mo … 7 = So */
  tage: number[]
  /** HH:MM, lokale Zeit */
  uhrzeit: string
  aktiv: boolean
  projectId: string
  createdAt: string
  lastRun: string | null
  lastStatus: 'ok' | 'fehler' | null
  /** Notiz des letzten Laufs (relativ zum Vault) */
  lastNote: string | null
  lastChatId: string | null
}

/** Automatisierung mit nächstem Lauf (für die Anzeige) */
export type RoutineInfo = Routine & { next: string | null }

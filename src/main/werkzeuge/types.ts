// Gemeinsame Typen der Werkzeuge.

import type { ConfirmChoice, Interaction, InteractionAnswer, LogLevel } from '../../shared/types'

/** Was eine Bestätigung (Stufe Gelb) dem Nutzer zeigt. */
export interface ConfirmRequest {
  tool: string
  title: string
  detail: string
  note?: string
}

export interface ChoiceRequest extends ConfirmRequest {
  choices: ConfirmChoice[]
}

/** Umgebung, in der ein Werkzeug läuft. Wird pro Anfrage vom Kern erzeugt. */
export interface ToolContext {
  signal: AbortSignal
  /** Benutzerordner, z. B. /Users/ferdinand */
  home: string
  /** Obsidian-Vault oder null */
  vaultPath: string | null
  /** Eigener Arbeitsordner für Code (im App-Ordner) */
  workDir: string
  /** Stufe 8: ganzen Obsidian-Vault ohne Nachfrage lesen (nur bei Claude; bei Gemini gingen private Notizen an Google) */
  vaultOpen?: boolean
  /** Weitere gesperrte Ordner, z. B. der App-Ordner mit den verschlüsselten Schlüsseln */
  blockedDirs: string[]
  /** Fragt den Nutzer (rote Box mit [j]/[n]). true = erlaubt. */
  confirm(req: ConfirmRequest): Promise<boolean>
  /** Wie confirm, aber mit mehreren Möglichkeiten. Liefert den value der Wahl oder null (nein/abgebrochen). */
  choose(req: ChoiceRequest): Promise<string | null>
  /** Wartet auf eine Eingabe im Chat (Plan-Freigabe, Quiz, Karteikarten). */
  interact<K extends InteractionRequest['kind']>(req: Extract<InteractionRequest, { kind: K }>): Promise<Extract<InteractionAnswer, { kind: K }>>
  log(level: LogLevel, text: string): void
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never
/** Eine Interaktion, bevor der Kern ihr eine ID gibt. */
export type InteractionRequest = DistributiveOmit<Interaction, 'id' | 'chatId'>

/** JSON-Schema eines Parameters (vereinfachte Form, wie sie MCP und Gemini verstehen). */
export type ParamProp =
  | { type: 'string' | 'number' | 'integer' | 'boolean'; description?: string; enum?: string[] }
  | { type: 'array'; description?: string; items: ParamProp }
  | { type: 'object'; description?: string; properties: Record<string, ParamProp>; required: string[] }

export interface ParamSchema {
  type: 'object'
  properties: Record<string, ParamProp>
  required: string[]
}

export interface ToolDef {
  /** Technischer Name, z. B. datei_lesen */
  name: string
  /** Kurzname für die Anzeige im Chat, z. B. datei */
  short: string
  description: string
  parameters: ParamSchema
  /** Verwaltungs-Werkzeug (Plan, Quiz): zählt nicht als Schritt und erscheint nicht als Schrittzeile. */
  meta?: boolean
  /** Beschriftung des Schritts im Chat, z. B. den Pfad oder die Suchanfrage. */
  label(args: Record<string, unknown>): string
  run(args: Record<string, unknown>, ctx: ToolContext): Promise<string>
}

/** Der Nutzer hat abgelehnt oder die Aktion ist gesperrt. */
export class ToolDenied extends Error {
  constructor(message: string, readonly blocked = false) {
    super(message)
  }
}

export function str(args: Record<string, unknown>, key: string, required = true): string {
  const v = args[key]
  if (typeof v === 'string' && v.trim()) return v
  if (typeof v === 'number') return String(v)
  if (required) throw new Error(`Parameter "${key}" fehlt`)
  return ''
}

export function num(args: Record<string, unknown>, key: string, required = true): number | undefined {
  const v = args[key]
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN
  if (Number.isFinite(n)) return n
  if (required) throw new Error(`Parameter "${key}" fehlt oder ist keine Zahl`)
  return undefined
}

/** Liste von Objekten aus den Argumenten (manche Modelle schicken sie als JSON-Text). */
export function list(args: Record<string, unknown>, key: string): Record<string, unknown>[] {
  let v = args[key]
  if (typeof v === 'string') {
    try {
      v = JSON.parse(v)
    } catch {
      throw new Error(`Parameter "${key}" muss eine Liste sein`)
    }
  }
  if (!Array.isArray(v)) throw new Error(`Parameter "${key}" muss eine Liste sein`)
  return v.map((x) => (typeof x === 'string' ? { text: x } : (x ?? {}) as Record<string, unknown>))
}

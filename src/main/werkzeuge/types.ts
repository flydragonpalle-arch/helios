// Gemeinsame Typen der Werkzeuge.

import type { LogLevel } from '../../shared/types'

/** Was eine Bestätigung (Stufe Gelb) dem Nutzer zeigt. */
export interface ConfirmRequest {
  tool: string
  title: string
  detail: string
  note?: string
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
  /** Weitere gesperrte Ordner, z. B. der App-Ordner mit den verschlüsselten Schlüsseln */
  blockedDirs: string[]
  /** Fragt den Nutzer (rote Box mit [j]/[n]). true = erlaubt. */
  confirm(req: ConfirmRequest): Promise<boolean>
  log(level: LogLevel, text: string): void
}

/** JSON-Schema der Parameter (vereinfachte Form, wie sie MCP und Gemini verstehen). */
export interface ParamSchema {
  type: 'object'
  properties: Record<string, { type: 'string' | 'number' | 'integer' | 'boolean'; description: string; enum?: string[] }>
  required: string[]
}

export interface ToolDef {
  /** Technischer Name, z. B. datei_lesen */
  name: string
  /** Kurzname für die Anzeige im Chat, z. B. datei */
  short: string
  description: string
  parameters: ParamSchema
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

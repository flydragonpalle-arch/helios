import type { ProviderId, UsageInfo } from '../../shared/types'
import type { ToolDef, ToolRunner } from '../werkzeuge'

export interface ProviderRequest {
  system: string
  messages: { role: 'user' | 'assistant'; text: string }[]
  signal: AbortSignal
  onDelta: (text: string) => void
  /** Ein neuer Antwortabschnitt beginnt (nach einem Werkzeug-Schritt): bisher gestreamten Text verwerfen. */
  onTurn?: () => void
  onUsage?: (u: UsageInfo) => void
  /** Werkzeuge für diese Anfrage. Fehlt es, antwortet das Gehirn ohne Werkzeuge. */
  tools?: ToolRunner
  /** Nur Claude Code: Adresse der lokalen Werkzeug-Schnittstelle (MCP). */
  mcpUrl?: string
  /** Tempo schnell: schnelleres Modell, nur die Claude-Websuche als Reserve (Stufe 6b) */
  fast?: boolean
  /** Stufe 8: Anhänge der neuen Nachricht (absolute Pfade) */
  files?: ProviderFile[]
}

export interface ProviderFile { path: string; mime: string; kind: 'bild' | 'audio' | 'video' | 'datei'; name: string }

export interface Provider {
  id: ProviderId
  label: string
  /** Zusätzliche Werkzeuge, die nur dieses Gehirn mitbringt (z. B. Websuche bei Gemini). */
  extraTools?(): ToolDef[]
  /** Liefert den vollständigen Antworttext. Wirft ProviderError bei Problemen. */
  send(req: ProviderRequest): Promise<string>
}

export class ProviderError extends Error {
  constructor(
    message: string,
    readonly hint?: string
  ) {
    super(message)
  }
}

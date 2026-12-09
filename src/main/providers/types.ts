import type { ProviderId, UsageInfo } from '../../shared/types'

export interface ProviderRequest {
  system: string
  messages: { role: 'user' | 'assistant'; text: string }[]
  signal: AbortSignal
  onDelta: (text: string) => void
  onUsage?: (u: UsageInfo) => void
}

export interface Provider {
  id: ProviderId
  label: string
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

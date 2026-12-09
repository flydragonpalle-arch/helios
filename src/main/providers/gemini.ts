// Gehirn "Gemini": Google Gemini über einen kostenlosen API-Schlüssel aus Google AI Studio.

import { GoogleGenAI } from '@google/genai'
import { ProviderError, type Provider, type ProviderRequest } from './types'

export const DEFAULT_GEMINI_MODEL = 'gemini-flash-latest'

export class GeminiProvider implements Provider {
  id = 'gemini' as const
  label = 'Gemini'

  constructor(
    private readonly getKey: () => string | null,
    private readonly getModel: () => string
  ) {}

  async send(req: ProviderRequest): Promise<string> {
    const apiKey = this.getKey()
    if (!apiKey) throw new ProviderError('Kein Gemini-Schlüssel hinterlegt.', 'Trage ihn unter Einstellungen › Gehirn ein (Google AI Studio › Get API key).')
    const ai = new GoogleGenAI({ apiKey })
    let text = ''
    try {
      const stream = await ai.models.generateContentStream({
        model: this.getModel() || DEFAULT_GEMINI_MODEL,
        contents: req.messages.map((m) => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: m.text }] })),
        config: { systemInstruction: req.system, abortSignal: req.signal }
      })
      for await (const chunk of stream) {
        const t = chunk.text ?? ''
        if (t) {
          text += t
          req.onDelta(t)
        }
      }
    } catch (e) {
      if (req.signal.aborted) throw new ProviderError('Abgebrochen.')
      throw explainGemini(e)
    }
    return text
  }
}

export function explainGemini(e: unknown): ProviderError {
  const msg = e instanceof Error ? e.message : String(e)
  if (/API key not valid|API_KEY_INVALID|401|403|PERMISSION_DENIED/i.test(msg)) {
    return new ProviderError('Der Gemini-Schlüssel wurde abgelehnt.', 'Prüfe den Schlüssel unter Einstellungen › Gehirn.')
  }
  if (/429|RESOURCE_EXHAUSTED|quota/i.test(msg)) {
    return new ProviderError('Das kostenlose Gemini-Kontingent ist gerade aufgebraucht.', 'Warte etwas oder wechsle oben auf Claude Code.')
  }
  if (/not found|404/i.test(msg)) {
    return new ProviderError('Das gewählte Gemini-Modell gibt es nicht (mehr).', 'Wähle unter Einstellungen › Gehirn ein anderes Modell aus der Liste.')
  }
  return new ProviderError(`Gemini-Fehler: ${msg}`)
}

/** Modelle, die Text erzeugen können, für die Auswahl in den Einstellungen. */
export async function listGeminiModels(apiKey: string): Promise<string[]> {
  const ai = new GoogleGenAI({ apiKey })
  const names: string[] = []
  try {
    const pager = await ai.models.list()
    for await (const m of pager) {
      const name = (m.name ?? '').replace(/^models\//, '')
      if (!name.startsWith('gemini')) continue
      if (m.supportedActions && !m.supportedActions.includes('generateContent')) continue
      if (/embedding|image|tts|audio|live/i.test(name)) continue
      names.push(name)
    }
  } catch (e) {
    throw explainGemini(e)
  }
  return names.sort()
}

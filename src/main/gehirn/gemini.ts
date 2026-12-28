// Gehirn "Gemini": Google Gemini über einen kostenlosen API-Schlüssel aus Google AI Studio.
// Mit Werkzeugen: Gemini ruft Funktionen auf, Helios führt sie über ToolRunner aus
// (gleiche Regeln wie bei Claude Code) und gibt die Ergebnisse zurück.
// Die Websuche nutzt die Google-Suche von Gemini in einer eigenen, kleinen Anfrage.

import { GoogleGenAI, type Content, type FunctionCall, type Part } from '@google/genai'
import { WEBPAGE_TOOL, type ToolDef } from '../werkzeuge'

/** Runden mit Werkzeugen pro Antwort. Die echte Schrittgrenze setzt der ToolRunner durch; Plan und Quiz zählen dort nicht. */
const MAX_TURNS = 120
import { str } from '../werkzeuge/types'
import { promises as fs } from 'node:fs'
import { ProviderError, type Provider, type ProviderFile, type ProviderRequest } from './types'

/** Bis zu dieser Größe gehen Dateien direkt in die Anfrage, größere über die Datei-Schnittstelle von Google */
const INLINE_MAX = 18 * 1024 * 1024

export const DEFAULT_GEMINI_MODEL = 'gemini-flash-latest'
/** Stufe 8: Reihenfolge, wenn das Kontingent eines Modells leer ist */
export const GEMINI_FALLBACK = ['gemini-flash-latest', 'gemini-flash-lite-latest']

export class GeminiProvider implements Provider {
  id = 'gemini' as const
  label = 'Gemini'

  constructor(
    private readonly getKey: () => string | null,
    private readonly getModel: () => string
  ) {}

  private client(): GoogleGenAI {
    const apiKey = this.getKey()
    if (!apiKey) throw new ProviderError('Kein Gemini-Schlüssel hinterlegt.', 'Trage ihn unter Einstellungen › Gehirn ein (Google AI Studio › Get API key).')
    return new GoogleGenAI({ apiKey })
  }

  private model(): string {
    return this.getModel() || DEFAULT_GEMINI_MODEL
  }

  /** Ob ein Schlüssel hinterlegt ist */
  available(): boolean {
    return !!this.getKey()
  }

  /** Stufe 8: Datei als Teil einer Anfrage (klein direkt, groß hochgeladen) */
  private async mediaPart(ai: GoogleGenAI, f: ProviderFile, signal: AbortSignal): Promise<Part> {
    const st = await fs.stat(f.path)
    if (st.size <= INLINE_MAX) return { inlineData: { mimeType: f.mime, data: (await fs.readFile(f.path)).toString('base64') } }
    let file = await ai.files.upload({ file: f.path, config: { mimeType: f.mime, displayName: f.name } })
    // Videos verarbeitet Google erst; höchstens 2 Minuten warten
    for (let i = 0; file.state === 'PROCESSING' && i < 60 && !signal.aborted; i++) {
      await new Promise((r) => setTimeout(r, 2000))
      file = await ai.files.get({ name: file.name! })
    }
    if (file.state === 'FAILED' || !file.uri) throw new ProviderError(`Google konnte ${f.name} nicht verarbeiten.`)
    return { fileData: { fileUri: file.uri, mimeType: f.mime } }
  }

  /** Stufe 8: Audio abschreiben bzw. Video beschreiben (für Claude, das beides nicht direkt versteht) */
  async describeMedia(f: ProviderFile, signal: AbortSignal): Promise<string> {
    const ai = this.client()
    const part = await this.mediaPart(ai, f, signal)
    const ask = f.kind === 'audio'
      ? 'Schreibe die Audioaufnahme wörtlich ab (Sprache wie gesprochen). Kennzeichne Sprecherwechsel. Ohne Sprache: beschreibe kurz, was zu hören ist.'
      : 'Beschreibe das Video genau: was passiert, wer und was zu sehen ist, eingeblendeter Text. Gesprochenes wörtlich abschreiben.'
    const r = await ai.models.generateContent({ model: this.model(), contents: [{ role: 'user', parts: [part, { text: ask }] }], config: { abortSignal: signal } })
    return (r.text ?? '').trim()
  }

  extraTools(): ToolDef[] {
    const search: ToolDef = {
      name: 'websuche',
      short: 'websuche',
      description: 'Sucht im Internet (Google) nach aktuellen Informationen: Nachrichten, Wetter, Preise, Kurse, Öffnungszeiten, Fakten. Gibt eine Zusammenfassung mit Quellen zurück.',
      parameters: { type: 'object', properties: { anfrage: { type: 'string', description: 'Suchanfrage, z. B. "Wetter Berlin heute"' } }, required: ['anfrage'] },
      label: (a) => String(a.anfrage ?? ''),
      run: async (args, ctx) => {
        const r = await this.client().models.generateContent({
          model: this.model(),
          contents: str(args, 'anfrage'),
          config: {
            tools: [{ googleSearch: {} }],
            abortSignal: ctx.signal,
            systemInstruction: 'Beantworte die Suchanfrage sachlich und knapp anhand der Suchergebnisse. Nenne Zahlen, Daten und Uhrzeiten genau. Erfinde nichts.'
          }
        })
        const chunks = r.candidates?.[0]?.groundingMetadata?.groundingChunks ?? []
        const sources = [...new Map(chunks.flatMap((c) => (c.web?.uri ? [[c.web.uri, c.web.title ?? c.web.uri] as const] : []))).entries()]
        const list = sources.slice(0, 8).map(([uri, title]) => `- ${title}: ${uri}`).join('\n')
        return `${r.text ?? '(keine Antwort)'}${list ? `\n\nQuellen:\n${list}` : ''}`
      }
    }
    return [search, WEBPAGE_TOOL]
  }

  async send(req: ProviderRequest): Promise<string> {
    const ai = this.client()
    const contents: Content[] = req.messages.map((m) => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: m.text }] }))
    // Stufe 8: Fotos, Audio und Videos gehen direkt an Gemini (mit der neuen Nachricht)
    const last = contents.at(-1)
    if (last && req.files?.length) {
      for (const f of req.files) if (f.kind !== 'datei' || f.mime === 'application/pdf') last.parts!.unshift(await this.mediaPart(ai, f, req.signal))
    }
    const tools = req.tools
      ? [{ functionDeclarations: req.tools.tools.map((t) => ({ name: t.name, description: t.description, parametersJsonSchema: t.parameters })) }]
      : undefined
    const models = [...new Set([this.model(), ...GEMINI_FALLBACK])]
    let m = 0
    try {
      for (let turn = 0; turn <= MAX_TURNS; turn++) {
        if (turn > 0) req.onTurn?.()
        let stream: Awaited<ReturnType<typeof ai.models.generateContentStream>>
        try {
          stream = await ai.models.generateContentStream({
            model: models[m],
            contents,
            config: { systemInstruction: req.system, abortSignal: req.signal, tools }
          })
        } catch (e) {
          // Stufe 8: Kontingent dieses Modells leer → nächstes Gemini-Modell (eigenes Kontingent)
          if (m < models.length - 1 && /429|RESOURCE_EXHAUSTED|quota/i.test(e instanceof Error ? e.message : String(e))) {
            m++
            turn--
            continue
          }
          throw e
        }
        let text = ''
        const parts: Part[] = []
        const calls: FunctionCall[] = []
        for await (const chunk of stream) {
          for (const p of chunk.candidates?.[0]?.content?.parts ?? []) {
            parts.push(p)
            if (p.functionCall) calls.push(p.functionCall)
            else if (p.text && !p.thought) {
              text += p.text
              req.onDelta(p.text)
            }
          }
        }
        if (!calls.length || !req.tools) return text
        contents.push({ role: 'model', parts })
        const responses: Part[] = []
        for (const c of calls) {
          const r = await req.tools.call(c.name ?? '', (c.args ?? {}) as Record<string, unknown>)
          responses.push({ functionResponse: { id: c.id, name: c.name, response: r.isError ? { error: r.text } : { output: r.text } } })
        }
        contents.push({ role: 'user', parts: responses })
      }
      throw new ProviderError('Zu viele Werkzeug-Runden in einer Antwort.', 'Stell die Frage enger oder teile sie in mehrere Schritte auf.')
    } catch (e) {
      if (req.signal.aborted) throw new ProviderError('Abgebrochen.')
      if (e instanceof ProviderError) throw e
      throw explainGemini(e)
    }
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

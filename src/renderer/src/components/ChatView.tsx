import { useEffect, useRef, useState } from 'react'
import type { AgentState, AnswerDepth, Chat, ChatMessage, MemoryKind, ProviderId } from '../../../shared/types'
import { RichText } from '../lib/richText'

const PROVIDER_LABEL: Record<ProviderId, string> = { 'claude-code': 'Claude Code', gemini: 'Gemini' }

export interface PendingConsent {
  text: string
  depth: AnswerDepth
  message: string
}

interface Props {
  chat: Chat | null
  projectName: string
  provider: ProviderId
  state: AgentState
  busy: boolean
  streaming: { messageId: string; text: string } | null
  consent: PendingConsent | null
  notice: string
  onSend: (text: string, depth?: AnswerDepth) => void
  onCancel: () => void
  onConsent: (yes: boolean) => void
  onProposal: (messageId: string, proposalId: string, accept: boolean, kind: MemoryKind) => void
  onOpenNote: (rel: string) => void
}

export function ChatView(p: Props) {
  const [draft, setDraft] = useState('')
  const endRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const messages = p.chat?.messages ?? []
  const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant' && !m.error)

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [messages.length, p.streaming?.text, p.consent])

  useEffect(() => {
    if (!p.busy) inputRef.current?.focus()
  }, [p.busy, p.chat?.id])

  const send = () => {
    const t = draft.trim()
    if (!t || p.busy) return
    p.onSend(t)
    setDraft('')
  }

  return (
    <main className="center panel-glow">
      <header className="center-head">
        <div className="center-title">
          <span className="ct-name">{p.chat?.title ?? 'Neuer Chat'}</span>
          <span className="ct-sub">{p.projectName} · Gehirn: {PROVIDER_LABEL[p.provider]}</span>
        </div>
        {p.chat?.notePath && (
          <button className="ghost" onClick={() => p.onOpenNote(p.chat!.notePath!)}>In Obsidian öffnen</button>
        )}
      </header>

      <div className="term" role="log" aria-live="polite">
        {messages.length === 0 && !p.streaming && (
          <div className="term-empty">
            <p><span className="pr-agent">helios &gt;</span> Bereit. Worum geht es?</p>
            <p className="muted">Enter sendet, Shift+Enter macht eine neue Zeile. Unter jeder Antwort: [+] mehr Details, [++] vollständige Analyse.</p>
          </div>
        )}
        {messages.map((m) =>
          p.streaming?.messageId === m.id ? null : (
            <MessageRow
              key={m.id}
              m={m}
              isLast={m.id === lastAssistant?.id}
              busy={p.busy}
              onDepth={(d) => p.onSend('', d)}
              onProposal={p.onProposal}
            />
          )
        )}
        {p.busy && (
          <div className="msg msg-agent">
            <span className="pr-agent">helios &gt;</span>{' '}
            {p.streaming?.text ? (
              <>
                <RichText text={p.streaming.text} />
                <span className="cursor" aria-hidden="true" />
              </>
            ) : (
              <span className="thinking">[denkt nach] {PROVIDER_LABEL[p.provider]} …</span>
            )}
          </div>
        )}
        {p.consent && (
          <div className="confirm-box red" role="alertdialog" aria-label="Bestätigung nötig">
            <span className="cb-title">! bestätigung nötig</span>
            <span>{p.consent.message}</span>
            <span className="muted">Erinnerungen aus deinem Gedächtnis werden an Gemini nur mitgeschickt, wenn du das in den Einstellungen erlaubst.</span>
            <div className="cb-actions">
              <button className="btn-yes" onClick={() => p.onConsent(true)}>[j] ja, an Gemini senden</button>
              <button className="btn-no" onClick={() => p.onConsent(false)}>[n] nein</button>
            </div>
          </div>
        )}
        {p.notice && <div className="msg msg-error">[hinweis] {p.notice}</div>}
        <div ref={endRef} />
      </div>

      <form className="prompt-line" onSubmit={(e) => { e.preventDefault(); send() }}>
        <span className="pr-agent">&gt;</span>
        <textarea
          ref={inputRef}
          value={draft}
          rows={Math.min(8, Math.max(1, draft.split('\n').length))}
          placeholder={p.busy ? 'Helios antwortet …' : 'nachricht eingeben'}
          aria-label="Nachricht an Helios"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              send()
            } else if (e.key === 'Escape' && p.busy) {
              p.onCancel()
            }
          }}
        />
        {p.busy ? (
          <button type="button" className="btn-no" onClick={p.onCancel}>[esc] abbrechen</button>
        ) : (
          <button type="submit" className="btn-send" disabled={!draft.trim()}>senden</button>
        )}
        {!p.busy && !draft && <span className="cursor idle" aria-hidden="true" />}
      </form>
    </main>
  )
}

function MessageRow({ m, isLast, busy, onDepth, onProposal }: {
  m: ChatMessage
  isLast: boolean
  busy: boolean
  onDepth: (d: AnswerDepth) => void
  onProposal: Props['onProposal']
}) {
  const [kind, setKind] = useState<MemoryKind>('vorlieben')
  const [copied, setCopied] = useState(false)
  if (m.role === 'user') {
    return (
      <div className="msg msg-user">
        <span className="pr-user">du &gt;</span> <span className="pre">{m.text}</span>
      </div>
    )
  }
  if (m.error) {
    return <div className="msg msg-error">[fehler] {m.error}</div>
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(m.text)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      /* Zwischenablage nicht verfügbar */
    }
  }
  return (
    <div className="msg msg-agent">
      <span className="pr-agent">helios &gt;</span> <RichText text={m.text} />
      {m.proposals?.map((pr) =>
        pr.status === 'pending' ? (
          <div key={pr.id} className="confirm-box amber" role="group" aria-label="Gedächtnis-Vorschlag">
            <span className="cb-title">? merken</span>
            <span>{pr.text}</span>
            <div className="cb-actions">
              <label className="kind">
                als
                <select value={kind} onChange={(e) => setKind(e.target.value as MemoryKind)}>
                  <option value="vorlieben">Vorliebe</option>
                  <option value="fakten">Fakt</option>
                </select>
              </label>
              <button className="btn-yes" onClick={() => onProposal(m.id, pr.id, true, kind)}>[j] speichern</button>
              <button className="btn-no" onClick={() => onProposal(m.id, pr.id, false, kind)}>[n] verwerfen</button>
            </div>
          </div>
        ) : (
          <div key={pr.id} className="proposal-done">{pr.status === 'saved' ? `[gemerkt] ${pr.text}` : '[verworfen] Gedächtnis-Vorschlag'}</div>
        )
      )}
      <div className="msg-actions">
        {isLast && !busy && (
          <>
            <button className="act" onClick={() => onDepth('more')}>[+] mehr Details</button>
            <button className="act" onClick={() => onDepth('full')}>[++] vollständige Analyse</button>
          </>
        )}
        <button className="act" onClick={copy}>{copied ? '[kopiert]' : '[kopieren]'}</button>
      </div>
    </div>
  )
}

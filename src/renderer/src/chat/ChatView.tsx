import { useEffect, useRef, useState } from 'react'
import type { AgentState, AnswerDepth, Chat, ChatMessage, MemoryKind, ProviderId, ToolConfirm, ToolStep } from '../../../shared/types'
import { RichText } from './richText'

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
  /** Werkzeug-Schritte der Antwort, die gerade entsteht */
  liveSteps: ToolStep[]
  /** Aktion, die auf [j]/[n] wartet */
  toolConfirm: ToolConfirm | null
  consent: PendingConsent | null
  notice: string
  onSend: (text: string, depth?: AnswerDepth) => void
  onCancel: () => void
  onConsent: (yes: boolean) => void
  onToolConfirm: (id: string, yes: boolean) => void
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
  }, [messages.length, p.streaming?.text, p.consent, p.liveSteps.length, p.toolConfirm])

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
          <>
            <Steps steps={p.liveSteps} />
            {p.toolConfirm && <ToolConfirmBox c={p.toolConfirm} onAnswer={p.onToolConfirm} />}
            {!p.toolConfirm && (
              <div className="msg msg-agent">
                <span className="pr-agent">helios &gt;</span>{' '}
                {p.streaming?.text ? (
                  <>
                    <RichText text={p.streaming.text} />
                    <span className="cursor" aria-hidden="true" />
                  </>
                ) : (
                  <span className="thinking">
                    {p.state === 'tool' ? '[arbeitet] Werkzeug läuft …' : `[denkt nach] ${PROVIDER_LABEL[p.provider]} …`}
                  </span>
                )}
              </div>
            )}
          </>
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
            if (p.toolConfirm && !draft && (e.key === 'j' || e.key === 'n')) {
              e.preventDefault()
              p.onToolConfirm(p.toolConfirm.id, e.key === 'j')
            } else if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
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
    return (
      <>
        <Steps steps={m.steps ?? []} />
        <div className="msg msg-error">[fehler] {m.error}</div>
      </>
    )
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
    <>
    <Steps steps={m.steps ?? []} />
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
    </>
  )
}

const STEP_SUFFIX: Record<ToolStep['status'], string> = { running: ' …', ok: '', error: ' · fehler', denied: ' · abgelehnt' }

/** Türkise Werkzeugzeilen, z. B. [websuche] Wetter Berlin */
function Steps({ steps }: { steps: ToolStep[] }) {
  if (!steps.length) return null
  return (
    <div className="steps" aria-label="Werkzeug-Schritte">
      {steps.map((s) => (
        <div key={s.id} className={`step step-${s.status}`} title={s.summary}>
          <span className="step-tag">[{s.tool}]</span> <span className="step-label">{s.label}</span>
          <span className="step-suffix">{s.status === 'denied' && s.summary === 'gesperrt' ? ' · gesperrt' : STEP_SUFFIX[s.status]}</span>
        </div>
      ))}
    </div>
  )
}

/** Rote Box: Helios will etwas tun, das deine Bestätigung braucht (Stufe Gelb). */
function ToolConfirmBox({ c, onAnswer }: { c: ToolConfirm; onAnswer: (id: string, yes: boolean) => void }) {
  return (
    <div className="confirm-box red tool-confirm" role="alertdialog" aria-label="Bestätigung nötig">
      <span className="cb-title">! bestätigung nötig · {c.title}</span>
      <pre className="cb-detail">{c.detail}</pre>
      {c.note && <span className="muted small">{c.note}</span>}
      <div className="cb-actions">
        <button className="btn-yes" onClick={() => onAnswer(c.id, true)}>[j] ja, ausführen</button>
        <button className="btn-no" onClick={() => onAnswer(c.id, false)}>[n] nein</button>
        <span className="muted small">oder Taste j / n</span>
      </div>
    </div>
  )
}

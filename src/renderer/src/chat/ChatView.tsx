import { useEffect, useRef, useState } from 'react'
import { RotBox, TresorBox } from '../rot/RotBox'
import type {
  AgentState, AnswerDepth, Chat, ChatMessage, Interaction, InteractionAnswer, MemoryKind, Plan, ProviderId, QuizItem, ToolConfirm, ToolStep
} from '../../../shared/types'
import { RichText } from './richText'
import { useKeys } from '../hilfen/tasten'
import { PlanApproveBox, PlanBox } from '../planung/PlanBox'
import { QuizBox, QuizHistory } from '../lernen/Quiz'
import { CardsBox } from '../lernen/Karteikarten'
import { CenterTabs } from '../projekte/CenterTabs'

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
  /** Plan der Antwort, die gerade entsteht */
  livePlan: Plan | null
  /** Bereits beantwortete Quizfragen der Antwort, die gerade entsteht */
  liveQuiz: QuizItem[]
  /** Was gerade auf deine Eingabe wartet (Bestätigung, Plan, Quiz, Karten) */
  interaction: Interaction | null
  consent: PendingConsent | null
  notice: string
  onSend: (text: string, depth?: AnswerDepth) => void
  onCancel: () => void
  onConsent: (yes: boolean) => void
  onAnswer: (id: string, answer: InteractionAnswer) => void
  onProposal: (messageId: string, proposalId: string, accept: boolean, kind: MemoryKind) => void
  onOpenNote: (rel: string) => void
  onLearnMode: (on: boolean) => void
  onShowProject: () => void
}

export function ChatView(p: Props) {
  const [draft, setDraft] = useState('')
  const endRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const messages = p.chat?.messages ?? []
  const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant' && !m.error)

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [messages.length, p.streaming?.text, p.consent, p.liveSteps.length, p.interaction, p.livePlan, p.liveQuiz.length])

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
          <span className="ct-sub">{p.projectName} · Gehirn: {PROVIDER_LABEL[p.provider]}{p.chat?.learnMode ? ' · Erklär-Modus' : ''}</span>
        </div>
        <div className="head-actions">
          <button
            className={`toggle-pill${p.chat?.learnMode ? ' on' : ''}`}
            disabled={!p.chat || p.busy}
            aria-pressed={!!p.chat?.learnMode}
            title={p.chat ? 'Erklär-Modus: Helios gibt Hinweise und Fragen statt der fertigen Lösung' : 'Erst eine Nachricht schreiben'}
            onClick={() => p.onLearnMode(!p.chat?.learnMode)}
          >
            Erklär-Modus {p.chat?.learnMode ? 'an' : 'aus'}
          </button>
          {p.chat?.notePath && (
            <button className="ghost" onClick={() => p.onOpenNote(p.chat!.notePath!)}>In Obsidian öffnen</button>
          )}
          <CenterTabs view="chat" onChat={() => undefined} onProject={p.onShowProject} />
        </div>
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
            {p.livePlan && <PlanBox plan={p.livePlan} live />}
            <Steps steps={p.liveSteps} />
            <QuizHistory items={p.liveQuiz} />
            {p.interaction && <InteractionBox i={p.interaction} quiz={p.liveQuiz} onAnswer={p.onAnswer} />}
            {!p.interaction && (
              <div className="msg msg-agent">
                <span className="pr-agent">helios &gt;</span>{' '}
                {p.streaming?.text ? (
                  <>
                    <RichText text={p.streaming.text} />
                    <span className="cursor" aria-hidden="true" />
                  </>
                ) : (
                  <span className="thinking">
                    {p.state === 'tool' ? `[arbeitet] ${workingLabel(p.livePlan)}` : `[denkt nach] ${PROVIDER_LABEL[p.provider]} …`}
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
          data-prompt="true"
          value={draft}
          rows={Math.min(8, Math.max(1, draft.split('\n').length))}
          placeholder={p.interaction ? 'Helios wartet auf deine Auswahl oben (Tasten gehen auch)' : p.busy ? 'Helios antwortet …' : 'nachricht eingeben'}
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
    return (
      <>
        {m.plan && <PlanBox plan={m.plan} />}
        <Steps steps={m.steps ?? []} />
        <QuizHistory items={m.quiz ?? []} />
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
    {m.plan && <PlanBox plan={m.plan} />}
    <Steps steps={m.steps ?? []} />
    <QuizHistory items={m.quiz ?? []} />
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

function workingLabel(plan: Plan | null): string {
  if (!plan || plan.state !== 'laeuft') return 'Werkzeug läuft …'
  const i = plan.steps.findIndex((s) => s.status === 'laeuft')
  return i >= 0 ? `Schritt ${i + 1} von ${plan.steps.length} …` : 'Werkzeug läuft …'
}

/** Zeigt die passende Box für das, was gerade auf dich wartet. */
function InteractionBox({ i, quiz, onAnswer }: { i: Interaction; quiz: QuizItem[]; onAnswer: (id: string, a: InteractionAnswer) => void }) {
  switch (i.kind) {
    case 'confirm':
      return <ToolConfirmBox key={i.id} c={i} onAnswer={(id, ok, choice) => onAnswer(id, { kind: 'confirm', ok, ...(choice ? { choice } : {}) })} />
    case 'plan':
      return <PlanApproveBox key={i.id} id={i.id} plan={i.plan} reason={i.reason} onAnswer={onAnswer} />
    case 'quiz': {
      const answered = quiz.filter((q) => q.gewaehlt !== undefined && q.gewaehlt >= 0)
      const score = { richtig: answered.filter((q) => q.gewaehlt === q.richtig).length, beantwortet: answered.length }
      return <QuizBox key={i.id} id={i.id} item={i.item} score={score} onAnswer={onAnswer} />
    }
    case 'cards':
      return <CardsBox key={i.id} id={i.id} cards={i.cards} onAnswer={onAnswer} />
    case 'rot':
      return <RotBox key={i.id} i={i} onAnswer={onAnswer} />
    case 'tresor':
      return <TresorBox key={i.id} id={i.id} name={i.name} fields={i.fields} onClose={(id) => onAnswer(id, { kind: 'tresor', ok: true })} />
  }
}

/** Rote Box: Helios will etwas tun, das deine Bestätigung braucht (Stufe Gelb). */
function ToolConfirmBox({ c, onAnswer }: { c: ToolConfirm; onAnswer: (id: string, yes: boolean, choice?: string) => void }) {
  const choices = c.choices ?? []
  useKeys((k) => {
    if (choices.length) {
      const hit = choices.find((x) => x.key === k)
      if (!hit && k !== 'n') return
      onAnswer(c.id, !!hit && hit.value !== 'nein', hit?.value)
      return true
    }
    if (k !== 'j' && k !== 'n') return
    onAnswer(c.id, k === 'j')
    return true
  })
  return (
    <div className="confirm-box red tool-confirm" role="alertdialog" aria-label="Bestätigung nötig">
      <span className="cb-title">! bestätigung nötig · {c.title}</span>
      <pre className="cb-detail">{c.detail}</pre>
      {c.note && <span className="muted small">{c.note}</span>}
      {choices.length ? (
        <div className="cb-actions">
          {choices.map((x, i) => (
            <button key={x.value} className={i === 0 ? 'btn-yes' : 'btn-no'} onClick={() => onAnswer(c.id, x.value !== 'nein', x.value)}>
              [{x.key}] {x.label}
            </button>
          ))}
          <span className="muted small">oder Taste {choices.map((x) => x.key).join(' / ')}</span>
        </div>
      ) : (
        <div className="cb-actions">
          <button className="btn-yes" onClick={() => onAnswer(c.id, true)}>[j] ja, ausführen</button>
          <button className="btn-no" onClick={() => onAnswer(c.id, false)}>[n] nein</button>
          <span className="muted small">oder Taste j / n</span>
        </div>
      )}
    </div>
  )
}

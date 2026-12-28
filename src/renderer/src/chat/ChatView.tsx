import { useEffect, useRef, useState } from 'react'
import { RotBox, TresorBox } from '../rot/RotBox'
import type {
  AgentState, AnswerDepth, Chat, ChatMessage, Interaction, InteractionAnswer, MemoryKind, Plan, ProviderId, QuizItem, TeamMember, ToolConfirm, ToolStep
} from '../../../shared/types'
import { RichText } from './richText'
import { Steps } from './Steps'
import { TeamBox } from '../team/TeamBox'
import { useKeys } from '../hilfen/tasten'
import { PlanApproveBox, PlanBox } from '../planung/PlanBox'
import { QuizBox, QuizHistory } from '../lernen/Quiz'
import { CardsBox } from '../lernen/Karteikarten'
import { MOOD_COLOR, Orb3D, type OrbMood } from '../avatar/Orb3D'
import { isCommand, parseCommand, suggest, type CommandId } from '../befehle/befehle'
import type { AnimationLevel, Attachment } from '../../../shared/types'
import { KIND_ICON, sizeText, uploadFile, type PendingFile } from './anhaenge'

const PROVIDER_LABEL: Record<ProviderId, string> = { 'claude-code': 'Claude Code', gemini: 'Gemini' }

export interface PendingConsent {
  text: string
  depth: AnswerDepth
  attachments?: Attachment[]
  message: string
}

interface Props {
  chat: Chat | null
  projectName: string
  tempo: 'schnell' | 'gruendlich'
  provider: ProviderId
  state: AgentState
  busy: boolean
  streaming: { messageId: string; text: string } | null
  /** Werkzeug-Schritte der Antwort, die gerade entsteht */
  liveSteps: ToolStep[]
  /** Plan der Antwort, die gerade entsteht */
  livePlan: Plan | null
  /** Aufträge an Spezialisten in der Antwort, die gerade entsteht */
  liveTeam: TeamMember[]
  /** Bereits beantwortete Quizfragen der Antwort, die gerade entsteht */
  liveQuiz: QuizItem[]
  /** Was gerade auf deine Eingabe wartet (Bestätigung, Plan, Quiz, Karten) */
  interaction: Interaction | null
  consent: PendingConsent | null
  notice: string
  onSend: (text: string, depth?: AnswerDepth, attachments?: Attachment[]) => void
  onCancel: () => void
  onConsent: (yes: boolean) => void
  onAnswer: (id: string, answer: InteractionAnswer) => void
  onProposal: (messageId: string, proposalId: string, accept: boolean, kind: MemoryKind) => void
  onOpenNote: (rel: string) => void
  /** Farbe und Tempo der 3D-Kugel */
  mood: OrbMood
  animation: AnimationLevel
  /** Text unter der Kugel, z. B. „recherchiert“ */
  statusText: string
  userName: string
  /** Befehl aus dem Eingabefeld (/settings …) */
  onCommand: (id: CommandId, arg: string) => void
}

export function ChatView(p: Props) {
  const [draft, setDraft] = useState('')
  // Stufe 8: Anhänge, die mit der nächsten Nachricht gehen
  const [files, setFiles] = useState<PendingFile[]>([])
  const [drag, setDrag] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const camRef = useRef<HTMLInputElement>(null)
  const touch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches
  const addFiles = (list: FileList | File[] | null) => {
    for (const f of Array.from(list ?? []).slice(0, 10)) {
      void uploadFile(f, (pf) => setFiles((xs) => (xs.some((x) => x.id === pf.id) ? xs.map((x) => (x.id === pf.id ? pf : x)) : [...xs, pf])))
    }
  }
  const ready = files.filter((f) => f.status === 'ok' && f.att).map((f) => f.att!)
  const uploading = files.some((f) => f.status === 'laedt')
  const endRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const messages = p.chat?.messages ?? []
  const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant' && !m.error)

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [messages.length, p.streaming?.text, p.consent, p.liveSteps.length, p.interaction, p.livePlan, p.liveQuiz.length, p.liveTeam])

  useEffect(() => {
    if (!p.busy) inputRef.current?.focus()
  }, [p.busy, p.chat?.id])

  const [sel, setSel] = useState(0)
  const cmdMode = isCommand(draft)
  const sugg = cmdMode ? suggest(draft) : []
  const runCommand = () => {
    const exact = parseCommand(draft)
    const pick = exact ?? (sugg[sel] ? { cmd: sugg[sel], arg: '' } : null)
    if (!pick) return
    p.onCommand(pick.cmd.id, pick.arg)
    setDraft('')
    setSel(0)
  }

  const send = () => {
    const t = draft.trim()
    if (cmdMode) return runCommand()
    if ((!t && !ready.length) || p.busy || uploading) return
    p.onSend(t, 'normal', ready.length ? ready : undefined)
    setDraft('')
    for (const f of files) if (f.preview) URL.revokeObjectURL(f.preview)
    setFiles([])
  }
  const empty = messages.length === 0 && !p.streaming && !p.busy

  return (
    <main className={`center stage${empty ? ' is-empty' : ''}`}>
      <div className="orb-wrap">
        <Orb3D mood={p.mood} level={p.animation} className="orb" />
        <div className="orb-status" style={{ ['--oc' as string]: MOOD_COLOR[p.mood] }}><span className="dot" />{p.statusText}{p.chat?.learnMode ? ' · Erklär-Modus' : ''}</div>
        {empty && (
          <>
            <div className="hello">{p.userName ? `Was steht an, ${p.userName}?` : 'Was steht an?'}</div>
            <div className="hint">Tipp <kbd>/</kbd> für Befehle · <kbd>/help</kbd> erklärt alles</div>
          </>
        )}
      </div>

      <div className="term" role="log" aria-live="polite">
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
            <TeamBox team={p.liveTeam} live />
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

      <form
        className={`composer-wrap${drag ? ' is-drag' : ''}`}
        onSubmit={(e) => { e.preventDefault(); send() }}
        onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDrag(true) } }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); addFiles(e.dataTransfer.files) }}
      >
        {files.length > 0 && (
          <div className="att-tray">
            {files.map((f) => (
              <div key={f.id} className={`att-chip ${f.status}`} title={f.error ?? f.name}>
                {f.preview ? <img src={f.preview} alt="" /> : <span className="att-ic">{KIND_ICON[f.kind]}</span>}
                <span className="att-name">{f.status === 'fehler' ? `${f.name}: ${f.error}` : f.name}</span>
                {f.status === 'laedt' && <span className="att-spin" aria-label="lädt" />}
                {f.att && <span className="att-size">{sizeText(f.att.size)}</span>}
                <button type="button" className="att-x" aria-label="Entfernen" onClick={() => setFiles((xs) => xs.filter((x) => x.id !== f.id))}>✕</button>
              </div>
            ))}
          </div>
        )}
        {cmdMode && (
          <div className="palette" role="listbox" aria-label="Befehle">
            {sugg.length === 0 ? (
              <div className="pal-none">Kein Befehl „{draft.trim()}“. <b>/help</b> zeigt alle.</div>
            ) : (
              sugg.slice(0, 9).map((c, i) => (
                <button
                  type="button"
                  key={c.id}
                  role="option"
                  aria-selected={i === sel}
                  className={`pal-row${i === sel ? ' on' : ''}`}
                  onMouseEnter={() => setSel(i)}
                  onClick={() => { p.onCommand(c.id, ''); setDraft(''); setSel(0) }}
                >
                  <b>/{c.id}</b><span>{c.label}</span>
                </button>
              ))
            )}
          </div>
        )}
        <div className="composer">
          <input ref={fileRef} type="file" multiple hidden accept="image/*,video/*,audio/*,application/pdf,text/*" onChange={(e) => { addFiles(e.target.files); e.target.value = '' }} />
          <input ref={camRef} type="file" hidden accept="image/*,video/*" capture="environment" onChange={(e) => { addFiles(e.target.files); e.target.value = '' }} />
          <button type="button" className="att-btn" onClick={() => fileRef.current?.click()} aria-label="Datei anhängen" title="Foto, Video, Audio oder Datei anhängen (auch per Drag & Drop)">＋</button>
          {touch && <button type="button" className="att-btn" onClick={() => camRef.current?.click()} aria-label="Kamera" title="Foto oder Video aufnehmen">◉</button>}
          <textarea
            ref={inputRef}
            data-prompt="true"
            value={draft}
            rows={Math.min(8, Math.max(1, draft.split('\n').length))}
            placeholder={p.interaction ? 'Helios wartet auf deine Auswahl oben (Tasten gehen auch)' : p.busy ? 'Helios antwortet … (Befehle mit / gehen trotzdem)' : 'Schreib Helios … oder / für Befehle'}
            aria-label="Nachricht an Helios"
            onChange={(e) => { setDraft(e.target.value); setSel(0) }}
            onPaste={(e) => { if (e.clipboardData.files.length) { e.preventDefault(); addFiles(e.clipboardData.files) } }}
            onKeyDown={(e) => {
              if (cmdMode && sugg.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
                e.preventDefault()
                const n = Math.min(9, sugg.length)
                setSel((x) => (x + (e.key === 'ArrowDown' ? 1 : n - 1)) % n)
              } else if (cmdMode && e.key === 'Tab' && sugg[sel]) {
                e.preventDefault()
                setDraft(`/${sugg[sel].id}`)
              } else if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                send()
              } else if (e.key === 'Escape') {
                if (draft) setDraft('')
                else if (p.busy) p.onCancel()
              }
            }}
          />
          {p.busy && !cmdMode ? (
            <button type="button" className="send stop" onClick={p.onCancel} aria-label="Abbrechen" title="Abbrechen (Esc)">■</button>
          ) : (
            <button type="submit" className="send" disabled={(!draft.trim() && !ready.length) || uploading} aria-label="Senden">↑</button>
          )}
        </div>
        <div className="composer-foot">{cmdMode ? '↑↓ wählen · Tab ergänzen · ↵ öffnen · esc leeren' : `HELIOS · ${PROVIDER_LABEL[p.provider]} · ${p.tempo === 'schnell' ? 'schnell' : 'gründlich'} · ${p.projectName}`}</div>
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
        <span className="pr-user">du &gt;</span> {m.text && <span className="pre">{m.text}</span>}
        {(m.attachments ?? []).length > 0 && (
          <div className="att-sent">
            {m.attachments!.map((a) => <span key={a.rel} className="att-chip ok" title={a.rel}><span className="att-ic">{KIND_ICON[a.kind]}</span><span className="att-name">{a.name}</span><span className="att-size">{sizeText(a.size)}</span></span>)}
          </div>
        )}
      </div>
    )
  }
  if (m.error) {
    return (
      <>
        {m.plan && <PlanBox plan={m.plan} />}
        <Steps steps={m.steps ?? []} />
        <TeamBox team={m.team ?? []} />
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
    <TeamBox team={m.team ?? []} />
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

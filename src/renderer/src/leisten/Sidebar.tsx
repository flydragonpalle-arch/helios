import { useState } from 'react'
import type { AgentState, ChatSummary, Settings } from '../../../shared/types'
import { cleanError } from '../hilfen/errors'
import { Avatar, STATE_LABEL } from '../avatar/Avatar'

interface Props {
  settings: Settings
  state: AgentState
  stateDetail?: string
  chats: ChatSummary[]
  activeChatId: string | null
  onNewChat: () => void
  onOpenChat: (id: string) => void
  onSelectProject: (id: string) => void
  onAddProject: (name: string) => Promise<void>
  onOpenSettings: () => void
  onOpenAbout: () => void
  center: 'chat' | 'projekt'
  onShowProject: () => void
  /** Heute fällige Karteikarten */
  dueCards: number
  onReviewCards: () => void
  /** Google verbunden (Stufe 4a) */
  googleConnected: boolean
}

/** Werkzeuge ab Stufe 2 und 3. Grün = ohne Nachfrage, Gelb = mit [j]. */
const TOOLS: [string, 'gruen' | 'gelb', string?][] = [
  ['Websuche', 'gruen'], ['Webseiten lesen', 'gruen'], ['Dateien lesen', 'gruen'], ['Rechner', 'gruen'],
  ['Planung', 'gruen', 'große Pläne gibst du vorher mit [j] frei'], ['Projekte', 'gruen', 'schreibt nur in Agent/Projekte/'],
  ['Quiz & Karteikarten', 'gruen', 'schreibt nur in Agent/Lernen/'],
  ['Dateien schreiben', 'gelb'], ['Code ausführen', 'gelb'], ['Terminal', 'gelb']
]

/** Ab Stufe 4a, nur wenn Google verbunden ist. */
const GOOGLE_TOOLS: [string, 'gruen' | 'gelb', string][] = [
  ['Gmail lesen', 'gruen', 'Mails suchen und lesen'], ['Kalender lesen', 'gruen', 'Termine ansehen'],
  ['Drive lesen', 'gruen', 'Dateien suchen und lesen'], ['YouTube', 'gruen', 'Videos suchen'],
  ['Mail senden', 'gelb', 'zeigt die ganze Mail: [j] senden, [e] Entwurf, [n] nein'], ['Termine ändern', 'gelb', 'anlegen, ändern, löschen mit [j]'],
  ['Drive anlegen', 'gelb', 'neue Datei im Ordner Helios mit [j]']
]

export function Sidebar(p: Props) {
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [err, setErr] = useState('')
  const tools = p.googleConnected ? [...TOOLS, ...GOOGLE_TOOLS] : TOOLS
  const projectChats = p.chats.filter((c) => c.projectId === p.settings.activeProjectId).slice(0, 30)

  const submit = async () => {
    try {
      await p.onAddProject(name)
      setName('')
      setAdding(false)
      setErr('')
    } catch (e) {
      setErr(cleanError(e))
    }
  }

  return (
    <aside className="side side-left">
      <button className="avatar-block" onClick={p.onOpenAbout} title="Über Helios">
        <Avatar state={p.state} />
        <span className="avatar-name">Helios</span>
        <span className={`avatar-state st-text-${p.state}`}>● {STATE_LABEL[p.state]}{p.stateDetail ? ` · ${p.stateDetail}` : ''}</span>
      </button>

      <button className="btn-primary" onClick={p.onNewChat}>+ Neuer Chat</button>

      <section className="side-sec">
        <div className="sec-head">
          <span>Projekte</span>
          <button className="mini" onClick={() => setAdding((v) => !v)} aria-label="Projekt hinzufügen">+</button>
        </div>
        {adding && (
          <form className="add-row" onSubmit={(e) => { e.preventDefault(); void submit() }}>
            <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Projektname" aria-label="Projektname" />
            <button type="submit" className="mini">ok</button>
          </form>
        )}
        {err && <div className="err-line">{err}</div>}
        {p.settings.projects.map((pr) => (
          <div key={pr.id} className="proj-item">
            <button
              className={`list-item${pr.id === p.settings.activeProjectId ? ' active' : ''}`}
              onClick={() => p.onSelectProject(pr.id)}
            >
              {pr.name}
            </button>
            {pr.id === p.settings.activeProjectId && (
              <button className={`mini proj-open${p.center === 'projekt' ? ' on' : ''}`} onClick={p.onShowProject} title="Projekt-Übersicht öffnen" aria-label="Projekt-Übersicht">
                Übersicht
              </button>
            )}
          </div>
        ))}
      </section>

      {p.dueCards > 0 && (
        <section className="side-sec">
          <div className="sec-head"><span>Lernen</span></div>
          <button className="due-cards" onClick={p.onReviewCards} title="Helios fragt die fälligen Karteikarten ab">
            <span>{p.dueCards} {p.dueCards === 1 ? 'Karte' : 'Karten'} fällig</span>
            <span className="due-go">[abfragen]</span>
          </button>
        </section>
      )}

      <section className="side-sec grow">
        <div className="sec-head"><span>Verlauf</span></div>
        <div className="scroll-list">
          {projectChats.length === 0 && <div className="muted small">Noch keine Chats in diesem Projekt.</div>}
          {projectChats.map((c) => (
            <button key={c.id} className={`list-item chat-item${c.id === p.activeChatId ? ' active' : ''}`} onClick={() => p.onOpenChat(c.id)} title={c.title}>
              {c.title}
            </button>
          ))}
        </div>
      </section>

      <section className="side-sec">
        <div className="sec-head"><span>Werkzeuge</span><span className="badge">{tools.length} aktiv</span></div>
        <div className="tools-list">
          {tools.map(([name, level, hint]) => (
            <span key={name} className={`tool-chip ${level}`} title={hint ?? (level === 'gelb' ? 'fragt vorher mit [j]/[n]' : 'ohne Nachfrage')}>{name}</span>
          ))}
        </div>
      </section>

      <div className="side-foot">
        <button className="list-item" onClick={p.onOpenSettings}>Einstellungen</button>
        <button className="list-item" onClick={p.onOpenAbout}>Über Helios</button>
      </div>
    </aside>
  )
}

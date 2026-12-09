import { useCallback, useEffect, useState } from 'react'
import type { ChatSummary, ProjectInfo } from '../../../shared/types'
import { helios } from '../api'
import { cleanError } from '../hilfen/errors'
import { CenterTabs } from './CenterTabs'
import { countdown, daysFromToday, dueLabel, longDate, relativeAgo } from './datum'

interface Props {
  projectId: string
  projectName: string
  chats: ChatSummary[]
  /** Ändert sich, wenn Helios am Projekt etwas geändert hat */
  refreshKey: number
  onShowChat: () => void
  onOpenChat: (id: string) => void
  onOpenNote: (rel: string) => void
  onOpenSettings: () => void
}

/** P1: Projektseite mit Ziel, Termin, Fortschritt, Aufgaben, Notizen und letzten Chats. Alles liegt in Obsidian. */
export function ProjectView(p: Props) {
  const [info, setInfo] = useState<ProjectInfo | null>(null)
  const [err, setErr] = useState('')
  const [editGoal, setEditGoal] = useState(false)
  const [goal, setGoal] = useState('')
  const [due, setDue] = useState('')
  const [task, setTask] = useState('')
  const [taskDue, setTaskDue] = useState('')

  const load = useCallback(async () => {
    try {
      setInfo(await helios().projects.get(p.projectId))
      setErr('')
    } catch (e) {
      setErr(cleanError(e))
    }
  }, [p.projectId])

  useEffect(() => {
    void load()
  }, [load, p.refreshKey])

  const run = async (fn: () => Promise<ProjectInfo>) => {
    try {
      setInfo(await fn())
      setErr('')
    } catch (e) {
      setErr(cleanError(e))
    }
  }

  const chats = p.chats.filter((c) => c.projectId === p.projectId).slice(0, 5)
  const done = info?.tasks.filter((t) => t.done).length ?? 0
  const total = info?.tasks.length ?? 0
  const pct = total ? Math.round((done / total) * 100) : 0
  // offene Aufgaben nach Fälligkeit, erledigte unten
  const tasks = [...(info?.tasks ?? [])].sort((a, b) => Number(a.done) - Number(b.done) || (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.nr - b.nr)
  const folder = info?.notePath ? info.notePath.slice(0, info.notePath.lastIndexOf('/') + 1) : ''

  return (
    <main className="center panel-glow">
      <header className="center-head">
        <div className="center-title">
          <span className="ct-name">{p.projectName}</span>
          <span className="ct-sub">Projekt · Übersicht</span>
        </div>
        <div className="head-actions">
          <CenterTabs view="projekt" onChat={p.onShowChat} onProject={() => void load()} />
        </div>
      </header>

      <div className="proj">
        {err && <div className="msg msg-error">[hinweis] {err}</div>}
        {info && !info.vaultReady && (
          <div className="pbox">
            <h3>Projektseite braucht Obsidian</h3>
            <p className="muted">Ziel, Termin und Aufgaben speichert Helios als Notiz in deinem Vault unter Agent/Projekte/. Richte zuerst den Vault ein.</p>
            <button className="btn-yes" onClick={p.onOpenSettings}>Einstellungen › Obsidian</button>
          </div>
        )}
        {info?.vaultReady && (
          <>
            <section className="proj-top">
              <h2>{info.name}</h2>
              {editGoal ? (
                <form className="goal-edit" onSubmit={(e) => { e.preventDefault(); void run(() => helios().projects.setGoal(p.projectId, goal, due || null)).then(() => setEditGoal(false)) }}>
                  <input autoFocus value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="Ziel, z. B. Note 2 oder besser" aria-label="Ziel" />
                  <input type="date" value={due} onChange={(e) => setDue(e.target.value)} aria-label="Termin" />
                  <button type="submit" className="btn-yes">speichern</button>
                  <button type="button" className="btn-no" onClick={() => setEditGoal(false)}>zurück</button>
                </form>
              ) : (
                <div className="goal">
                  {info.goal ? <>Ziel: {info.goal}</> : <span className="muted">Noch kein Ziel.</span>}
                  {info.due && (
                    <span className={daysFromToday(info.due) <= 3 ? 'soon' : ''}> · {longDate(info.due)} · {countdown(info.due)}</span>
                  )}{' '}
                  <button className="act" onClick={() => { setGoal(info.goal); setDue(info.due ?? ''); setEditGoal(true) }}>[bearbeiten]</button>
                </div>
              )}
              <div className="bar proj-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${pct}%` }} /></div>
              <div className="goal small">{total ? `${done} von ${total} Aufgaben erledigt` : 'Noch keine Aufgaben. Bitte Helios im Chat um einen Plan oder trag selbst welche ein.'}</div>
            </section>

            <div className="cols2">
              <section className="pbox">
                <h3>Aufgaben</h3>
                {tasks.map((t) => {
                  const d = t.due ? daysFromToday(t.due) : null
                  return (
                    <label key={t.nr} className={`todo${t.done ? ' done' : ''}`}>
                      <input type="checkbox" checked={t.done} onChange={(e) => void run(() => helios().projects.toggleTask(p.projectId, t.nr, e.target.checked))} />
                      <span className="todo-text">{t.text}</span>
                      {t.due && <span className={`due${!t.done && d !== null && d <= 1 ? ' soon' : ''}`}>{dueLabel(t.due)}</span>}
                    </label>
                  )
                })}
                <form className="add-task" onSubmit={(e) => { e.preventDefault(); if (task.trim()) void run(() => helios().projects.addTask(p.projectId, task, taskDue || undefined)).then(() => { setTask(''); setTaskDue('') }) }}>
                  <input value={task} onChange={(e) => setTask(e.target.value)} placeholder="Neue Aufgabe" aria-label="Neue Aufgabe" />
                  <input type="date" value={taskDue} onChange={(e) => setTaskDue(e.target.value)} aria-label="Fällig am" />
                  <button type="submit" className="mini" disabled={!task.trim()} aria-label="Aufgabe hinzufügen">+</button>
                </form>
              </section>

              <div className="proj-side">
                <section className="pbox">
                  <h3>Notizen &amp; Wissen</h3>
                  {info.files.length === 0 && <div className="muted small">Leg weitere Notizen in den Projektordner, dann erscheinen sie hier.</div>}
                  {info.files.map((f) => (
                    <button key={f} className="link-row" onClick={() => p.onOpenNote(`${folder}${f}`)}>{f.replace(/\.md$/, '')}</button>
                  ))}
                </section>
                <section className="pbox">
                  <h3>Letzte Chats</h3>
                  {chats.length === 0 && <div className="muted small">Noch keine Chats in diesem Projekt.</div>}
                  {chats.map((c) => (
                    <button key={c.id} className="link-row" onClick={() => p.onOpenChat(c.id)}>
                      <span>{c.title}</span><span className="muted small"> · {relativeAgo(c.updatedAt)}</span>
                    </button>
                  ))}
                </section>
                <section className="pbox">
                  <h3>Liegt in Obsidian</h3>
                  <button className="link-row mono small" onClick={() => info.notePath && p.onOpenNote(info.notePath)}>{info.notePath}</button>
                </section>
              </div>
            </div>
          </>
        )}
      </div>
    </main>
  )
}

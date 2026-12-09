import { useEffect, useRef, useState } from 'react'
import type { LogEntry, MemoryEntry, MemoryKind } from '../../../shared/types'
import { cleanError } from '../hilfen/errors'

interface Props {
  logs: LogEntry[]
  memory: MemoryEntry[]
  vaultReady: boolean
  onAddMemory: (kind: MemoryKind, text: string) => Promise<void>
  onEditMemory: (entry: MemoryEntry, text: string | null) => Promise<void>
  onOpenSettings: () => void
}

export function RightPanel(p: Props) {
  const logEnd = useRef<HTMLDivElement>(null)
  const [tab, setTab] = useState<MemoryKind>('vorlieben')
  const [draft, setDraft] = useState('')
  const [err, setErr] = useState('')

  useEffect(() => {
    logEnd.current?.scrollIntoView({ block: 'end' })
  }, [p.logs.length])

  const run = async (fn: () => Promise<void>) => {
    try {
      setErr('')
      await fn()
    } catch (e) {
      setErr(cleanError(e))
    }
  }

  const entries = p.memory.filter((m) => m.kind === tab)

  return (
    <aside className="side side-right">
      <section className="side-sec log-sec">
        <div className="sec-head"><span>Aktivitätsprotokoll</span></div>
        <div className="scroll-list log-list">
          {p.logs.map((l) => (
            <div key={l.id} className={`log-row lv-${l.level}`}>
              <span className="log-time">{l.time.slice(11, 16)}</span>
              <span className="log-text">{l.text}</span>
            </div>
          ))}
          <div ref={logEnd} />
        </div>
      </section>

      <section className="side-sec mem-sec">
        <div className="sec-head"><span>Gedächtnis</span></div>
        {!p.vaultReady ? (
          <div className="muted small">
            Das Gedächtnis liegt in Obsidian.{' '}
            <button className="link" onClick={p.onOpenSettings}>Jetzt einrichten</button>
          </div>
        ) : (
          <>
            <div className="tabs" role="tablist">
              {(['vorlieben', 'fakten'] as const).map((k) => (
                <button key={k} role="tab" aria-selected={tab === k} className={`tab${tab === k ? ' active' : ''}`} onClick={() => setTab(k)}>
                  {k === 'vorlieben' ? 'Vorlieben' : 'Fakten'} ({p.memory.filter((m) => m.kind === k).length})
                </button>
              ))}
            </div>
            <div className="scroll-list mem-list">
              {entries.length === 0 && <div className="muted small">Noch nichts gespeichert. Helios schlägt Erinnerungen vor, du entscheidest.</div>}
              {entries.map((e) => (
                <MemoryRow key={e.id} entry={e} onEdit={(t) => run(() => p.onEditMemory(e, t))} />
              ))}
            </div>
            <form className="add-row" onSubmit={(ev) => { ev.preventDefault(); if (draft.trim()) void run(async () => { await p.onAddMemory(tab, draft); setDraft('') }) }}>
              <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={tab === 'vorlieben' ? 'Neue Vorliebe …' : 'Neuer Fakt …'} aria-label="Neue Erinnerung" />
              <button type="submit" className="mini" disabled={!draft.trim()}>+</button>
            </form>
            {err && <div className="err-line">{err}</div>}
            <div className="muted tiny">Liegt in Obsidian unter Agent/Gedächtnis. Jeder Eintrag ist änderbar und löschbar.</div>
          </>
        )}
      </section>
    </aside>
  )
}

function MemoryRow({ entry, onEdit }: { entry: MemoryEntry; onEdit: (text: string | null) => Promise<void> }) {
  const [mode, setMode] = useState<'view' | 'edit' | 'delete'>('view')
  const [text, setText] = useState(entry.text)
  if (mode === 'edit') {
    return (
      <form className="mem-row editing" onSubmit={(e) => { e.preventDefault(); void onEdit(text).then(() => setMode('view')) }}>
        <input autoFocus value={text} onChange={(e) => setText(e.target.value)} aria-label="Erinnerung bearbeiten" />
        <button type="submit" className="mini">ok</button>
        <button type="button" className="mini" onClick={() => { setText(entry.text); setMode('view') }}>x</button>
      </form>
    )
  }
  return (
    <div className="mem-row">
      <span className="mem-text">{entry.text}</span>
      {mode === 'delete' ? (
        <span className="mem-actions">
          <button className="mini danger" onClick={() => void onEdit(null)}>[j] löschen</button>
          <button className="mini" onClick={() => setMode('view')}>[n]</button>
        </span>
      ) : (
        <span className="mem-actions">
          <button className="mini" onClick={() => setMode('edit')} aria-label="Bearbeiten">ändern</button>
          <button className="mini" onClick={() => setMode('delete')} aria-label="Löschen">löschen</button>
        </span>
      )}
    </div>
  )
}

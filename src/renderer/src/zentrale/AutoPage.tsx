import { useEffect, useState } from 'react'
import type { RoutineInfo } from '../../../shared/types'
import { helios } from '../api'
import { cleanError } from '../hilfen/errors'
import { Seite } from './Seite'

const TAG = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']
const tageText = (t: number[]) => {
  const k = t.join(',')
  if (k === '1,2,3,4,5,6,7') return 'täglich'
  if (k === '1,2,3,4,5') return 'Mo–Fr'
  if (k === '6,7') return 'Sa, So'
  return t.map((x) => TAG[x - 1]).join(', ')
}
const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : '–'

interface Props {
  busy: boolean
  onAsk: (text: string) => void
  onOpenChat: (id: string) => void
  onOpenNote: (rel: string) => void
}

/** Automatisierung: wiederkehrende Aufgaben. Laufen nur, solange Helios offen ist. */
export function AutoPage({ busy, onAsk, onOpenChat, onOpenNote }: Props) {
  const [list, setList] = useState<RoutineInfo[]>([])
  const [err, setErr] = useState('')
  const [running, setRunning] = useState<string | null>(null)

  useEffect(() => {
    const load = () => void helios().auto.list().then(setList)
    load()
    return helios().on('auto:changed', load)
  }, [])

  const run = async (fn: () => Promise<RoutineInfo[]>) => {
    try {
      setList(await fn())
      setErr('')
    } catch (e) {
      setErr(cleanError(e))
    }
  }

  return (
    <Seite
      title="Automatisierung"
      sub="Wiederkehrende Aufgaben · laufen nur, solange Helios offen ist · Verpasstes holt Helios beim Start nach"
      actions={<button className="btn-yes" disabled={busy} onClick={() => onAsk('Ich möchte eine neue Automatisierung anlegen. Frag mich kurz, was, wann und wie oft.')}>+ Neue Automatisierung</button>}
    >
      {err && <div className="msg msg-error">[hinweis] {err}</div>}
      {list.length === 0 && (
        <section className="pbox">
          <h3>Noch keine Automatisierungen</h3>
          <p className="muted">Sag Helios zum Beispiel: „Jeden Werktag um 7 Uhr: meine Termine, wichtige ungelesene Mails und die Watchlist“ oder „Freitags um 17 Uhr ein Börsen-Wochenbericht“.</p>
          <p className="muted small">Automatisierungen dürfen nur lesen und recherchieren. Senden, Ändern und Handeln passieren nie von selbst. Das Ergebnis kommt als Mac-Mitteilung und als Notiz unter Agent/Automatisierung/.</p>
        </section>
      )}
      <div className="auto-list">
        {list.map((r) => (
          <section key={r.id} className={`pbox auto-item${r.aktiv ? '' : ' paused'}`}>
            <div className="auto-head">
              <h3>{r.name}</h3>
              <span className="badge">{tageText(r.tage)} um {r.uhrzeit}</span>
              <span className={`auto-state ${r.aktiv ? 'on' : ''}`}>{r.aktiv ? '● aktiv' : '❚❚ pausiert'}</span>
            </div>
            <p className="auto-task">{r.auftrag}</p>
            <div className="auto-meta">
              <span>Nächster Lauf: <b>{r.aktiv ? when(r.next) : '–'}</b></span>
              <span>
                Letzter Lauf: <b>{when(r.lastRun)}</b>
                {r.lastStatus && <em className={r.lastStatus === 'ok' ? 'up' : 'dn'}> {r.lastStatus === 'ok' ? '✓' : '✗ Fehler'}</em>}
              </span>
            </div>
            <div className="auto-actions">
              <button className="mini" disabled={busy || running !== null} onClick={() => { setRunning(r.id); void run(() => helios().auto.runNow(r.id)).finally(() => setRunning(null)) }}>
                {running === r.id ? 'läuft …' : 'jetzt ausführen'}
              </button>
              <button className="mini" onClick={() => void run(() => helios().auto.setActive(r.id, !r.aktiv))}>{r.aktiv ? 'pausieren' : 'fortsetzen'}</button>
              {r.lastNote && <button className="mini" onClick={() => onOpenNote(r.lastNote!)}>Ergebnis in Obsidian</button>}
              {r.lastChatId && <button className="mini" onClick={() => onOpenChat(r.lastChatId!)}>Ergebnis-Chat</button>}
              <button className="mini danger" onClick={() => { if (confirm(`Automatisierung „${r.name}“ löschen? Bisherige Ergebnisse in Obsidian bleiben.`)) void run(() => helios().auto.remove(r.id)) }}>löschen</button>
            </div>
          </section>
        ))}
      </div>
    </Seite>
  )
}

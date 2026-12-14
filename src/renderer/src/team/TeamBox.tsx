// Team-Box im Chat: jeder Spezialist mit Auftrag, aktuellem Schritt und Status.
// [+] klappt Auftrag, Schritte und Bericht auf.

import { useState } from 'react'
import type { SpezialistId, TeamMember } from '../../../shared/types'
import { RichText } from '../chat/richText'
import { Steps } from '../chat/Steps'
import './team.css'

export const SPEZIALIST_NAME: Record<SpezialistId, string> = {
  recherche: 'Recherche',
  code: 'Code',
  finanzen: 'Finanzen',
  lernen: 'Lernen + Schreiben'
}

const GLYPH: Record<TeamMember['status'], string> = { running: '●', waiting: '◐', done: '✓', error: '✕' }

export function TeamBox({ team, live }: { team: TeamMember[]; live?: boolean }) {
  const [open, setOpen] = useState<Record<string, boolean>>({})
  if (!team.length) return null
  const done = team.filter((m) => m.status === 'done' || m.status === 'error').length
  const allDone = done === team.length
  return (
    <div className={`team${live && !allDone ? ' team-live' : ''}`} aria-label="Team">
      <div className="team-head">
        <span>[team] {team.length} {team.length === 1 ? 'Spezialist' : 'Spezialisten'}</span>
        <span>{allDone ? 'alle fertig' : `${done} von ${team.length} fertig`}</span>
      </div>
      {team.map((m) => {
        const isOpen = !!open[m.id]
        return (
          <div key={m.id} className={`team-member tm-${m.status}`}>
            <div className="tm-row">
              <span className="tm-glyph" aria-hidden="true">{GLYPH[m.status]}</span>
              <span className="tm-name">{SPEZIALIST_NAME[m.spezialist] ?? m.spezialist}</span>
              <span className="tm-task" title={m.auftrag}>{oneLine(m.auftrag)}</span>
              <span className="tm-now">{nowText(m)}</span>
              <span className="tm-state">{stateText(m)}</span>
              <button className="act tm-toggle" aria-expanded={isOpen} onClick={() => setOpen((o) => ({ ...o, [m.id]: !isOpen }))}>
                {isOpen ? '[−]' : '[+]'}
              </button>
            </div>
            {isOpen && (
              <div className="tm-detail">
                <div className="tm-label">Auftrag von Helios</div>
                <div className="tm-auftrag">{m.auftrag}</div>
                {m.steps.length > 0 && <Steps steps={m.steps} />}
                {m.status === 'done' && m.result && (
                  <>
                    <div className="tm-label">Bericht</div>
                    <div className="tm-result"><RichText text={m.result} /></div>
                  </>
                )}
                {m.status === 'error' && <div className="tm-error">[fehler] {m.error}</div>}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

function oneLine(s: string): string {
  return s.replace(/\s+/g, ' ').trim()
}

function stepsText(n: number): string {
  return `${n} ${n === 1 ? 'Schritt' : 'Schritte'}`
}

/** Was er gerade tut, bzw. wie lange es gedauert hat. */
function nowText(m: TeamMember): string {
  if (m.status === 'running') {
    const cur = [...m.steps].reverse().find((s) => s.status === 'running') ?? m.steps.at(-1)
    return cur ? `[${cur.tool}] ${oneLine(cur.label)}` : 'denkt nach …'
  }
  if (m.status === 'waiting') return 'wartet auf deine Bestätigung'
  return `${m.secs !== undefined ? `${m.secs} s · ` : ''}${stepsText(m.steps.length)}`
}

function stateText(m: TeamMember): string {
  return { running: 'läuft', waiting: 'wartet', done: 'fertig', error: 'fehler' }[m.status]
}

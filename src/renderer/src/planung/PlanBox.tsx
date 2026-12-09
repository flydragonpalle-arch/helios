import { useState } from 'react'
import type { InteractionAnswer, Plan } from '../../../shared/types'
import { useKeys } from '../hilfen/tasten'

const BOX = { offen: '[ ]', laeuft: '[>]', erledigt: '[x]', uebersprungen: '[-]' } as const
const STATE_NOTE: Record<Plan['state'], string> = { wartet: 'nicht freigegeben', laeuft: '', fertig: 'fertig', abgelehnt: 'abgelehnt' }

/** Türkise Checkliste im Chat, wird live abgehakt. */
export function PlanBox({ plan, live }: { plan: Plan; live?: boolean }) {
  const done = plan.steps.filter((s) => s.status === 'erledigt' || s.status === 'uebersprungen').length
  const pct = plan.steps.length ? Math.round((done / plan.steps.length) * 100) : 0
  const note = live && plan.state === 'wartet' ? 'wartet auf Freigabe' : STATE_NOTE[plan.state]
  return (
    <div className={`plan plan-${plan.state}`} aria-label={`Plan: ${plan.title}`}>
      <div className="plan-head">
        <span>[plan] {plan.title}</span>
        <span>{done} von {plan.steps.length}{note ? ` · ${note}` : ''}</span>
      </div>
      <div className="bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${pct}%` }} /></div>
      {plan.steps.map((s, i) => (
        <div key={i} className={`plan-row ${s.status}`}>
          <span className="box">{BOX[s.status]}</span>
          <span className="plan-text">{s.text}</span>
          {s.gelb && <span className="sub gelb">braucht [j]</span>}
        </div>
      ))}
    </div>
  )
}

/** Gelbe Box: großer Plan wartet auf [j] so machen / [ä] ändern / [n] abbrechen. */
export function PlanApproveBox({ id, plan, reason, onAnswer }: { id: string; plan: Plan; reason: string; onAnswer: (id: string, a: InteractionAnswer) => void }) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState('')
  const answer = (a: InteractionAnswer) => onAnswer(id, a)
  useKeys((k) => {
    if (editing) return
    if (k === 'j') answer({ kind: 'plan', choice: 'ja' })
    else if (k === 'ä' || k === 'a') setEditing(true)
    else if (k === 'n') answer({ kind: 'plan', choice: 'nein' })
    else return
    return true
  })
  return (
    <div className="confirm-box amber plan-approve" role="alertdialog" aria-label="Plan freigeben">
      <span className="cb-title">? plan freigeben · {plan.title}{reason ? ` · ${reason}` : ''}</span>
      {plan.steps.map((s, i) => (
        <div key={i} className={`plan-row${s.gelb ? ' gelb' : ''}`}>
          <span className="box">{i + 1}</span>
          <span className="plan-text">{s.text}</span>
          {s.gelb && <span className="sub gelb">braucht [j]</span>}
        </div>
      ))}
      {editing ? (
        <form className="cb-actions" onSubmit={(e) => { e.preventDefault(); if (text.trim()) answer({ kind: 'plan', choice: 'aendern', text }) }}>
          <input className="cb-input" autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="Was soll anders sein?" aria-label="Änderungswunsch"
            onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setEditing(false) } }} />
          <button type="submit" className="btn-yes" disabled={!text.trim()}>ändern lassen</button>
          <button type="button" className="btn-no" onClick={() => setEditing(false)}>zurück</button>
        </form>
      ) : (
        <div className="cb-actions">
          <button className="btn-yes" onClick={() => answer({ kind: 'plan', choice: 'ja' })}>[j] so machen</button>
          <button className="btn-no" onClick={() => setEditing(true)}>[ä] ändern</button>
          <button className="btn-no" onClick={() => answer({ kind: 'plan', choice: 'nein' })}>[n] abbrechen</button>
          <span className="muted small">Gelb-Schritte fragen trotzdem einzeln nach.</span>
        </div>
      )}
    </div>
  )
}

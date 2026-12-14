import { useEffect, useRef, useState } from 'react'
import type { InteractionAnswer, RotInteraction, TresorShownField } from '../../../shared/types'
import { helios } from '../api'
import { useKeys } from '../hilfen/tasten'
import './rot.css'

/** Rote Box der Stufe Rot: genaue Vorschau, Masterpasswort, ggf. Code aus der E-Mail und Eingabefelder. */
export function RotBox({ i, onAnswer }: { i: RotInteraction; onAnswer: (id: string, a: InteractionAnswer) => void }) {
  const [pw, setPw] = useState('')
  const [code, setCode] = useState('')
  const [values, setValues] = useState<Record<string, string>>({})
  const first = useRef<HTMLInputElement>(null)
  useEffect(() => first.current?.focus(), [i.id])
  const send = (ok: boolean) => {
    // Nach dem Absenden sofort leeren: das Passwort bleibt nicht im Speicher der Oberfläche liegen
    const a: InteractionAnswer = ok ? { kind: 'rot', ok, ...(pw ? { password: pw } : {}), ...(code ? { code } : {}), ...(i.fields ? { values } : {}) } : { kind: 'rot', ok: false }
    setPw('')
    setCode('')
    onAnswer(i.id, a)
  }
  const ready = (!i.password || pw.length > 0) && (!i.emailTo || code.replace(/\D/g, '').length === 6)
  let firstInput = true
  const ref = () => {
    if (!firstInput) return undefined
    firstInput = false
    return first
  }
  return (
    <form
      className="confirm-box red rot-box"
      role="alertdialog"
      aria-label="Stufe Rot"
      onSubmit={(e) => { e.preventDefault(); if (ready) send(true) }}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); send(false) } }}
    >
      <span className="cb-title">■ stufe rot · {i.title}{i.password ? ' · Masterpasswort nötig' : ''}</span>
      <pre className="cb-detail">{i.detail}</pre>
      {i.note && <span className={`rot-note${i.note === 'ECHTES GELD' ? ' echt' : ''}`}>{i.note}</span>}
      {i.fields?.map((f) => (
        <label key={f.key} className="rot-field">
          <span>{f.label}</span>
          <input
            ref={ref()}
            type={f.secret ? 'password' : 'text'}
            autoComplete="off"
            spellCheck={false}
            value={values[f.key] ?? ''}
            onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
          />
        </label>
      ))}
      {i.password && (
        <label className="rot-field">
          <span>Masterpasswort</span>
          <input ref={ref()} type="password" autoComplete="off" value={pw} onChange={(e) => setPw(e.target.value)} />
          {i.tool === 'echte_order' && <em>gilt danach 5 Min.</em>}
        </label>
      )}
      {!i.password && i.tool === 'echte_order' && <span className="rot-ok">✓ Masterpasswort gilt noch</span>}
      {i.emailTo && (
        <label className="rot-field">
          <span>Code aus E-Mail</span>
          <input ref={ref()} inputMode="numeric" autoComplete="one-time-code" maxLength={7} value={code} onChange={(e) => setCode(e.target.value)} placeholder="6 Ziffern" />
          <em>an {i.emailTo} · 10 Min. gültig</em>
        </label>
      )}
      {i.error && <span className="rot-error">{i.error}</span>}
      <div className="cb-actions">
        <button type="submit" className="btn-red" disabled={!ready}>[enter] {i.confirmLabel}</button>
        <button type="button" className="btn-no" onClick={() => send(false)}>[esc] abbrechen</button>
        {i.emailTo && <span className="muted small">ab 500 € zusätzlich E-Mail-Code</span>}
      </div>
    </form>
  )
}

/** Tresor-Eintrag anzeigen. Geheimes nur auf [z] zeigen oder [k] kopieren (Zwischenablage wird nach 30 s geleert). */
export function TresorBox({ id, name, fields, onClose }: { id: string; name: string; fields: TresorShownField[]; onClose: (id: string) => void }) {
  const [shown, setShown] = useState<Record<string, string>>({})
  const [copied, setCopied] = useState<string | null>(null)
  const secret = fields.find((f) => f.secret && f.token)
  const copy = async (f: TresorShownField) => {
    if (await helios().tresor.copy(f.secret ? null : f.value ?? '', f.token)) setCopied(f.key)
  }
  const toggle = async (f: TresorShownField) => {
    if (shown[f.key] !== undefined) return setShown(({ [f.key]: _, ...rest }) => rest)
    const v = f.token ? await helios().tresor.reveal(f.token) : null
    if (v !== null) setShown((s) => ({ ...s, [f.key]: v }))
  }
  useKeys((k) => {
    if (k === 'k' && secret) return void copy(secret), true
    if (k === 'z' && secret) return void toggle(secret), true
    if (k === 'escape' || k === 'enter') return onClose(id), true
  })
  return (
    <div className="confirm-box red rot-box" role="dialog" aria-label={`Tresor: ${name}`}>
      <span className="cb-title">■ stufe rot · Tresor: {name}</span>
      <span className="rot-ok">✓ entsperrt</span>
      <div className="tresor-fields">
        {fields.map((f) => (
          <div key={f.key} className="tresor-row">
            <span className="tr-label">{f.label}:</span>
            <span className="tr-value">{f.secret ? shown[f.key] ?? '•'.repeat(14) : f.value}</span>
            <button type="button" className="mini" onClick={() => void copy(f)}>{copied === f.key ? 'kopiert' : 'kopieren'}</button>
            {f.secret && <button type="button" className="mini" onClick={() => void toggle(f)}>{shown[f.key] !== undefined ? 'verbergen' : 'zeigen'}</button>}
          </div>
        ))}
      </div>
      <div className="cb-actions">
        {secret && <button className="btn-yes" onClick={() => void copy(secret)}>[k] kopieren</button>}
        {secret && <button className="btn-no" onClick={() => void toggle(secret)}>[z] zeigen</button>}
        <button className="btn-no" onClick={() => onClose(id)}>[esc] schließen</button>
        <span className="muted small">Zwischenablage wird nach 30 s geleert</span>
      </div>
    </div>
  )
}

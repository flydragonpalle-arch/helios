// Einstellungen › Stufe Rot: Masterpasswort festlegen, ändern, vergessen (E-Mail-Code oder Notfallschlüssel).

import { useEffect, useState } from 'react'
import type { RotStatus } from '../../../shared/types'
import { helios } from '../api'
import { cleanError } from '../hilfen/errors'

type Step = 'none' | 'change' | 'forgot-mail' | 'forgot-key'

export function RotSection() {
  const [st, setSt] = useState<RotStatus | null>(null)
  const [step, setStep] = useState<Step>('none')
  const [a, setA] = useState('')
  const [b, setB] = useState('')
  const [c, setC] = useState('')
  const [mailTo, setMailTo] = useState('')
  const [recovery, setRecovery] = useState<string | null>(null)
  const [kept, setKept] = useState(false)
  const [err, setErr] = useState('')
  const [ok, setOk] = useState('')

  useEffect(() => {
    void helios().rot.status().then(setSt)
    return helios().on('rot:changed', setSt)
  }, [])

  const reset = (s: Step = 'none') => {
    setStep(s)
    setA('')
    setB('')
    setC('')
    setErr('')
    setMailTo('')
  }
  const run = async (fn: () => Promise<unknown>, msg: string) => {
    try {
      await fn()
      reset()
      setOk(msg)
    } catch (e) {
      setErr(cleanError(e))
    }
  }

  if (!st) return null
  const mismatch = b !== '' && c !== '' && b !== c

  return (
    <div className="set-block rot-block">
      <h3>Stufe Rot</h3>
      <p className="muted small">
        Tresor (Passwörter, Bankdaten) und echtes Geld brauchen dein Masterpasswort. Es wird nie gespeichert, nur ein sicherer Prüfwert. Musterdepot (Spielgeld): nur [j]. Echte Orders:
        Passwort gilt danach 5 Minuten, ab 500 € zusätzlich ein Code per E-Mail.
      </p>

      {recovery && (
        <div className="recovery">
          <b>Dein Notfallschlüssel</b>
          <code className="recovery-key">{recovery}</code>
          <p className="small">
            Damit setzt du ein neues Masterpasswort, wenn du es vergisst und Google gerade nicht geht. Schreib ihn auf oder druck ihn aus und bewahre ihn sicher auf, nicht auf diesem Mac.
            Helios zeigt ihn nur dieses eine Mal.
          </p>
          <div className="row">
            <button className="ghost" onClick={() => void helios().tresor.copy(recovery)}>kopieren (30 s)</button>
            <button className="ghost" onClick={() => window.print()}>drucken</button>
          </div>
          <label className="small"><input type="checkbox" checked={kept} onChange={(e) => setKept(e.target.checked)} /> Ich habe den Notfallschlüssel sicher aufbewahrt.</label>
          <button className="btn-primary" disabled={!kept} onClick={() => { setRecovery(null); setKept(false) }}>Fertig</button>
        </div>
      )}

      {!st.setUp && !recovery && (
        <form className="google-form" onSubmit={(e) => {
          e.preventDefault()
          void (async () => {
            try {
              const r = await helios().rot.setup(b)
              setSt(r.status)
              setRecovery(r.recoveryKey)
              reset()
            } catch (x) {
              setErr(cleanError(x))
            }
          })()
        }}>
          <label>Masterpasswort (mindestens 8 Zeichen)<input type="password" autoComplete="new-password" value={b} onChange={(e) => setB(e.target.value)} /></label>
          <label>Noch einmal<input type="password" autoComplete="new-password" value={c} onChange={(e) => setC(e.target.value)} /></label>
          {mismatch && <div className="err-line">Die beiden Eingaben sind verschieden.</div>}
          <div className="row"><button type="submit" className="btn-primary" disabled={b.length < 8 || b !== c}>Masterpasswort festlegen</button></div>
          <p className="muted small">Tipp: ein Satz aus vier Wörtern ist sicher und gut zu merken. Nimm keines, das du woanders benutzt.</p>
        </form>
      )}

      {st.setUp && !recovery && (
        <>
          <div className="ok-line">✓ Masterpasswort eingerichtet · Tresor: {st.entries.length} {st.entries.length === 1 ? 'Eintrag' : 'Einträge'}</div>
          {ok && <div className="ok-line">{ok}</div>}
          {step === 'none' && (
            <div className="row">
              <button className="ghost" onClick={() => reset('change')}>Masterpasswort ändern</button>
              <button className="ghost" onClick={() => reset(st.emailReady ? 'forgot-mail' : 'forgot-key')}>Passwort vergessen?</button>
            </div>
          )}
          {step === 'change' && (
            <form className="google-form" onSubmit={(e) => { e.preventDefault(); void run(() => helios().rot.change(a, b), '✓ Masterpasswort geändert') }}>
              <label>Bisheriges Masterpasswort<input type="password" autoComplete="current-password" value={a} onChange={(e) => setA(e.target.value)} /></label>
              <label>Neues Masterpasswort<input type="password" autoComplete="new-password" value={b} onChange={(e) => setB(e.target.value)} /></label>
              <label>Neues noch einmal<input type="password" autoComplete="new-password" value={c} onChange={(e) => setC(e.target.value)} /></label>
              {mismatch && <div className="err-line">Die beiden neuen Eingaben sind verschieden.</div>}
              <div className="row">
                <button type="submit" className="btn-primary" disabled={!a || b.length < 8 || b !== c}>Ändern</button>
                <button type="button" className="ghost" onClick={() => reset()}>zurück</button>
              </div>
            </form>
          )}
          {(step === 'forgot-mail' || step === 'forgot-key') && (
            <div className="row">
              <b className="small">Passwort vergessen – neu setzen:</b>
              <button className={step === 'forgot-mail' ? 'toggle-pill on' : 'toggle-pill'} disabled={!st.emailReady} title={st.emailReady ? '' : 'Dafür muss Google verbunden sein'} onClick={() => reset('forgot-mail')}>per Code aus E-Mail</button>
              <button className={step === 'forgot-key' ? 'toggle-pill on' : 'toggle-pill'} onClick={() => reset('forgot-key')}>per Notfallschlüssel</button>
            </div>
          )}
          {step === 'forgot-mail' && (
            mailTo ? (
              <form className="google-form" onSubmit={(e) => { e.preventDefault(); void run(() => helios().rot.resetEmail(a, b), '✓ Neues Masterpasswort gesetzt, der Tresor ist erhalten') }}>
                <label>Code aus der E-Mail an {mailTo}<input inputMode="numeric" autoComplete="one-time-code" value={a} onChange={(e) => setA(e.target.value)} placeholder="6 Ziffern" /></label>
                <label>Neues Masterpasswort<input type="password" autoComplete="new-password" value={b} onChange={(e) => setB(e.target.value)} /></label>
                <label>Neues noch einmal<input type="password" autoComplete="new-password" value={c} onChange={(e) => setC(e.target.value)} /></label>
                <div className="row">
                  <button type="submit" className="btn-primary" disabled={a.replace(/\D/g, '').length !== 6 || b.length < 8 || b !== c}>Neues Masterpasswort setzen</button>
                  <button type="button" className="ghost" onClick={() => reset()}>zurück</button>
                </div>
              </form>
            ) : (
              <div className="row">
                <button className="btn-primary" onClick={() => void helios().rot.resetEmailStart().then(setMailTo).catch((e) => setErr(cleanError(e)))}>Code an mein Gmail schicken</button>
                <button className="ghost" onClick={() => reset()}>zurück</button>
              </div>
            )
          )}
          {step === 'forgot-key' && (
            <form className="google-form" onSubmit={(e) => { e.preventDefault(); void run(() => helios().rot.resetRecovery(a, b), '✓ Neues Masterpasswort gesetzt, der Tresor ist erhalten') }}>
              <label>Notfallschlüssel<input spellCheck={false} autoComplete="off" value={a} onChange={(e) => setA(e.target.value)} placeholder="XXXXXX-XXXXXX-XXXXXX-XXXXXX" /></label>
              <label>Neues Masterpasswort<input type="password" autoComplete="new-password" value={b} onChange={(e) => setB(e.target.value)} /></label>
              <label>Neues noch einmal<input type="password" autoComplete="new-password" value={c} onChange={(e) => setC(e.target.value)} /></label>
              <div className="row">
                <button type="submit" className="btn-primary" disabled={!a || b.length < 8 || b !== c}>Neues Masterpasswort setzen</button>
                <button type="button" className="ghost" onClick={() => reset()}>zurück</button>
              </div>
            </form>
          )}
        </>
      )}
      {err && <div className="err-line">{err}</div>}
    </div>
  )
}

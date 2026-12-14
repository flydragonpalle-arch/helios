import { useEffect, useState } from 'react'
import type { RotStatus, TresorEntry, TresorField } from '../../../shared/types'
import { helios } from '../api'
import { cleanError } from '../hilfen/errors'
import { Seite } from './Seite'

type EditField = TresorField & { value: string }
type Mode = { kind: 'open'; id: string } | { kind: 'edit'; id?: string } | { kind: 'delete'; id: string } | null

const GEHEIM = /pass|kennw|pin|tan|code|geheim|schlüssel|iban|karte|cvc|cvv|puk|token|key/i
const blank = (): EditField[] => [{ key: 'f0', label: 'Benutzer', secret: false, value: '' }, { key: 'f1', label: 'Passwort', secret: true, value: '' }]

/** Tresor: Passwörter und Bankdaten, verschlüsselt mit dem Masterpasswort. Die KI sieht nur die Namen. */
export function TresorPage({ onOpenSettings }: { onOpenSettings: () => void }) {
  const [st, setSt] = useState<RotStatus | null>(null)
  const [mode, setMode] = useState<Mode>(null)
  const [pw, setPw] = useState('')
  const [entry, setEntry] = useState<TresorEntry | null>(null)
  const [shown, setShown] = useState<Record<string, boolean>>({})
  const [name, setName] = useState('')
  const [fields, setFields] = useState<EditField[]>(blank())
  const [err, setErr] = useState('')
  const [info, setInfo] = useState('')

  useEffect(() => {
    void helios().rot.status().then(setSt)
    return helios().on('rot:changed', setSt)
  }, [])

  const close = () => {
    setMode(null)
    setPw('')
    setEntry(null)
    setShown({})
    setErr('')
  }

  const start = (m: Mode) => {
    close()
    setInfo('')
    setMode(m)
    if (m?.kind === 'edit' && !m.id) {
      setName('')
      setFields(blank())
    }
  }

  /** Schritt mit Masterpasswort: öffnen, bearbeiten (erst laden), löschen, speichern */
  const submit = async () => {
    if (!mode) return
    try {
      if (mode.kind === 'open') {
        setEntry(await helios().tresor.get(mode.id, pw))
      } else if (mode.kind === 'delete') {
        await helios().tresor.remove(mode.id, pw)
        setInfo('Gelöscht.')
        close()
      } else if (mode.kind === 'edit' && mode.id && !entry) {
        const e = await helios().tresor.get(mode.id, pw)
        setEntry(e)
        setName(e.name)
        setFields(e.fields.map((f) => ({ ...f })))
        return
      } else if (mode.kind === 'edit') {
        await helios().tresor.save({ id: mode.id, name, fields }, pw)
        setInfo(`„${name}“ gespeichert.`)
        close()
      }
      setErr('')
    } catch (e) {
      setErr(cleanError(e))
    }
  }

  if (!st) return <Seite title="Tresor" sub="lädt …"><span className="muted">…</span></Seite>

  if (!st.setUp) {
    return (
      <Seite title="Tresor" sub="Stufe Rot · Passwörter und Bankdaten">
        <section className="pbox">
          <h3>Zuerst ein Masterpasswort</h3>
          <p className="muted">Der Tresor ist mit deinem Masterpasswort verschlüsselt. Richte es in den Einstellungen unter „Stufe Rot“ ein. Dort bekommst du auch deinen Notfallschlüssel.</p>
          <button className="btn-yes" onClick={onOpenSettings}>Einstellungen › Stufe Rot</button>
        </section>
      </Seite>
    )
  }

  const current = mode && 'id' in mode && mode.id ? st.entries.find((e) => e.id === mode.id) : null
  const needPw = mode !== null && !(mode.kind === 'open' && entry)
  const editing = mode?.kind === 'edit' && (!mode.id || entry)

  return (
    <Seite
      title="Tresor"
      sub="Stufe Rot · verschlüsselt mit deinem Masterpasswort · die KI sieht nur die Namen"
      actions={<button className="btn-yes" onClick={() => start({ kind: 'edit' })}>+ Neuer Eintrag</button>}
    >
      {info && <div className="msg">[ok] {info}</div>}
      <div className="zt-grid tresor-grid">
        <section className="pbox">
          <h3>Einträge <span className="badge">🔒 {st.entries.length}</span></h3>
          {st.entries.length === 0 && <p className="muted">Noch leer. Leg hier einen Eintrag an oder sag Helios z. B. „Speicher mein WLAN-Passwort im Tresor“.</p>}
          {st.entries.map((e) => (
            <div key={e.id} className={`tresor-item${current?.id === e.id ? ' on' : ''}`}>
              <div className="tresor-name">
                <b>{e.name}</b>
                <span className="muted small">{e.fields.map((f) => f.label).join(', ')}</span>
              </div>
              <div className="auto-actions">
                <button className="mini" onClick={() => start({ kind: 'open', id: e.id })}>öffnen</button>
                <button className="mini" onClick={() => start({ kind: 'edit', id: e.id })}>bearbeiten</button>
                <button className="mini danger" onClick={() => start({ kind: 'delete', id: e.id })}>löschen</button>
              </div>
            </div>
          ))}
        </section>

        {mode && (
          <section className="pbox rot-panel">
            <h3>
              {mode.kind === 'open' ? `Tresor: ${current?.name}` : mode.kind === 'delete' ? `„${current?.name}“ löschen` : mode.id ? `„${current?.name}“ bearbeiten` : 'Neuer Eintrag'}
            </h3>
            {mode.kind === 'open' && entry && (
              <div className="tresor-fields">
                {entry.fields.map((f) => (
                  <div key={f.key} className="tresor-row">
                    <span className="tr-label">{f.label}:</span>
                    <span className="tr-value">{f.secret && !shown[f.key] ? '•'.repeat(14) : f.value}</span>
                    <button className="mini" onClick={() => void helios().tresor.copy(f.value).then(() => setInfo(`${f.label} kopiert · wird nach 30 s geleert`))}>kopieren</button>
                    {f.secret && <button className="mini" onClick={() => setShown((s) => ({ ...s, [f.key]: !s[f.key] }))}>{shown[f.key] ? 'verbergen' : 'zeigen'}</button>}
                  </div>
                ))}
              </div>
            )}
            {editing && (
              <div className="tresor-edit">
                <label className="rot-field"><span>Name</span><input value={name} onChange={(e) => setName(e.target.value)} placeholder="z. B. WLAN Zuhause" /></label>
                {fields.map((f, i) => (
                  <div key={i} className="tresor-edit-row">
                    <input className="lbl" value={f.label} onChange={(e) => setFields((l) => l.map((x, j) => (j === i ? { ...x, label: e.target.value, secret: x.secret || GEHEIM.test(e.target.value) } : x)))} />
                    <input type={f.secret ? 'password' : 'text'} autoComplete="off" value={f.value} onChange={(e) => setFields((l) => l.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} placeholder="Wert" />
                    <label className="small muted"><input type="checkbox" checked={f.secret} onChange={(e) => setFields((l) => l.map((x, j) => (j === i ? { ...x, secret: e.target.checked } : x)))} /> geheim</label>
                    <button className="mini" onClick={() => setFields((l) => l.filter((_, j) => j !== i))} disabled={fields.length < 2}>×</button>
                  </div>
                ))}
                <button className="link-btn small" onClick={() => setFields((l) => [...l, { key: `f${Date.now()}`, label: 'Feld', secret: false, value: '' }])}>+ Feld</button>
              </div>
            )}
            {mode.kind === 'delete' && <p>„{current?.name}“ wird endgültig aus dem Tresor gelöscht.</p>}
            {needPw && (
              <form className="rot-field" onSubmit={(e) => { e.preventDefault(); void submit() }}>
                <span>Masterpasswort</span>
                <input type="password" autoFocus autoComplete="off" value={pw} onChange={(e) => setPw(e.target.value)} />
                <button className={mode.kind === 'delete' ? 'btn-red' : 'btn-yes'} type="submit" disabled={!pw}>
                  {mode.kind === 'open' ? 'öffnen' : mode.kind === 'delete' ? 'endgültig löschen' : editing ? 'speichern' : 'laden'}
                </button>
              </form>
            )}
            {err && <span className="rot-error">{err}</span>}
            <button className="btn-no" onClick={close}>schließen</button>
          </section>
        )}
      </div>
    </Seite>
  )
}

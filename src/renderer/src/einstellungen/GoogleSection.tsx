// Einstellungen › Google: Anleitung, Zugangsdaten und die Liste der Konten (Stufe 4a, mehrere Konten ab 5a).

import { useEffect, useState } from 'react'
import type { GoogleAccountStatus, GoogleStatus, Settings } from '../../../shared/types'
import { helios } from '../api'
import { cleanError } from '../hilfen/errors'

const LINKS = {
  projekt: 'https://console.cloud.google.com/projectcreate',
  gmail: 'https://console.cloud.google.com/apis/library/gmail.googleapis.com',
  kalender: 'https://console.cloud.google.com/apis/library/calendar-json.googleapis.com',
  drive: 'https://console.cloud.google.com/apis/library/drive.googleapis.com',
  youtube: 'https://console.cloud.google.com/apis/library/youtube.googleapis.com',
  auth: 'https://console.cloud.google.com/auth/overview',
  zielgruppe: 'https://console.cloud.google.com/auth/audience',
  clients: 'https://console.cloud.google.com/auth/clients'
}

const open = (url: string) => void helios().openExternal(url)

function Link({ to, children }: { to: keyof typeof LINKS; children: string }) {
  return <button type="button" className="link-btn" onClick={() => open(LINKS[to])}>{children} ↗</button>
}

export function GoogleSection({ onSettings, onChange }: { onSettings: (s: Settings) => void; onChange?: (s: GoogleStatus) => void }) {
  const [st, setSt] = useState<GoogleStatus | null>(null)
  const [id, setId] = useState('')
  const [secret, setSecret] = useState('')
  const [editing, setEditing] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const [guide, setGuide] = useState(false)
  const [manual, setManual] = useState(false)
  const [err, setErr] = useState('')

  const apply = async (s: GoogleStatus) => {
    setSt(s)
    onChange?.(s)
    onSettings(await helios().settings.get())
  }
  useEffect(() => {
    void helios().google.status().then((s) => {
      setSt(s)
      setGuide(!s.configured)
    })
  }, [])

  const run = async (fn: () => Promise<GoogleStatus>) => {
    setErr('')
    try {
      await apply(await fn())
      return true
    } catch (e) {
      setErr(cleanError(e))
      return false
    }
  }

  const saveClient = async () => {
    if (await run(() => helios().google.setClient(id, secret))) {
      setId('')
      setSecret('')
      setEditing(false)
    }
  }

  const connect = async () => {
    setWaiting(true)
    await run(() => helios().google.connect())
    setWaiting(false)
  }

  if (!st) return null
  return (
    <div className="set-block google-block">
      <h3>Google</h3>
      <p className="muted small">Gmail, Kalender, Drive und YouTube. Helios spricht direkt mit Google über dein eigenes Google-Projekt. Der Zugang liegt verschlüsselt im Schlüsselbund. Lesen ist Grün, Senden und Ändern fragt jedes Mal mit [j].</p>

      {st.configured && !editing && (
        <>
          {st.accounts.length > 0 && (
            <div className="konten">
              {st.accounts.map((a) => (
                <KontoZeile key={a.id} a={a} single={st.accounts.length === 1} run={run} />
              ))}
            </div>
          )}
          {st.missing.length > 0 && (
            <div className="err-line">Bei der letzten Anmeldung wurden {st.missing.length} Berechtigungen nicht angehakt. Verbinde das Konto noch einmal und setze alle Haken.</div>
          )}
          <div className="row">
            {waiting ? (
              <>
                <span className="thinking">Warte auf die Anmeldung im Browser …</span>
                <button className="ghost" onClick={() => void helios().google.cancel()}>Abbrechen</button>
              </>
            ) : (
              <button className={st.accounts.length ? 'ghost' : 'btn-primary'} onClick={() => void connect()}>
                {st.accounts.length ? '+ Weiteres Konto verbinden' : 'Mit Google verbinden'}
              </button>
            )}
            <button className="ghost" onClick={() => setEditing(true)}>Zugangsdaten ändern</button>
          </div>
          <p className="muted small">
            {st.accounts.length > 1
              ? 'Helios liest in allen Konten. Sag im Chat, welches gemeint ist („im Schul-Postfach“). Antworten gehen vom Konto, bei dem die Mail ankam; Neues vom Standardkonto. '
              : st.accounts.length === 1
                ? 'Weitere Konten (z. B. Schule, Arbeit) kannst du jederzeit dazunehmen. '
                : ''}
            Im Browser: Konto wählen. Google warnt „Diese App wurde nicht überprüft“: Das ist deine eigene App. Klick auf <b>Erweitert</b> › <b>Weiter zu Helios</b> und setze <b>alle Haken</b>.
          </p>
        </>
      )}

      {(!st.configured || editing) && (
        <>
          <button type="button" className="link-btn" onClick={() => setGuide((g) => !g)}>{guide ? '▾' : '▸'} Anleitung: Google-Projekt einrichten (einmalig, ca. 10 Minuten)</button>
          {guide && (
            <ol className="guide">
              <li><Link to="projekt">Neues Projekt anlegen</Link> Name: Helios, dann „Erstellen“. Oben muss danach „Helios“ als Projekt ausgewählt sein.</li>
              <li>Vier Schnittstellen aktivieren, jeweils „Aktivieren“ klicken: <Link to="gmail">Gmail API</Link> <Link to="kalender">Google Calendar API</Link> <Link to="drive">Google Drive API</Link> <Link to="youtube">YouTube Data API v3</Link></li>
              <li><Link to="auth">Google Auth Platform</Link> „Jetzt starten“: App-Name <b>Helios</b>, deine Gmail-Adresse als Support- und Kontaktadresse, Zielgruppe <b>Extern</b>, zustimmen, „Erstellen“.</li>
              <li><Link to="zielgruppe">Zielgruppe</Link> Empfohlen: „App veröffentlichen“ (Status <b>In Produktion</b>). Dann brauchst du keine Testnutzer und die Verbindung läuft nicht ab. Bleibt es bei „Testen“: jede Adresse, die du verbinden willst, unter „Testnutzer“ eintragen; die Verbindung läuft dann alle 7 Tage ab.</li>
              <li><Link to="clients">Clients</Link> „Client erstellen“, Anwendungstyp <b>Desktop-App</b>, Name Helios, „Erstellen“. Im Fenster danach <b>„JSON herunterladen“</b>: Helios findet die Datei im Download-Ordner. Oder Client-ID und Clientschlüssel unten von Hand einfügen.</li>
            </ol>
          )}
          <ClientDatei run={run} onDone={() => setEditing(false)} />
          <button type="button" className="link-btn" onClick={() => setManual((m) => !m)}>{manual ? '▾' : '▸'} oder von Hand eintragen</button>
          {manual && (
          <form className="google-form" onSubmit={(e) => { e.preventDefault(); void saveClient() }}>
            <label>
              Client-ID
              <input value={id} onChange={(e) => setId(e.target.value)} placeholder="…apps.googleusercontent.com" spellCheck={false} autoComplete="off" />
            </label>
            <label>
              Clientschlüssel
              <input type="password" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder="GOCSPX-…" spellCheck={false} autoComplete="off" />
            </label>
            {editing && st.accounts.length > 0 && <div className="muted small">Ein anderer Client trennt alle verbundenen Konten. Danach verbindest du sie neu.</div>}
            <div className="row">
              <button type="submit" className="btn-primary" disabled={!id.trim() || !secret.trim()}>Sicher speichern</button>
            </div>
          </form>
          )}
          {editing && <button type="button" className="ghost" onClick={() => setEditing(false)}>zurück</button>}
        </>
      )}
      {err && <div className="err-line">{err}</div>}
    </div>
  )
}

/** Eine Zeile der Kontenliste: Name (umbenennbar), Adresse, Standard, Trennen. */
function KontoZeile({ a, single, run }: { a: GoogleAccountStatus; single: boolean; run: (fn: () => Promise<GoogleStatus>) => Promise<boolean> }) {
  const [name, setName] = useState<string | null>(null)
  const [ask, setAsk] = useState(false)
  const save = async () => {
    if (name !== null && name.trim() && name.trim() !== a.name) await run(() => helios().google.rename(a.id, name))
    setName(null)
  }
  return (
    <div className={`konto${a.ok ? '' : ' aus'}`}>
      <span className="konto-dot">{a.ok ? '●' : '○'}</span>
      {name === null ? (
        <button type="button" className="konto-name" title="Umbenennen" onClick={() => setName(a.name)}>{a.name}</button>
      ) : (
        <input
          className="konto-input"
          autoFocus
          value={name}
          maxLength={30}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => void save()}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void save()
            if (e.key === 'Escape') setName(null)
          }}
        />
      )}
      <span className="konto-mail">{a.email}</span>
      <span className="konto-rechts">
        {!a.ok ? (
          <span className="err-line">abgelaufen, neu verbinden</span>
        ) : a.isDefault ? (
          !single && <span className="konto-std">Standard</span>
        ) : (
          <button type="button" className="link-btn" onClick={() => void run(() => helios().google.setDefault(a.id))}>als Standard</button>
        )}
        {ask ? (
          <>
            <button type="button" className="ghost danger" onClick={() => void run(() => helios().google.disconnect(a.id))}>wirklich trennen</button>
            <button type="button" className="ghost" onClick={() => setAsk(false)}>nein</button>
          </>
        ) : (
          <button type="button" className="ghost" onClick={() => setAsk(true)}>Trennen</button>
        )}
      </span>
    </div>
  )
}

/** Client-Datei aus dem Download-Ordner übernehmen. Sucht neu, sobald Helios wieder im Vordergrund ist. */
function ClientDatei({ run, onDone }: { run: (fn: () => Promise<GoogleStatus>) => Promise<boolean>; onDone: () => void }) {
  const [found, setFound] = useState<{ name: string; modified: string } | null | undefined>(undefined)
  const [trash, setTrash] = useState(true)
  const search = () => void helios().google.findClientFile().then(setFound, () => setFound(null))
  useEffect(() => {
    search()
    window.addEventListener('focus', search)
    return () => window.removeEventListener('focus', search)
  }, [])
  const take = async (source: 'gefunden' | 'waehlen') => {
    if (await run(() => helios().google.importClientFile(source, trash))) onDone()
    search()
  }
  if (found === undefined) return null
  const when = found ? new Date(found.modified).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : ''
  return (
    <div className="client-datei">
      {found ? (
        <>
          <div className="ok-line">✓ Client-Datei im Download-Ordner gefunden</div>
          <div className="client-datei-name mono" title={found.name}>{found.name} · {when}</div>
          <label className="check">
            <input type="checkbox" checked={trash} onChange={(e) => setTrash(e.target.checked)} />
            danach in den Papierkorb (empfohlen: der Schlüssel steht darin offen)
          </label>
          <div className="row">
            <button type="button" className="btn-primary" onClick={() => void take('gefunden')}>Datei übernehmen</button>
            <button type="button" className="ghost" onClick={() => void take('waehlen')}>andere Datei wählen …</button>
          </div>
        </>
      ) : (
        <div className="row">
          <span className="muted small">Noch keine Client-Datei im Download-Ordner. Nach „JSON herunterladen“ erscheint sie hier von selbst.</span>
          <button type="button" className="ghost" onClick={() => void take('waehlen')}>Datei wählen …</button>
        </div>
      )}
    </div>
  )
}

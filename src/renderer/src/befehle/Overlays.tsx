// Fenster, die die Befehle öffnen: /history, /panel, /ai, /animation, /usage, /help
// und der Rahmen für ganze Seiten (/stocks, /auto, /vault, /projects).

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { AnimationLevel, ChatSummary, FernInfo, LogEntry, MemoryEntry, MemoryKind, Project, ProviderId, RotStatus, RoutineInfo, Tempo, UsageInfo } from '../../../shared/types'
import { RightPanel } from '../leisten/RightPanel'
import { COMMANDS } from './befehle'
import { helios } from '../api'

/** Esc schließt (nur das oberste Fenster, weil jedes eigene Fenster sich selbst registriert) */
function useEsc(onClose: () => void) {
  const ref = useRef(onClose)
  ref.current = onClose
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        ref.current()
      }
    }
    window.addEventListener('keydown', k, true)
    return () => window.removeEventListener('keydown', k, true)
  }, [])
}

/** Ganze Seite über dem Chat (Börse, Automatisierung, Tresor, Projekt) */
export function FullSheet({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  useEsc(onClose)
  return (
    <div className="full-sheet" role="dialog">
      <button className="sheet-close mono" onClick={onClose} aria-label="Schließen">esc ✕</button>
      {children}
    </div>
  )
}

/** Kleines Fenster in der Mitte */
function Card({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEsc(onClose)
  return (
    <div className="card-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`cmd-card${wide ? ' wide' : ''}`} role="dialog" aria-label={title}>
        <div className="cmd-card-head">
          <span>{title}</span>
          <button className="sheet-close mono" onClick={onClose} aria-label="Schließen">esc ✕</button>
        </div>
        {children}
      </div>
    </div>
  )
}

/** Auswahl mit Pfeiltasten (für /ai und /animation) */
export function Picker<T extends string>({ title, options, value, onPick, onClose }: {
  title: string
  options: { id: T; label: string; sub?: string }[]
  value: T
  onPick: (id: T) => void
  onClose: () => void
}) {
  const [sel, setSel] = useState(Math.max(0, options.findIndex((o) => o.id === value)))
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown') setSel((s) => (s + 1) % options.length)
      else if (e.key === 'ArrowUp') setSel((s) => (s - 1 + options.length) % options.length)
      else if (e.key === 'Enter') onPick(options[sel].id)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [options, sel, onPick])
  return (
    <Card title={title} onClose={onClose}>
      <div className="pick-list" role="listbox">
        {options.map((o, i) => (
          <button key={o.id} role="option" aria-selected={i === sel} className={`pick${i === sel ? ' on' : ''}`} onMouseEnter={() => setSel(i)} onClick={() => onPick(o.id)}>
            <span className="pick-label">{o.label}{o.id === value && <em> · aktiv</em>}</span>
            {o.sub && <span className="pick-sub">{o.sub}</span>}
          </button>
        ))}
      </div>
      <div className="cmd-foot">↑↓ wählen · ↵ übernehmen · esc schließen</div>
    </Card>
  )
}

export const PROVIDERS: { id: ProviderId; label: string; sub: string }[] = [
  { id: 'claude-code', label: 'Claude Code', sub: 'dein Claude-Abo, alle Werkzeuge' },
  { id: 'gemini', label: 'Gemini', sub: 'kostenlos, mit Tageslimit' }
]
export const TEMPOS: { id: Tempo; label: string; sub: string }[] = [
  { id: 'schnell', label: 'Schnell', sub: 'eigene Schnellsuche, Sonnet, knapp · Recherche weniger gründlich' },
  { id: 'gruendlich', label: 'Gründlich', sub: 'volle Websuche, Abo-Standardmodell · dauert länger' }
]
export const ANIMATIONS: { id: AnimationLevel; label: string; sub: string }[] = [
  { id: 'calm', label: 'Ruhig', sub: 'Kugel steht still' },
  { id: 'live', label: 'Lebendig', sub: 'langsame Drehung' },
  { id: 'power', label: 'Kraftvoll', sub: 'normale Drehung' },
  { id: 'max', label: 'Maximal', sub: 'schnell' }
]

function untilText(ts?: number): string {
  if (!ts) return ''
  const min = Math.max(0, Math.round((ts - Date.now()) / 60000))
  return min >= 60 ? `in ${Math.floor(min / 60)} Std. ${min % 60} Min.` : `in ${min} Min.`
}

/** /usage: wie viel vom Abo noch übrig ist */
export function UsageCard({ usage, provider, onClose, autoSwitch, onAutoSwitch }: { usage: UsageInfo | null; provider: ProviderId; onClose: () => void; autoSwitch: boolean; onAutoSwitch: (on: boolean) => void }) {
  const u = usage?.utilization
  return (
    <Card title="Abo" onClose={onClose}>
      {provider !== 'claude-code' ? (
        <p className="muted">Gerade ist Gemini aktiv (kostenlos, mit Tageslimit). Die Abo-Anzeige gibt es für Claude Code; wechsle mit /ai.</p>
      ) : u === undefined ? (
        <p className="muted">Noch keine Angabe. Claude meldet die Auslastung nach der ersten Antwort in dieser Sitzung.</p>
      ) : (
        <div className="usage-big">
          <div className="ub-num">{Math.round((1 - u) * 100)} %<span> übrig</span></div>
          <div className="ub-bar"><span style={{ width: `${Math.round(u * 100)}%` }} /></div>
          <div className="muted small">{Math.round(u * 100)} % genutzt{usage?.window ? ` · Fenster ${usage.window}` : ''}{usage?.resetsAt ? ` · setzt sich ${untilText(usage.resetsAt)} zurück` : ''}</div>
        </div>
      )}
      <label className="auto-switch">
        <input type="checkbox" checked={autoSwitch} onChange={(e) => onAutoSwitch(e.target.checked)} />
        <span><b>Automatisch wechseln</b><br /><span className="muted small">Ab 92 % genutzt oder bei Limit antwortet Gemini (mit Schlüssel), danach wieder Claude.</span></span>
      </label>
    </Card>
  )
}

/** /help: kurze Erklärung und alle Befehle */
export function HelpCard({ onClose }: { onClose: () => void }) {
  return (
    <Card title="So funktioniert Helios" onClose={onClose} wide>
      <div className="help-intro">
        <p>Schreib einfach, was du brauchst. Helios sucht im Netz, liest und schreibt Dateien, plant, lernt mit dir, kümmert sich um Mails, Termine und die Börse. Was etwas verändert, zeigt Helios dir vorher und wartet auf dein [j].</p>
        <p className="muted">Die Kugel zeigt, was gerade passiert: <b style={{ color: '#fff' }}>weiß</b> bereit · <b style={{ color: '#6fb6ff' }}>blau</b> denkt · <b style={{ color: '#b48cff' }}>violett</b> arbeitet · <b style={{ color: '#ffc44d' }}>gelb</b> wartet auf dich · <b style={{ color: '#5dffa8' }}>grün</b> fertig · <b style={{ color: '#ff5a5a' }}>rot</b> Fehler</p>
      </div>
      <div className="help-cmds">
        {COMMANDS.map((c) => (
          <div key={c.id} className="help-row"><b className="mono">/{c.id}</b><span>{c.label}</span></div>
        ))}
      </div>
      <div className="cmd-foot">Enter sendet · Shift+Enter neue Zeile · Esc bricht ab · unter jeder Antwort [+] mehr Details</div>
    </Card>
  )
}

/** /history: Chats durchsuchen, Projekt wechseln */
export function HistoryCard({ chats, projects, activeProjectId, activeChatId, onOpen, onProject, onClose }: {
  chats: ChatSummary[]
  projects: Project[]
  activeProjectId: string
  activeChatId: string | null
  onOpen: (id: string) => void
  onProject: (id: string) => void
  onClose: () => void
}) {
  const [q, setQ] = useState('')
  const [all, setAll] = useState(false)
  const [sel, setSel] = useState(0)
  const list = useMemo(() => {
    const s = q.trim().toLowerCase()
    return chats
      .filter((c) => all || c.projectId === activeProjectId)
      .filter((c) => !s || c.title.toLowerCase().includes(s))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }, [chats, q, all, activeProjectId])
  const pname = (id: string) => projects.find((p) => p.id === id)?.name ?? 'Allgemein'
  return (
    <Card title="Verlauf" onClose={onClose} wide>
      <input
        autoFocus
        className="hist-search"
        placeholder="Chats durchsuchen …"
        value={q}
        onChange={(e) => { setQ(e.target.value); setSel(0) }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(list.length - 1, s + 1)) }
          if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)) }
          if (e.key === 'Enter' && list[sel]) onOpen(list[sel].id)
        }}
      />
      <div className="hist-projects">
        {projects.map((p) => (
          <button key={p.id} className={`hp${p.id === activeProjectId && !all ? ' on' : ''}`} onClick={() => { setAll(false); onProject(p.id) }}>{p.name}</button>
        ))}
        <button className={`hp${all ? ' on' : ''}`} onClick={() => setAll(!all)}>alle Projekte</button>
      </div>
      <div className="hist-list">
        {list.length === 0 && <p className="muted small">Keine Chats gefunden.</p>}
        {list.map((c, i) => (
          <button key={c.id} className={`hist-row${i === sel ? ' on' : ''}${c.id === activeChatId ? ' current' : ''}`} onMouseEnter={() => setSel(i)} onClick={() => onOpen(c.id)}>
            <span className="hr-title">{c.title}</span>
            <span className="hr-meta">{all ? `${pname(c.projectId)} · ` : ''}{new Date(c.updatedAt).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })}</span>
          </button>
        ))}
      </div>
      <div className="cmd-foot">↑↓ wählen · ↵ öffnen · esc schließen · neues Projekt in /projects</div>
    </Card>
  )
}

/** /panel: Seitenleiste mit Aktivität, Hintergrund-Aufgaben, Abo, Gedächtnis */
export function PanelDrawer(p: {
  logs: LogEntry[]
  memory: MemoryEntry[]
  vaultReady: boolean
  routines: RoutineInfo[]
  usage: UsageInfo | null
  provider: ProviderId
  rot: RotStatus | null
  dueCards: number
  onAddMemory: (kind: MemoryKind, text: string) => Promise<void>
  onEditMemory: (entry: MemoryEntry, text: string | null) => Promise<void>
  onOpenSettings: () => void
  onCommand: (c: 'auto' | 'learn' | 'lock') => void
  onClose: () => void
}) {
  useEsc(p.onClose)
  const active = p.routines.filter((r) => r.aktiv)
  const u = p.usage?.utilization
  return (
    <aside className="drawer" aria-label="Seitenleiste">
      <button className="sheet-close mono" onClick={p.onClose} aria-label="Schließen">esc ✕</button>
      <div className="drawer-top">
        <h4>Läuft im Hintergrund</h4>
        {active.length === 0 && <p className="muted small">Keine Automatisierung aktiv.</p>}
        {active.slice(0, 4).map((r) => (
          <button key={r.id} className="dcard" onClick={() => p.onCommand('auto')}>
            {r.name}
            <small>{r.uhrzeit} Uhr{r.next ? ` · nächster Lauf ${new Date(r.next).toLocaleString('de-DE', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}{r.lastStatus === 'fehler' ? ' · letzter Lauf mit Fehler' : ''}</small>
          </button>
        ))}
        <div className="drawer-row">
          {p.provider === 'claude-code' && u !== undefined && <span className="dchip">Abo {Math.round(u * 100)} % genutzt</span>}
          {p.dueCards > 0 && <button className="dchip" onClick={() => p.onCommand('learn')}>{p.dueCards} Karten fällig</button>}
          {p.rot?.setUp && p.rot.windowLeft > 0 && <button className="dchip red" onClick={() => p.onCommand('lock')}>Rot offen · sperren</button>}
        </div>
      </div>
      <RightPanel logs={p.logs} memory={p.memory} vaultReady={p.vaultReady} onAddMemory={p.onAddMemory} onEditMemory={p.onEditMemory} onOpenSettings={p.onOpenSettings} />
    </aside>
  )
}

/** Stufe 7: Handy-Zugang über Tailscale (/phone) */
export function PhoneCard({ onClose, web }: { onClose: () => void; web: boolean }) {
  const [info, setInfo] = useState<FernInfo | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const run = (p: Promise<FernInfo>) => { setBusy(true); setErr(''); p.then(setInfo).catch((e: Error) => setErr(e.message)).finally(() => setBusy(false)) }
  useEffect(() => { if (!web) run(helios().fern.info()) }, [web])
  // Solange Tailscale noch fehlt: alle 4 s nachsehen
  useEffect(() => {
    if (web || !info?.active || info.address) return
    const t = setInterval(() => void helios().fern.info().then(setInfo).catch(() => {}), 4000)
    return () => clearInterval(t)
  }, [web, info?.active, info?.address])
  return (
    <Card title="Handy" onClose={onClose}>
      {web ? (
        <p className="muted">Du bist schon am Handy. Geräte koppeln und den Zugang abschalten geht nur am Mac mit /phone.</p>
      ) : !info ? (
        <p className="muted">{err || 'Lädt …'}</p>
      ) : !info.active ? (
        <div className="phone-off">
          <p>Öffne Helios im Browser deines iPhones. Helios und deine Daten bleiben auf dem Mac; das Handy ist nur Fenster.</p>
          <p className="muted small">Verbindung nur über Tailscale (verschlüsselt, privat). Aus dem WLAN oder dem Internet ist Helios nicht erreichbar. Tresor, Masterpasswort und Google gehen nur am Mac.</p>
          <button className="btn-white" disabled={busy} onClick={() => run(helios().fern.setActive(true))}>Handy-Zugang einschalten</button>
        </div>
      ) : !info.address ? (
        <div className="phone-steps">
          <p>Handy-Zugang ist an. Es fehlt noch Tailscale:</p>
          <ol>
            <li>Mac: <b>Tailscale</b> aus dem App Store laden, öffnen, anmelden.</li>
            <li>iPhone: <b>Tailscale</b> aus dem App Store, mit demselben Konto anmelden.</li>
          </ol>
          <p className="muted small">Sobald Tailscale am Mac läuft, erscheint hier der QR-Code von selbst.</p>
          <button className="link" onClick={() => void helios().openExternal('https://apps.apple.com/app/tailscale/id1475387142')}>Tailscale im App Store</button>
        </div>
      ) : (
        <div className="phone-on">
          {info.qr && <img className="phone-qr" src={info.qr} alt="QR-Code zum Koppeln" />}
          <p>Mit der Kamera des iPhones scannen. Danach in Safari <b>Teilen › Zum Home-Bildschirm</b>, dann ist Helios eine App.</p>
          <p className="muted small mono">{info.address}:7777</p>
          {info.devices.length > 0 && (
            <div className="phone-devs">
              {info.devices.map((d) => (
                <div key={d.id} className="phone-dev">
                  <span>{d.name}</span>
                  <span className="muted small">zuletzt {new Date(d.seen).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}</span>
                  <button className="link" onClick={() => run(helios().fern.removeDevice(d.id))}>entfernen</button>
                </div>
              ))}
            </div>
          )}
          <div className="phone-actions">
            <button className="link" disabled={busy} onClick={() => run(helios().fern.newKey())}>Neuer Code (alle Geräte abmelden)</button>
            <button className="link" disabled={busy} onClick={() => run(helios().fern.setActive(false))}>Zugang ausschalten</button>
          </div>
        </div>
      )}
      {err && info && <p className="err-line">{err}</p>}
    </Card>
  )
}

/** Stufe 8: alte Chats aus dem Datenexport von Claude und ChatGPT nach Obsidian (/import) */
export function ImportCard({ onClose, web }: { onClose: () => void; web: boolean }) {
  const [files, setFiles] = useState<{ name: string; modified: string }[] | null>(null)
  const [busy, setBusy] = useState('')
  const [done, setDone] = useState<string[]>([])
  const [err, setErr] = useState('')
  useEffect(() => { if (!web) void helios().archiv.find().then(setFiles).catch(() => setFiles([])) }, [web])
  const go = (src: string) => {
    setBusy(src); setErr('')
    helios().archiv.import(src)
      .then((r) => r && setDone((d) => [...d, `${r.source}: ${r.total} Chats in ${r.folder} (${r.written} neu oder geändert)`]))
      .catch((e: Error) => setErr(e.message))
      .finally(() => setBusy(''))
  }
  return (
    <Card title="Alte Chats importieren" onClose={onClose}>
      {web ? <p className="muted">Den Import startest du am Mac mit /import.</p> : (
        <div className="phone-steps">
          <p>Jeder Chat wird eine eigene Notiz in Obsidian unter <b>Agent/Archiv/</b>. Danach findet Helios alles wieder.</p>
          <ol>
            <li><b>Claude:</b> claude.ai › Einstellungen › Datenschutz › <b>Daten exportieren</b>. Der Link kommt per Mail.</li>
            <li><b>ChatGPT:</b> chatgpt.com › Einstellungen › Datenkontrollen › <b>Daten exportieren</b>. Der Link kommt per Mail.</li>
            <li>Die ZIP-Dateien in den Download-Ordner laden. Sie erscheinen hier.</li>
          </ol>
          {files && files.length > 0 && (
            <div className="phone-devs">
              {files.map((f) => (
                <div key={f.name} className="phone-dev">
                  <span className="mono small">{f.name.length > 34 ? `${f.name.slice(0, 31)}…` : f.name}</span>
                  <span className="muted small">{new Date(f.modified).toLocaleDateString('de-DE')}</span>
                  <button className="link" disabled={!!busy} onClick={() => go(f.name)}>{busy === f.name ? 'läuft …' : 'importieren'}</button>
                </div>
              ))}
            </div>
          )}
          {files && !files.length && <p className="muted small">Noch kein Export im Download-Ordner.</p>}
          <button className="btn-white" disabled={!!busy} onClick={() => go('waehlen')}>{busy === 'waehlen' ? 'läuft …' : 'Datei wählen …'}</button>
          {done.map((d) => <p key={d} className="small">✓ {d}</p>)}
          {err && <p className="err-line">{err}</p>}
        </div>
      )}
    </Card>
  )
}

import { useEffect, useState } from 'react'
import type { AnimationLevel, ProviderId, Settings, UsageInfo , RotStatus } from '../../../shared/types'

interface Props {
  settings: Settings
  usage: UsageInfo | null
  busy: boolean
  onProvider: (p: ProviderId) => void
  onAnimation: (a: AnimationLevel) => void
  onToggleLeft: () => void
  onToggleRight: () => void
  /** Stufe Rot: Status für die Anzeige oben rechts */
  rot: RotStatus | null
  onLockRot: () => void
}

const ANIM: { id: AnimationLevel; label: string }[] = [
  { id: 'calm', label: 'Ruhig' },
  { id: 'live', label: 'Lebendig' },
  { id: 'power', label: 'Kraftvoll' },
  { id: 'max', label: 'Maximal' }
]

/** 🔒 Rot gesperrt / 🔓 Rot offen 4:12 (Masterpasswort für echtes Geld gilt noch) */
function RotPill({ rot, onLock }: { rot: RotStatus | null; onLock: () => void }) {
  const [left, setLeft] = useState(0)
  useEffect(() => {
    if (!rot) return
    const until = Date.now() + rot.windowLeft * 1000
    const tick = () => setLeft(Math.max(0, Math.ceil((until - Date.now()) / 1000)))
    tick()
    const t = setInterval(tick, 1000)
    return () => clearInterval(t)
  }, [rot])
  if (!rot?.setUp) return null
  if (left <= 0) return <span className="rot-pill" title="Stufe Rot: jede Aktion braucht das Masterpasswort">🔒 Rot gesperrt</span>
  return (
    <button className="rot-pill open" onClick={onLock} title="Masterpasswort gilt noch für echte Orders. Klick: sofort sperren">
      🔓 Rot offen {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')} · sperren
    </button>
  )
}

export function TopBar(p: Props) {
  return (
    <header className="topbar">
      <button className="icon-btn" onClick={p.onToggleLeft} aria-label="Linke Leiste ein- oder ausklappen" title="Linke Leiste">
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><rect x="2" y="3" width="14" height="12" rx="2" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M7 3v12" stroke="currentColor" strokeWidth="1.5" /></svg>
      </button>
      <span className="brand">HELIOS</span>

      <div className="seg" role="radiogroup" aria-label="Gehirn">
        {(['claude-code', 'gemini'] as const).map((id) => (
          <button
            key={id}
            role="radio"
            aria-checked={p.settings.provider === id}
            className={p.settings.provider === id ? 'on' : ''}
            disabled={p.busy}
            onClick={() => p.onProvider(id)}
          >
            {id === 'claude-code' ? 'Claude Code' : 'Gemini (kostenlos)'}
          </button>
        ))}
      </div>

      {p.usage && p.usage.utilization !== undefined && p.settings.provider === 'claude-code' && (
        <span className={`usage${p.usage.utilization > 0.8 ? ' high' : ''}`} title="Auslastung deines Claude-Abos im aktuellen Zeitfenster">
          Abo {Math.round(p.usage.utilization * 100)} % · {p.usage.window}
        </span>
      )}

      <span className="spacer" />

      <RotPill rot={p.rot} onLock={p.onLockRot} />

      <label className="anim-select">
        Animation
        <select value={p.settings.animation} onChange={(e) => p.onAnimation(e.target.value as AnimationLevel)}>
          {ANIM.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
        </select>
      </label>
      <button className="icon-btn" onClick={p.onToggleRight} aria-label="Rechte Leiste ein- oder ausklappen" title="Rechte Leiste">
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><rect x="2" y="3" width="14" height="12" rx="2" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M11 3v12" stroke="currentColor" strokeWidth="1.5" /></svg>
      </button>
    </header>
  )
}

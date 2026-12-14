import type { ReactNode } from 'react'
import './zentrale.css'

/** Rahmen für die Seiten der Zentrale (Börse, Automatisierung, Tresor). */
export function Seite({ title, sub, actions, children }: { title: string; sub: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <main className="center panel-glow">
      <header className="center-head">
        <div className="center-title">
          <span className="ct-name">{title}</span>
          <span className="ct-sub">{sub}</span>
        </div>
        <div className="head-actions">{actions}</div>
      </header>
      <div className="zt">{children}</div>
    </main>
  )
}

export function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return null
  const min = Math.min(...values)
  const max = Math.max(...values)
  const w = 90
  const h = 22
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * w).toFixed(1)},${(h - 2 - ((v - min) / (max - min || 1)) * (h - 4)).toFixed(1)}`).join(' ')
  const up = values[values.length - 1] >= values[0]
  return (
    <svg width={w} height={h} aria-hidden="true">
      <polyline fill="none" stroke={up ? 'var(--green)' : 'var(--red)'} strokeWidth="1.6" points={pts} />
    </svg>
  )
}

export const eur = (x: number) => {
  const digits = Math.abs(x) >= 1000 ? 0 : 2
  return `${x.toLocaleString('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits })} €`
}
export const pct = (x: number) => `${x > 0 ? '+' : x < 0 ? '−' : '±'}${Math.abs(x).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`
export const tone = (x: number) => (x > 0 ? 'up' : x < 0 ? 'dn' : '')

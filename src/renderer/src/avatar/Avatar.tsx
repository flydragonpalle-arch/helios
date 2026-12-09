// Doppel-Orbit-Avatar: leuchtender Kern, zwei gegenläufige Partikelringe.
// Farbe und Tempo kommen aus den CSS-Variablen des Zustands (st-idle, st-thinking …).

import type { AgentState } from '../../../shared/types'

function ring(n: number, r: number, size: number, box: number) {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2
    return {
      left: Math.round(box / 2 + Math.cos(a) * r - size / 2),
      top: Math.round(box / 2 + Math.sin(a) * r - size / 2),
      size,
      dim: i % 3 !== 0
    }
  })
}

export function Avatar({ state, size = 150 }: { state: AgentState; size?: number }) {
  const k = size / 150
  const outer = ring(18, 68 * k, Math.max(3, 5 * k), size)
  const inner = ring(12, 50 * k, Math.max(3, 6 * k), size)
  return (
    <div className={`avatar st-${state}`} style={{ width: size, height: size }} aria-hidden="true">
      <div className="orbit orbit-outer">
        {outer.map((d, i) => (
          <span key={i} className={d.dim ? 'p dim' : 'p'} style={{ left: d.left, top: d.top, width: d.size, height: d.size }} />
        ))}
      </div>
      <div className="orbit orbit-inner">
        {inner.map((d, i) => (
          <span key={i} className={d.dim ? 'p dim' : 'p'} style={{ left: d.left, top: d.top, width: d.size, height: d.size }} />
        ))}
      </div>
      <div className="core" style={{ width: 64 * k, height: 64 * k }} />
    </div>
  )
}

export const STATE_LABEL: Record<AgentState, string> = {
  idle: 'bereit',
  thinking: 'denkt nach',
  tool: 'nutzt ein Werkzeug',
  confirm: 'braucht deine Bestätigung'
}

import type { ToolStep } from '../../../shared/types'

const STEP_SUFFIX: Record<ToolStep['status'], string> = { running: ' …', ok: '', error: ' · fehler', denied: ' · abgelehnt' }

/** Türkise Werkzeugzeilen, z. B. [websuche] Wetter Berlin */
export function Steps({ steps }: { steps: ToolStep[] }) {
  if (!steps.length) return null
  return (
    <div className="steps" aria-label="Werkzeug-Schritte">
      {steps.map((s) => (
        <div key={s.id} className={`step step-${s.status}`} title={s.summary}>
          <span className="step-tag">[{s.tool}]</span> <span className="step-label">{s.label}</span>
          <span className="step-suffix">{s.status === 'denied' && s.summary === 'gesperrt' ? ' · gesperrt' : STEP_SUFFIX[s.status]}</span>
        </div>
      ))}
    </div>
  )
}

// Einrichtungsassistent beim ersten Start: Willkommen → Obsidian → Gehirn → Fertig.

import { useState } from 'react'
import type { Settings } from '../../../shared/types'
import { helios } from '../api'
import { Avatar } from '../avatar/Avatar'
import { BrainSection, VaultSection } from './SettingsParts'

const STEPS = ['Willkommen', 'Obsidian', 'Gehirn', 'Fertig']

export function SetupView({ settings, onSettings, onDone }: { settings: Settings; onSettings: (s: Settings) => void; onDone: () => void }) {
  const [step, setStep] = useState(0)
  const finish = async () => {
    onSettings(await helios().settings.update({ setupDone: true }))
    onDone()
  }
  return (
    <div className="overlay setup" role="dialog" aria-label="Einrichtung">
      <div className="sheet narrow">
        <div className="setup-steps">{STEPS.map((s, i) => <span key={s} className={i === step ? 'on' : i < step ? 'done' : ''}>{s}</span>)}</div>
        {step === 0 && (
          <div className="setup-hero">
            <Avatar state="idle" size={180} />
            <h2 className="cinzel">HELIOS</h2>
            <p className="serif-i">Omnia videt, nihil celat.</p>
            <p>Ich richte mich in drei kurzen Schritten ein: Gedächtnis in Obsidian, Gehirn prüfen, fertig.</p>
            <button className="btn-primary" onClick={() => setStep(1)}>Los geht’s</button>
          </div>
        )}
        {step === 1 && (
          <>
            <VaultSection settings={settings} onSettings={onSettings} />
            <div className="setup-nav">
              <button className="ghost" onClick={() => setStep(0)}>Zurück</button>
              <button className="btn-primary" onClick={() => setStep(2)}>Weiter</button>
            </div>
          </>
        )}
        {step === 2 && (
          <>
            <BrainSection settings={settings} onSettings={onSettings} />
            <div className="setup-nav">
              <button className="ghost" onClick={() => setStep(1)}>Zurück</button>
              <button className="btn-primary" onClick={() => setStep(3)}>Weiter</button>
            </div>
          </>
        )}
        {step === 3 && (
          <div className="setup-hero">
            <Avatar state="idle" size={140} />
            <h2>Bereit.</h2>
            <p>Alles lässt sich später unter Einstellungen ändern. Ein Klick auf meinen Avatar zeigt, woher mein Name kommt.</p>
            <button className="btn-primary" onClick={() => void finish()}>Helios starten</button>
          </div>
        )}
      </div>
    </div>
  )
}

import { useState } from 'react'
import type { AnimationLevel, Settings } from '../../../shared/types'
import { helios } from '../api'
import { Avatar } from './Avatar'
import { BrainSection, VaultSection } from './SettingsParts'

export function SettingsView({ settings, onSettings, onClose }: { settings: Settings; onSettings: (s: Settings) => void; onClose: () => void }) {
  return (
    <div className="overlay" role="dialog" aria-label="Einstellungen">
      <div className="sheet">
        <header className="sheet-head">
          <h2>Einstellungen</h2>
          <button className="ghost" onClick={onClose}>Schließen</button>
        </header>
        <div className="sheet-body">
          <BrainSection settings={settings} onSettings={onSettings} />
          <VaultSection settings={settings} onSettings={onSettings} />
          <div className="set-block">
            <h3>Darstellung</h3>
            <label>
              Animation
              <select value={settings.animation} onChange={async (e) => onSettings(await helios().settings.update({ animation: e.target.value as AnimationLevel }))}>
                <option value="calm">Ruhig: nur Leuchten</option>
                <option value="live">Lebendig: Avatar pulsiert und kreist</option>
                <option value="power">Kraftvoll: schnellere Orbits, Rand-Leuchten, Scanlines</option>
                <option value="max">Maximal: alles auf voller Stärke</option>
              </select>
            </label>
            <p className="muted small">Wenn in macOS „Bewegung reduzieren“ aktiv ist, bleibt Helios ruhig.</p>
          </div>
          <div className="set-block">
            <h3>Sicherheit</h3>
            <ul className="plain">
              <li><b>Grün</b> (selbstständig): antworten, zusammenfassen, in Agent/ speichern</li>
              <li><b>Gelb</b> (Bestätigung): Erinnerungen speichern, Chats an Gemini senden, Agent/ anlegen</li>
              <li><b>Rot</b> (Masterpasswort): Käufe, Überweisungen, Handel, Passwörter. Kommt in Stufe 4.</li>
            </ul>
            <p className="muted small">Schlüssel liegen verschlüsselt im macOS-Schlüsselbund. Jede Aktion steht im Protokoll.</p>
          </div>
        </div>
      </div>
    </div>
  )
}

export function SetupView({ settings, onSettings, onDone }: { settings: Settings; onSettings: (s: Settings) => void; onDone: () => void }) {
  const [step, setStep] = useState(0)
  const finish = async () => {
    onSettings(await helios().settings.update({ setupDone: true }))
    onDone()
  }
  return (
    <div className="overlay setup" role="dialog" aria-label="Einrichtung">
      <div className="sheet narrow">
        <div className="setup-steps">{['Willkommen', 'Obsidian', 'Gehirn', 'Fertig'].map((s, i) => <span key={s} className={i === step ? 'on' : i < step ? 'done' : ''}>{s}</span>)}</div>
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

export function AboutView({ onClose }: { onClose: () => void }) {
  return (
    <div className="overlay about" role="dialog" aria-label="Über Helios">
      <div className="about-page">
        <button className="ghost about-close" onClick={onClose}>Schließen</button>
        <div className="about-hero">
          <svg width="112" height="112" viewBox="0 0 128 128" aria-hidden="true" className="sun">
            <g stroke="#ffd166" strokeWidth="2.5" strokeLinecap="round">
              <path d="M64 6v18M64 104v18M6 64h18M104 64h18M23 23l13 13M92 92l13 13M105 23L92 36M36 92l-13 13" />
              <path d="M41 10l6 16M81 102l6 16M10 87l16-6M102 47l16-6M87 10l-6 16M47 102l-6 16M10 41l16 6M102 81l16 6" opacity=".55" />
            </g>
            <circle cx="64" cy="64" r="28" fill="none" stroke="#ffd166" strokeWidth="2.5" />
            <circle cx="64" cy="64" r="19" fill="#ff9f1c" />
          </svg>
          <span className="greek">Ἥλιος</span>
          <h1 className="cinzel big">HELIOS</h1>
          <p className="motto">Omnia videt, nihil celat.</p>
          <p className="motto-de">Er sieht alles und verbirgt nichts.</p>
        </div>
        <div className="meander" aria-hidden="true" />
        <div className="about-cols">
          <div>
            <h2 className="cinzel">Der Mythos</h2>
            {MYTH.map(([h, t]) => (
              <div key={h} className="about-item"><h3 className="cinzel">{h}</h3><p>{t}</p></div>
            ))}
          </div>
          <div>
            <h2 className="cinzel">Helios und dein Agent</h2>
            {LINKS.map(([h, t, red]) => (
              <div key={h} className={`about-card${red ? ' red' : ''}`}><h3 className="cinzel">{h}</h3><p>{t}</p></div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

const MYTH: [string, string][] = [
  ['Wer er war', 'In der griechischen Mythologie ist Helios die Sonne selbst, verkörpert als Gott. Er ist ein Sohn der Titanen Hyperion und Theia. Seine Schwestern sind Selene, der Mond, und Eos, die Morgenröte.'],
  ['Sein Tagwerk', 'Jeden Morgen besteigt er im Osten seinen goldenen Wagen, gezogen von vier feurigen Pferden, und lenkt ihn über den Himmel nach Westen. Nachts kehrt er in einer goldenen Schale über den Okeanos zurück. Kein Tag vergeht ohne seine Fahrt.'],
  ['Der Allsehende', 'Von oben überblickt er alles, deshalb riefen ihn die Griechen bei Eiden als Zeugen an. Er sah, wie Hades Persephone entführte, und sagte es ihrer Mutter Demeter. Er sah auch Aphrodite und Ares und verriet es Hephaistos.'],
  ['Phaethon', 'Sein Sohn Phaethon wollte einmal selbst den Sonnenwagen lenken. Er verlor die Kontrolle, die Pferde kamen der Erde zu nah und setzten sie in Brand, bis Zeus ihn mit einem Blitz vom Wagen stieß.'],
  ['Sein Erbe', 'Besonders verehrt wurde er auf Rhodos. Der Koloss von Rhodos, eines der sieben Weltwunder der Antike, stellte ihn dar. Die Römer nannten die Sonne Sol.']
]

const LINKS: [string, string, boolean][] = [
  ['Der Allsehende · Transparenz', 'Wie Helios nichts verborgen bleibt, bleibt dir nichts verborgen, was dein Agent tut. Jede Aktion steht im Protokoll, wichtige Fakten tragen ihre Quelle.', false],
  ['Der Zeuge · Ehrlichkeit', 'Helios sagte Demeter die Wahrheit, auch wenn sie schmerzte. Dein Agent sagt, was ist: keine Schmeichelei, kein Raten ohne Kennzeichnung, Widerspruch, wo er nötig ist.', false],
  ['Phaethons Sturz · Kontrolle', 'Macht ohne Kontrolle endet im Feuer. Deshalb hält dein Agent eine feste Schrittgrenze ein und fragt vor jeder sensiblen Aktion nach deiner Bestätigung. Die Zügel bleiben bei dir.', true],
  ['Die tägliche Bahn · Verlässlichkeit', 'Die Sonne geht jeden Tag auf. Dein Agent folgt festen Regeln, die du in Obsidian nachlesen und ändern kannst, und bringt Licht in komplexe Fragen.', false]
]

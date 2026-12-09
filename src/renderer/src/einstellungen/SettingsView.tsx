// Einstellungen-Fenster: Gehirn, Obsidian, Darstellung, Sicherheit.
// Die einzelnen Bereiche für Gehirn und Obsidian stehen in SettingsParts.tsx.

import type { AnimationLevel, Settings } from '../../../shared/types'
import { helios } from '../api'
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
              <li><b>Grün</b> (selbstständig): antworten, Websuche, Webseiten lesen, Rechner, Dateien in deinem Benutzerordner lesen, in Agent/ speichern</li>
              <li><b>Gelb</b> (Bestätigung): Dateien schreiben, Code und Terminal-Befehle ausführen, private Obsidian-Notizen und ~/Library lesen, Erinnerungen speichern, Chats an Gemini senden</li>
              <li><b>Gesperrt</b>: Schlüssel und Zugangsdaten (.ssh, .env, Schlüsselbund, Browser-Passwörter), sudo, Schreiben außerhalb deines Benutzerordners</li>
              <li><b>Rot</b> (Masterpasswort): Käufe, Überweisungen, Handel, Passwörter. Kommt in Stufe 4.</li>
            </ul>
            <p className="muted small">Höchstens 15 Werkzeug-Schritte pro Anfrage. Schlüssel liegen verschlüsselt im macOS-Schlüsselbund. Jede Aktion steht im Protokoll.</p>
          </div>
        </div>
      </div>
    </div>
  )
}

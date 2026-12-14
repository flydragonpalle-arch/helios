// Einstellungen-Fenster: Gehirn, Obsidian, Darstellung, Sicherheit.
// Die einzelnen Bereiche für Gehirn und Obsidian stehen in SettingsParts.tsx.

import type { AnimationLevel, Settings } from '../../../shared/types'
import { helios } from '../api'
import { BrainSection, VaultSection } from './SettingsParts'
import { GoogleSection } from './GoogleSection'
import { RotSection } from './RotSection'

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
          <GoogleSection onSettings={onSettings} />
          <RotSection />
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
              <li><b>Grün</b> mit Google: Mails, Termine und Drive lesen, YouTube suchen</li>
              <li><b>Gelb</b> (Bestätigung): Dateien schreiben, Code und Terminal-Befehle ausführen, private Obsidian-Notizen und ~/Library lesen, Erinnerungen speichern, Chats an Gemini senden, Mails senden, Termine anlegen/ändern/löschen, Dateien in Drive anlegen, große Pläne</li>
              <li><b>Gesperrt</b>: Schlüssel und Zugangsdaten (.ssh, .env, Schlüsselbund, Browser-Passwörter), sudo, Schreiben außerhalb deines Benutzerordners</li>
              <li><b>Gelb</b> ab Stufe 4b: Musterdepot (Spielgeld) kaufen/verkaufen, Automatisierungen anlegen/ändern/löschen</li>
              <li><b>Rot</b> (Masterpasswort): Tresor ansehen, anlegen, löschen (jedes Mal); echte Orders (Passwort gilt 5 Min., ab 500 € plus Code per E-Mail)</li>
              <li><b>Automatisierungen</b> dürfen nur Grünes: lesen, recherchieren, in Agent/ schreiben. Nie senden, ändern oder handeln.</li>
              <li><b>Team</b> ab Stufe 5: Spezialisten haben nur ihre eigenen Werkzeuge und dieselben Regeln. Gelbes fragen sie mit ihrem Namen in der Box nach. Mails senden, Termine ändern, Tresor und echtes Geld bleiben bei Helios.</li>
            </ul>
            <p className="muted small">Nach 15 Werkzeug-Schritten fragt Helios, ob er weitermachen darf (höchstens 60). Schlüssel liegen verschlüsselt im macOS-Schlüsselbund. Jede Aktion steht im Protokoll.</p>
          </div>
        </div>
      </div>
    </div>
  )
}

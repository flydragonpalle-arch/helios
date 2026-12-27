import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './aussehen/schriften'
// Aussehen: die Reihenfolge zählt, spätere Dateien können frühere überschreiben.
import './aussehen/farben.css'
import './aussehen/grundlagen.css'
import './leisten/leisten.css'
import './avatar/avatar.css'
import './aussehen/animationen.css'
import './chat/chat.css'
import './befehle/befehle.css'
import './planung/planung.css'
import './lernen/lernen.css'
import './projekte/projekte.css'
import './einstellungen/einstellungen.css'
import './ueber-helios/ueber-helios.css'
import { App } from './App'
import { initWeb, isWeb } from './fern/webApi'

const root = createRoot(document.getElementById('root')!)

function Gesperrt({ text }: { text: string }) {
  return (
    <div className="fern-gate">
      <div className="fern-gate-orb" />
      <h1>HELIOS</h1>
      <p>{text === 'nicht-gekoppelt' ? 'Dieses Gerät ist nicht gekoppelt.' : text}</p>
      <p className="fern-gate-hint">Am Mac in Helios <b>/phone</b> eingeben und den QR-Code mit dem Handy scannen.</p>
    </div>
  )
}

async function start(): Promise<void> {
  // Im Handy-Browser: erst koppeln bzw. Kopplung prüfen
  if (isWeb()) {
    document.documentElement.classList.add('is-web')
    const status = await initWeb()
    if (status !== 'ok') { root.render(<Gesperrt text={status} />); return }
  }
  root.render(
    <StrictMode>
      <App />
    </StrictMode>
  )
}
void start()

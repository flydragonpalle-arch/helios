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

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)

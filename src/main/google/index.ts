// Alle Google-Werkzeuge. Sie stehen nur zur Verfügung, wenn Google verbunden ist.

import type { ToolDef } from '../werkzeuge'
import type { GoogleAccounts } from './konten'
import { calendarTools } from './kalender'
import { driveTools } from './drive'
import { gmailTools } from './gmail'
import { youtubeTools } from './youtube'

export function googleTools(g: GoogleAccounts, tz: string, today: () => string): ToolDef[] {
  return [...gmailTools(g), ...calendarTools({ g, tz, today }), ...driveTools(g), ...youtubeTools(g)]
}

export { GoogleApi } from './api'
export { AccountToken, GoogleAuth, GoogleError, GOOGLE_SCOPES } from './verbindung'
export { GoogleAccounts, guessName, MAX_KONTEN, type AccountStore } from './konten'
export { localTimeZone } from './zeit'

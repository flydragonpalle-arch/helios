// Alle Google-Werkzeuge. Sie stehen nur zur Verfügung, wenn Google verbunden ist.

import type { ToolDef } from '../werkzeuge'
import type { GoogleApi } from './api'
import { calendarTools } from './kalender'
import { driveTools } from './drive'
import { gmailTools } from './gmail'
import { youtubeTools } from './youtube'

export function googleTools(api: GoogleApi, tz: string, today: () => string): ToolDef[] {
  return [...gmailTools(api), ...calendarTools({ api, tz, today }), ...driveTools(api), ...youtubeTools(api)]
}

export { GoogleApi } from './api'
export { GoogleAuth, GoogleError, GOOGLE_SCOPES } from './verbindung'
export { localTimeZone } from './zeit'

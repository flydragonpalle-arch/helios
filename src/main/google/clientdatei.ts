// Client-Datei aus der Google Console („JSON herunterladen“) einlesen.
// Helios liest Client-ID und Clientschlüssel direkt aus der Datei und legt sie im
// Schlüsselbund ab. Der Schlüssel geht nie an die Oberfläche oder an die KI.

import { promises as fs } from 'node:fs'
import path from 'node:path'
import { GoogleError } from './verbindung'

const MAX_SIZE = 20_000
/** So nennt Google die Datei: client_secret_<nummer>-<kennung>.apps.googleusercontent.com.json */
const NAME_RE = /^client_secret_.*\.json$/i

export interface ClientFile {
  /** Voller Pfad (bleibt im Hauptprozess) */
  file: string
  /** Nur der Dateiname, für die Anzeige */
  name: string
  modified: string
}

/** Liest Client-ID und Clientschlüssel aus dem Inhalt der Datei. Nur Desktop-Apps. */
export function parseClientFile(text: string): { id: string; secret: string } {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new GoogleError('Die Datei ist keine gültige Google-Client-Datei.', 'In der Google Console beim Client „Helios“ auf „JSON herunterladen“ klicken.')
  }
  const obj = (data ?? {}) as Record<string, { client_id?: unknown; client_secret?: unknown } | undefined>
  if (obj.web && !obj.installed) {
    throw new GoogleError('Das ist ein Client vom Typ „Webanwendung“.', 'Helios braucht einen Client vom Typ „Desktop-App“. Leg ihn unter Clients neu an.')
  }
  const c = obj.installed
  if (!c || typeof c.client_id !== 'string' || typeof c.client_secret !== 'string') {
    throw new GoogleError('In der Datei fehlen Client-ID oder Clientschlüssel.', 'In der Google Console beim Client „Helios“ auf „JSON herunterladen“ klicken.')
  }
  return { id: c.client_id.trim(), secret: c.client_secret.trim() }
}

/** Liest eine Datei und prüft Größe und Inhalt. */
export async function readClientFile(file: string): Promise<{ id: string; secret: string }> {
  const st = await fs.stat(file).catch(() => null)
  if (!st?.isFile()) throw new GoogleError('Die Datei gibt es nicht mehr.')
  if (st.size > MAX_SIZE) throw new GoogleError('Die Datei ist zu groß für eine Google-Client-Datei.')
  return parseClientFile(await fs.readFile(file, 'utf8'))
}

/** Neueste Client-Datei im Ordner (meist Downloads), sonst null. */
export async function findClientFile(dir: string): Promise<ClientFile | null> {
  const names = await fs.readdir(dir).catch(() => [] as string[])
  const found: ClientFile[] = []
  for (const name of names.filter((n) => NAME_RE.test(n))) {
    const file = path.join(dir, name)
    const st = await fs.stat(file).catch(() => null)
    if (st?.isFile() && st.size <= MAX_SIZE) found.push({ file, name, modified: st.mtime.toISOString() })
  }
  found.sort((a, b) => b.modified.localeCompare(a.modified))
  return found[0] ?? null
}

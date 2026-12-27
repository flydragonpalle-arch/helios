// Sichere Brücke zwischen Oberfläche und Hauptprozess. Die Oberfläche bekommt
// nur diese Funktionen, keinen Zugriff auf Node.js oder das Dateisystem.

import { contextBridge, ipcRenderer } from 'electron'
import { createApi } from '../shared/api'

const api = createApi(
  (name, ...args) => ipcRenderer.invoke(`helios:${name}`, ...args),
  (event, fn) => {
    const channel = `helios:event:${event}`
    const listener = (_e: unknown, payload: unknown) => fn(payload)
    ipcRenderer.on(channel, listener)
    return () => ipcRenderer.removeListener(channel, listener)
  }
)

export type { HeliosApi } from '../shared/api'

contextBridge.exposeInMainWorld('helios', api)

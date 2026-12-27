// Stufe 7: Im Handy-Browser gibt es kein Electron. Dieselbe Schnittstelle läuft dann
// über HTTP zum Mac (src/main/fern/server.ts): Aufrufe per POST, Ereignisse per Server-Sent Events.

import { createApi, type HeliosApi } from '../../../shared/api'

export const isWeb = (): boolean => typeof window !== 'undefined' && !(window as { helios?: unknown }).helios

const H = { 'Content-Type': 'application/json', 'X-Helios': '1' }

export class NotPaired extends Error {}

function makeWebApi(): HeliosApi {
  const listeners = new Map<string, Set<(p: unknown) => void>>()
  let es: EventSource | null = null
  const ensure = (event: string) => {
    if (!es) es = new EventSource('/api/ereignisse')
    if (!listeners.has(event)) {
      const set = new Set<(p: unknown) => void>()
      listeners.set(event, set)
      es.addEventListener(event, (e) => {
        const payload = JSON.parse((e as MessageEvent<string>).data) as unknown
        for (const fn of set) fn(payload)
      })
    }
    return listeners.get(event)!
  }
  const api = createApi(
    async <R,>(name: string, ...args: unknown[]): Promise<R> => {
      const r = await fetch('/api/aufruf', { method: 'POST', headers: H, body: JSON.stringify({ name, args }), credentials: 'same-origin' })
      if (r.status === 401) throw new NotPaired('Dieses Gerät ist nicht gekoppelt.')
      const body = (await r.json()) as { ok?: boolean; value?: R; error?: string }
      if (!r.ok || !body.ok) throw new Error(body.error ?? `Fehler ${r.status}`)
      return body.value as R
    },
    (event, fn) => {
      const set = ensure(event)
      set.add(fn)
      return () => set.delete(fn)
    }
  )
  // Links öffnen am Handy selbst, nicht am Mac
  api.openExternal = async (url: string) => { if (/^https:\/\//.test(url)) window.open(url, '_blank', 'noopener') }
  api.boerse.openPlus500 = async () => { window.open('https://app.plus500.com/', '_blank', 'noopener') }
  return api
}

/** Koppelt das Gerät (Link aus dem QR-Code) und stellt window.helios bereit. */
export async function initWeb(): Promise<'ok' | 'nicht-gekoppelt' | string> {
  const m = location.hash.match(/koppeln=([\w-]+)/)
  if (m) {
    history.replaceState(null, '', location.pathname)
    const name = /iPhone/.test(navigator.userAgent) ? 'iPhone' : /iPad/.test(navigator.userAgent) ? 'iPad' : /Android/.test(navigator.userAgent) ? 'Android' : 'Browser'
    const r = await fetch('/api/koppeln', { method: 'POST', headers: H, body: JSON.stringify({ key: m[1], name }), credentials: 'same-origin' })
    if (!r.ok) return ((await r.json().catch(() => ({}))) as { error?: string }).error ?? 'Koppeln fehlgeschlagen.'
  }
  ;(window as unknown as { helios: HeliosApi }).helios = makeWebApi()
  try {
    await window.helios.settings.get()
    return 'ok'
  } catch (e) {
    return e instanceof NotPaired ? 'nicht-gekoppelt' : (e as Error).message
  }
}

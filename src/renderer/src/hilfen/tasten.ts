import { useEffect, useRef } from 'react'

/**
 * Tastenkürzel für die Boxen im Chat (z. B. [j], [a]–[d], Leertaste).
 * Greift nur, wenn das Eingabefeld unten leer ist oder nichts fokussiert ist,
 * damit Tippen nie aus Versehen etwas auslöst.
 */
export function useKeys(handler: (key: string) => boolean | void, active = true): void {
  const ref = useRef(handler)
  ref.current = handler
  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) {
        const isPrompt = t.dataset.prompt === 'true'
        if (!isPrompt || (t as HTMLTextAreaElement).value !== '') return
      }
      const key = e.key === ' ' ? 'space' : e.key.toLowerCase()
      if (ref.current(key) === true) e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active])
}

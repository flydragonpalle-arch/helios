/** Entfernt den technischen Vorspann, den Electron um Fehler aus dem Hauptprozess legt. */
export function cleanError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e)
  return msg.replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/, '')
}

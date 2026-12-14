// Die Freigabe für Stufe Rot: genaue Vorschau + Masterpasswort (+ Code per E-Mail ab 500 € echtem Geld).
// Wird im Code erzwungen: Werkzeuge der Stufe Rot laufen nur über rotFreigabe().

import { randomUUID } from 'node:crypto'
import type { TresorField } from '../../shared/types'
import { ToolDenied, type ToolContext } from '../werkzeuge/types'
import type { EmailCode } from './emailcode'
import { RotError, type RotStore } from './tresor'

/** Ab diesem Betrag (echtes Geld) zusätzlich ein Code per E-Mail. */
export const CODE_AB_EUR = 500
const VERSUCHE = 3

/** Geheime Werte, die gerade in einer Tresor-Box angezeigt werden. Nur über ein Token erreichbar. */
export class RevealBox {
  private readonly values = new Map<string, string>()
  add(value: string): string {
    const t = randomUUID()
    this.values.set(t, value)
    return t
  }
  get(token: string): string | null {
    return this.values.get(token) ?? null
  }
  drop(tokens: string[]): void {
    for (const t of tokens) this.values.delete(t)
  }
}

export interface RotDeps {
  store: RotStore
  code: EmailCode
  reveal: RevealBox
  /** Status hat sich geändert (Fenster, Tresor-Einträge) */
  changed(): void
}

export interface RotRequest {
  tool: string
  title: string
  detail: string
  note?: string
  /** tresor: jedes Mal Passwort. echtgeld: Passwort gilt danach 5 Min., ab 500 € plus E-Mail-Code. */
  art: 'tresor' | 'echtgeld'
  betragEur?: number
  fields?: TresorField[]
  confirmLabel: string
}

export interface RotResult {
  /** Das eingegebene Masterpasswort (für den Tresor), sonst null. Nie an die KI geben. */
  password: string | null
  values: Record<string, string>
}

export async function rotFreigabe(ctx: ToolContext, deps: RotDeps, req: RotRequest): Promise<RotResult> {
  if (!deps.store.isSetUp()) {
    throw new ToolDenied('Für Stufe Rot fehlt noch das Masterpasswort. Der Nutzer richtet es unter Einstellungen › Stufe Rot ein.', true)
  }
  const needPw = req.art === 'tresor' || deps.store.windowLeft() === 0
  const needCode = req.art === 'echtgeld' && (req.betragEur ?? 0) >= CODE_AB_EUR
  let emailTo: string | null = null
  if (needCode) {
    if (!deps.code.ready()) {
      throw new ToolDenied(`Ab ${CODE_AB_EUR} € braucht Helios zusätzlich einen Code per E-Mail. Dafür muss Google verbunden sein.`, true)
    }
    emailTo = await deps.code.start('order', req.title)
  }
  let error: string | undefined
  for (let i = 0; i < VERSUCHE; i++) {
    const lock = deps.store.lockedFor()
    if (lock > 0) throw new ToolDenied(`Stufe Rot ist nach zu vielen Fehlversuchen gesperrt (noch ${Math.ceil(lock / 60)} Min.).`, true)
    const a = await ctx.interact({
      kind: 'rot', tool: req.tool, title: req.title, detail: req.detail, note: req.note,
      password: needPw, emailTo, fields: req.fields, error, confirmLabel: req.confirmLabel
    })
    if (!a.ok) throw new ToolDenied('Vom Nutzer abgelehnt.')
    const pw = a.password ?? ''
    if (needPw) {
      let ok = false
      try {
        ok = await deps.store.verify(pw)
      } catch (e) {
        if (e instanceof RotError) throw new ToolDenied(e.message, true)
        throw e
      }
      if (!ok) {
        error = `Masterpasswort falsch (${VERSUCHE - i - 1} Versuche übrig)`
        ctx.log('warn', `Stufe Rot: Masterpasswort falsch – ${req.title}`)
        continue
      }
    }
    if (needCode && !deps.code.verify('order', a.code ?? '')) {
      error = deps.code.secondsLeft() > 0 ? `Code falsch (${VERSUCHE - i - 1} Versuche übrig)` : 'Code abgelaufen. Brich ab und versuche es neu.'
      ctx.log('warn', `Stufe Rot: E-Mail-Code falsch – ${req.title}`)
      continue
    }
    if (req.art === 'echtgeld' && needPw) deps.store.openWindow()
    ctx.log('confirm', `Stufe Rot freigegeben: ${req.title}`)
    deps.changed()
    return { password: needPw ? pw : null, values: a.values ?? {} }
  }
  throw new ToolDenied('Dreimal falsch eingegeben. Abgebrochen.', true)
}

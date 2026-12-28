// Alle Werkzeuge von Helios an einem Ort.
// Neues Werkzeug: ToolDef schreiben (siehe types.ts) und hier in baseTools() eintragen.

import { RUN_TOOLS } from './ausfuehren'
import { FILE_TOOLS } from './dateien'
import { calculate, formatNumber } from './rechner'
import type { ToolDef } from './types'
import { str } from './types'
import { WEBPAGE_TOOL } from './web'
import { quickSearchTool, weatherTool } from './schnell'
import { VAULT_SEARCH_TOOL } from '../obsidian/suche'

export const CALC_TOOL: ToolDef = {
  name: 'rechnen',
  short: 'rechner',
  description: 'Rechnet einen mathematischen Ausdruck exakt aus: + - * / ^ % Klammern, sqrt, round(x, stellen), min, max, ln, log, sin, cos, tan, pi, e. Dezimalpunkt verwenden.',
  parameters: { type: 'object', properties: { ausdruck: { type: 'string', description: 'z. B. (1250 * 1.035^10) - 1250' } }, required: ['ausdruck'] },
  label: (a) => String(a.ausdruck ?? ''),
  async run(args) {
    const expr = str(args, 'ausdruck')
    return `${expr} = ${formatNumber(calculate(expr))}`
  }
}

/** Werkzeuge, die Helios selbst ausführt (für beide Gehirne gleich). */
export function baseTools(timeZone?: string): ToolDef[] {
  return [CALC_TOOL, quickSearchTool(), weatherTool(fetch, timeZone), VAULT_SEARCH_TOOL, ...FILE_TOOLS, ...RUN_TOOLS]
}

export { WEBPAGE_TOOL }
export { quickSearchTool, weatherTool } from './schnell'
export { HARD_MAX_STEPS, MAX_STEPS, ToolRunner } from './runner'
export type { ToolContext, ToolDef, ConfirmRequest, InteractionRequest, ParamProp } from './types'

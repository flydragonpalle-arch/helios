// Stufe 4b als Bausteine für den Kern: Tresor (Rot), Börse, Automatisierung.

import type { Routine } from '../../shared/types'
import { AUTOMATION_RULES, BOERSE_RULES, ROT_RULES } from '../persoenlichkeit/personality'
import { tresorTools, type RotDeps } from '../rot'
import { boerseTools, type BoerseDeps } from '../boerse'
import { autoTools, type AutoStore } from '../automatisierung'
import type { Extension } from './core'

/** Tresor: nie in Automatisierungen. */
export function rotExtension(deps: RotDeps): Extension {
  return {
    tools: ({ auto }) => (auto ? [] : tresorTools(deps)),
    rules: ({ auto }) => (auto ? null : ROT_RULES)
  }
}

/** Börse: in Automatisierungen nur lesen (keine Orders). */
export function boerseExtension(deps: BoerseDeps): Extension {
  return {
    tools: ({ auto }) => boerseTools(deps, { auto }),
    rules: () => BOERSE_RULES
  }
}

/** Automatisierungen verwalten: nicht aus einer Automatisierung heraus. */
export function autoExtension(store: AutoStore, now: () => Date, changed: (list: Routine[]) => void): Extension {
  return {
    tools: ({ auto, projectId }) => (auto ? [] : autoTools({ store, projectId, now, changed })),
    rules: ({ auto }) => (auto ? null : AUTOMATION_RULES)
  }
}

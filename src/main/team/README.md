# Team (Stufe 5)

- `spezialisten.ts`: die vier Spezialisten mit Rolle und erlaubten Werkzeugen; `NIE_IM_TEAM` (was nur Helios darf)
- `team.ts`: das Werkzeug `team` – startet die Spezialisten (bis zu 4 gleichzeitig, Gemini 2), meldet jeden Schritt live, sammelt die Berichte
- `prompt.ts`: System-Prompt eines Spezialisten (Rolle, feste Regeln, Lage, Gedächtnis)

Eingebunden im Kern (`kern/core.ts`, `toolEnv.team`), Regeln für Helios in `persoenlichkeit/personality.ts` (TEAM_RULES).

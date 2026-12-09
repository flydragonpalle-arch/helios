# Planung (Stufe 3)

- `plan.ts`: Werkzeuge `plan_erstellen` und `plan_schritt`, die Checkliste im Chat (PlanTracker).
  - **PLAN_APPROVAL_STEPS = 5**: Pläne mit mehr Schritten oder mit Gelb-Schritten brauchen deine Freigabe ([j] so machen / [ä] ändern / [n] abbrechen).
  - Nach [n] sperrt der ToolRunner alle weiteren Werkzeuge dieser Antwort.

Regeln für den Prompt: `persoenlichkeit/personality.ts` (PLAN_RULES).

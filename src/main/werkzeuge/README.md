# Werkzeuge (Stufe 2)

Was Helios tun kann, und nach welchen Regeln. Die Regeln stehen im Code, nicht im Prompt: Ein Gehirn kann sie nicht umgehen.

- `index.ts`: Liste aller Werkzeuge (`baseTools`) und der Rechner. Neues Werkzeug hier eintragen.
- `dateien.ts`: Dateien lesen, suchen, auflisten, schreiben. **Hier stehen die Sperren** (BLOCKED_DIRS, BLOCKED_FILES) und wann nachgefragt wird.
- `ausfuehren.ts`: Python/JavaScript und Terminal-Befehle (immer mit [j], Zeitlimits, kein sudo)
- `web.ts`: Webseite lesen (für Gemini), keine Adressen im eigenen Netz
- `rechner.ts`: sicherer Rechner ohne Code-Ausführung
- `runner.ts`: Schrittgrenze (MAX_STEPS = 15, mit deinem [j] bis HARD_MAX_STEPS = 60), Anzeige im Chat, Protokoll, Ergebnisse als `<daten>`. Verwaltungs-Werkzeuge (`meta`, z. B. Plan und Quiz) zählen nicht.
- `mcpServer.ts`: lokale Schnittstelle, über die Claude Code die Werkzeuge aufruft (nur 127.0.0.1, zufällige Adresse pro Anfrage)
- `types.ts`: Aufbau eines Werkzeugs (ToolDef)

Websuche: Claude Code nutzt seine eingebaute Suche (WebSearch/WebFetch), Gemini die Google-Suche (`gehirn/gemini.ts`).

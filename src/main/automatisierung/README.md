# Automatisierung

- `zeitplan.ts`: Tage und Uhrzeit lesen („Mo-Fr“, „7 Uhr“), letzter und nächster Termin
- `routinen.ts`: `AutoStore` (`automatisierung.json`, höchstens 20) und `AutoScheduler` (prüft alle 30 s, holt Verpasstes beim Start einmal nach, wartet, wenn Helios gerade beschäftigt ist)
- `werkzeuge.ts`: automatisierung_liste, _anlegen ([j]), _aendern, _loeschen

Ein Lauf ist ein normaler Chat im Auto-Modus (`kern/core.ts`, `send(..., { auto })`): nur Grünes, Nachfragen werden übersprungen. Ergebnis in `Agent/Automatisierung/<Name>/` und als macOS-Mitteilung.

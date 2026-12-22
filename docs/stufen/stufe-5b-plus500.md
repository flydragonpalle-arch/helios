# Stufe 5b: Order-Zettel für Plus500

Git-Zweig: `stufe-5b` · Vorschau: `docs/vorschau/stufe5b-zettel.png`, `stufe5b-boerse.png`

## Ziel

Echte Orders bei deinem Broker Plus500 vorbereiten, ohne gegen die Regeln von Plus500 zu verstoßen.

## Deine Entscheidung

Plus500 anbinden. Plus500 bietet Privatkunden (CFD) keine Schnittstelle und verbietet automatisches Handeln in den Nutzungsbedingungen. Deshalb: Order-Zettel statt Fernsteuerung.

## Was neu ist

| Bereich | Wie es funktioniert |
|---|---|
| `order_zettel` | Helios rechnet die Order durch: Menge (oder aus Einsatz × Hebel), Positionswert, Sicherheitsleistung (Margin), Verlust beim Stop-Loss, Gewinn beim Take-Profit, Chance/Risiko. Prüft, dass Stop und Ziel auf der richtigen Seite liegen und der Hebel zwischen 1 und 300 ist. |
| Box im Chat | [j] merken + Plus500 öffnen · [m] nur merken · [n] verwerfen. Helios sendet nie eine Order. |
| `order_zettel_status` | Sagst du „ist drin“ oder „lass“, markiert Helios den Zettel als eingetippt (mit Kurs) oder verworfen. |
| Börse-Seite | Abschnitt „Plus500 · Order-Zettel“: offene, eingetippte und verworfene Zettel, Knöpfe „eingetippt“ und „verwerfen“, „Plus500 öffnen“. |
| Obsidian | Zettel stehen in `Agent/Börse/Übersicht.md`. |

## Sicherheit

- Helios steuert Plus500 nie selbst und kennt keine Plus500-Zugangsdaten.
- Nie in Automatisierungen, nie im Team.
- Fehlt der Stop-Loss, steht im Zettel „Verlust nicht begrenzt!“; Helios empfiehlt immer einen.
- Kurse sind verzögert (Yahoo); in Plus500 gilt der Live-Kurs.

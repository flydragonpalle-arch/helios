# Stufe 3: Planung

Git-Zweig: `stufe-3` · Vorschau: `docs/vorschau/stufe3-plan.png`, `stufe3-freigabe.png`, `stufe3-projekt.png`, `stufe3-quiz.png`, `stufe3-karten.png` · Entwürfe: `docs/vorschau/stufe-3-entwurf/`

## Ziel

Helios zerlegt größere Aufgaben in Schritte, verfolgt Projekte mit Ziel und Termin und hilft beim Lernen.

## Deine Entscheidungen

- Plan: im Chat als Checkliste mit Fortschrittsbalken, live abgehakt, gespeichert im Chat und in der Obsidian-Notiz (A)
- Freigabe: nur bei großen Aufgaben (mehr als 5 Schritte oder Gelb-Schritte): [j] so machen, [ä] ändern, [n] abbrechen. Gelb-Schritte fragen trotzdem einzeln.
- Projekte: Projektseite in der Mitte, Umschalter Chat / Übersicht (P1)
- Lernmodus: Quiz, Karteikarten, Lernpläne und Erklär-Modus

## Was neu ist

| Bereich | Wie es funktioniert |
|---|---|
| Plan | `plan_erstellen` legt die Checkliste an, `plan_schritt` hakt ab. [>] läuft, [x] erledigt, [-] übersprungen. |
| Plan-Freigabe | Gelbe Box mit den Schritten. Bei [ä] schreibst du, was anders sein soll; Helios macht einen neuen Plan. Bei [n] sind alle Werkzeuge für diese Antwort gesperrt. |
| Schrittgrenze | Nach 15 Schritten fragt Helios: [j] gibt 15 weitere frei, höchstens 60 pro Nachricht. Plan und Quiz zählen nicht mit. |
| Projektseite | Ziel und Termin mit Countdown, Fortschrittsbalken, Aufgaben zum Abhaken (mit Fälligkeit, rot ab morgen), neue Aufgabe eintragen, Notizen im Projektordner, letzte Chats, Pfad in Obsidian. Klick öffnet die Notiz in Obsidian. |
| Projekt im Prompt | Ziel, Termin und offene Aufgaben des Chat-Projekts bekommt Helios bei jeder Nachricht mit. |
| Lernplan | Helios trägt Lerneinheiten als Aufgaben mit Fälligkeit ins Projekt ein. |
| Quiz | Box mit [a]–[d]. Nach deiner Wahl: richtig/falsch und Erklärung sofort, dann [w] weiter, [e] genauer erklären, [s] beenden. Ergebnis landet in `Agent/Lernen/Quiz-Ergebnisse.md`. |
| Karteikarten | `Agent/Lernen/Karteikarten/<Stapel>.md`, eine Karte pro Zeile. Leertaste dreht um, [1] nochmal, [2] schwer, [3] gewusst. Nächste Abfrage nach 0, 1, 3, 7, 14, 30 Tagen. „N Karten fällig“ links. |
| Erklär-Modus | Schalter oben im Chat. Helios gibt Hinweise und Gegenfragen statt der fertigen Lösung. |

## Dateien in Obsidian

```
Agent/Projekte/<Name>/<Name>.md      Ziel, Termin, ## Aufgaben
Agent/Lernen/Karteikarten/<Stapel>.md
Agent/Lernen/Quiz-Ergebnisse.md
```

Alte Projektnotizen aus Stufe 1 und 2 werden beim ersten Speichern ergänzt; dein eigener Text darin bleibt.

## Sicherheit

- Projekte und Lernen schreiben nur in `Agent/` (Grün), wie bisher
- Antworten aus der Oberfläche werden im Hauptprozess geprüft (`kern/antworten.ts`)
- Abbrechen (Esc) beantwortet jede offene Box mit „nein“ bzw. „beenden“
- Claude Code darf auf deine Antwort bis zu einer Stunde warten (MCP_TOOL_TIMEOUT), damit Quiz und Freigaben nicht abbrechen

## Geprüft

- 60 automatische Tests (19 neue): Projektnotiz-Format, Leitner-Abstände, Plan klein/groß/ändern/abgelehnt, Quiz mit Ergebnisdatei, Lernplan und Projekt im Prompt, Karteikarten-Abfrage, Abbruch, ohne Vault

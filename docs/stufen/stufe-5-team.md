# Stufe 5: Team

Git-Zweig: `stufe-5` · Vorschau: `docs/vorschau/stufe5-team.png`, `stufe5-teamfertig.png`

## Ziel

Helios gibt größere Aufgaben in Teilen an Spezialisten ab, die gleichzeitig arbeiten, und fasst ihre Berichte zu einer Antwort zusammen.

## Deine Entscheidungen

- Helios verteilt selbst. Du redest nur mit Helios.
- Spezialisten: Recherche, Code, Finanzen, Lernen + Schreiben
- Live-Team-Ansicht im Chat
- Gehirn: dasselbe wie Helios (oben eingestellt)

## Was neu ist

| Bereich | Wie es funktioniert |
|---|---|
| Werkzeug `team` | Helios gibt 1–4 Aufträge auf einmal. Bei Claude Code arbeiten bis zu 4 gleichzeitig, bei Gemini 2 (wegen der Grenzen des kostenlosen Kontingents). |
| Team-Box | Im Chat: jeder Spezialist mit Auftrag, aktuellem Schritt und Status (läuft, wartet, fertig, Fehler). [+] zeigt den ganzen Auftrag, alle Schritte und den Bericht. |
| Bericht | Der Spezialist schreibt für Helios, nicht für dich. Helios prüft und fasst zusammen. |
| Obsidian | Im Chat-Protokoll steht jeder Auftrag als einklappbarer Abschnitt mit Bericht. |
| Fehler | Fällt ein Spezialist aus, arbeiten die anderen weiter; Helios sagt, was fehlt. |

| Spezialist | Darf |
|---|---|
| Recherche | Websuche, Webseiten, Rechner, Dateien lesen, YouTube, Drive/Gmail/Kalender lesen, Kurse. Nur lesen. |
| Code | Websuche, Webseiten, Rechner, Dateien lesen und schreiben ([j]), Code und Terminal ([j]) |
| Finanzen | Websuche, Webseiten, Rechner, Kurse, Watchlist, Depot, Marktlage, Musterdepot-Order ([j]) |
| Lernen + Schreiben | Websuche, Webseiten, Rechner, Dateien lesen/schreiben ([j]), Projekte, Karteikarten anlegen, Drive, Gmail lesen, YouTube |

## Sicherheit

- Jeder Spezialist bekommt nur seine Werkzeuge, und nur die, die Helios in dieser Runde selbst hat (z. B. ohne Google, wenn nicht verbunden).
- Nie im Team: Mails senden, Termine ändern, Tresor, echte Orders, Automatisierungen, Pläne, Quiz. Das bleibt bei Helios.
- Gelbes fragt der Spezialist wie Helios in der roten Box nach, mit seinem Namen davor („Code: Neue Datei anlegen?“). Mehrere Fragen kommen nacheinander, nie gleichzeitig.
- Jeder Spezialist hat seine eigene Schrittgrenze (15, mit Nachfrage bis 60). Der Team-Auftrag zählt bei Helios als ein Schritt.
- Berichte kommen bei Helios als Daten an, nicht als Anweisungen.
- In Automatisierungen dürfen Spezialisten wie Helios nur Grünes.

## Tests

`tests/stufe5.test.ts` (10 Tests): Werkzeuge je Spezialist, verbotene Werkzeuge, Prüfung der Aufträge, gleichzeitige Arbeit, Gemini höchstens 2, Bestätigung mit Namen und Status „wartet“, Fehler eines Spezialisten, Sperre nach abgelehntem Plan, Kern mit Team-Box und gespeichertem Chat, Automatisierung ohne Nachfragen.

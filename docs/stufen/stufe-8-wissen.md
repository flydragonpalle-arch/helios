# Stufe 8: Helios kennt deinen ganzen Vault

## Dein Wunsch

Helios soll ohne Nachfrage auf alle deine Obsidian-Notizen zugreifen, und alle alten Chats (Claude, ChatGPT) sollen einzeln in Obsidian liegen.

## Was neu ist

| Bereich | Wie es funktioniert |
|---|---|
| Ganzer Vault lesbar | Mit Claude liest Helios jede Notiz ohne Nachfrage. Mit Gemini weiter nur `Agent/` ohne Nachfrage (sonst gingen private Notizen an Google). |
| Schreiben | Weiter frei nur in `Agent/`. Außerhalb fragt Helios kurz, damit nichts aus Versehen überschrieben wird. |
| `obsidian_suchen` | Volltextsuche durch alle Notizen (alle Wörter müssen vorkommen), mit Datum und Textstelle. Helios sucht bei persönlichen Fragen zuerst dort. |
| `/import` | Datenexport von claude.ai oder ChatGPT (ZIP) einlesen. Jeder Chat wird eine Notiz in `Agent/Archiv/<Quelle>/<Jahr>/`, dazu eine Übersicht `Agent/Archiv/<Quelle>.md`. Ein zweiter Import überschreibt nur Geänderte. |

## Export anfordern

- Claude: claude.ai › Einstellungen › Datenschutz › Daten exportieren
- ChatGPT: chatgpt.com › Einstellungen › Datenkontrollen › Daten exportieren

Beide schicken einen Link per Mail. ZIP in den Download-Ordner laden, dann `/import`.

Aus dem ZIP wird nur `conversations.json` gelesen; Fotos im Export bleiben im ZIP.

## Anhänge: Fotos, Videos, Audio, Dateien

| Bereich | Wie es funktioniert |
|---|---|
| Anhängen | ＋ im Eingabefeld, Drag & Drop oder Einfügen (⌘V). Bis zu 10 Dateien, je höchstens 50 MB. |
| Kamera (Handy) | ◉ im Eingabefeld: Foto oder Video direkt aufnehmen. |
| Speicherort | Obsidian unter `Agent/Anhänge/<Jahr-Monat>/`. Der Chat merkt sich den Pfad. |
| Fotos | Vor dem Hochladen verkleinert (längste Seite 2048 px). Claude und Gemini sehen sie direkt. |
| Audio, Video | Gemini versteht sie direkt. Mit Claude schreibt Gemini sie vorher ab bzw. beschreibt sie (nur mit Gemini-Schlüssel; der Inhalt geht dafür an Google). |
| PDF, Text | Gemini liest PDF direkt; Claude kennt den Pfad und kann die Datei mit seinen Werkzeugen lesen. |

Sprachaufnahme direkt im Handy-Browser geht nicht: Safari erlaubt das Mikrofon nur über HTTPS. Sprachmemos kannst du als Datei anhängen.

Vorschau: `docs/vorschau/stufe8-anhang.png`, `stufe8-m-anhang.png`

## Automatischer KI-Wechsel

| Fall | Was passiert |
|---|---|
| Claude-Abo zu 92 % oder mehr genutzt | Die nächsten Antworten kommen von Gemini, bis Claude sein Fenster zurücksetzt. Danach wieder Claude. |
| Claude meldet „Limit erreicht“ | Dieselbe Nachricht geht sofort an Gemini (ohne doppelte Nachricht im Chat). |
| Kontingent eines Gemini-Modells leer | Helios nimmt das nächste Gemini-Modell (Flash, dann Flash-Lite; eigenes Kontingent). |
| Schalter | `/usage` › Automatisch wechseln. Ohne Gemini-Schlüssel bleibt Helios bei Claude. |

Gemini braucht pro Chat einmal deine Zustimmung (Google darf Eingaben dort nutzen). Automatisierungen wechseln nicht.

### Plugins aus dem Internet (Claude Code Router, 9Router u. ä.)

Bewusst nicht installiert. Diese Werkzeuge leiten alle Eingaben über einen fremden Zwischenserver (OpenRouter u. a.) oder wechseln zwischen mehreren Claude-Konten. Ersteres würde deinen Vault und deine Chats an Dritte geben, Letzteres kann gegen die Nutzungsbedingungen verstoßen. Der eingebaute Wechsel macht dasselbe mit deinem Abo und deinem Gemini-Schlüssel.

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

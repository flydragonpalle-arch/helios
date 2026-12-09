# Stufe 1: Fundament

Git-Markierung: `stufe-1` · Vorschau: `docs/vorschau/`

## Ziel

Eine lauffähige Mac-App mit Oberfläche, umschaltbarem Gehirn und Gedächtnis in Obsidian. Noch ohne Werkzeuge.

## Gebaut

| Baustein | Ordner | Inhalt |
|---|---|---|
| Aussehen | `src/renderer/src/aussehen/` | Solar-Farben, Schriften, Animationsstufen (Standard: Kraftvoll) |
| Avatar | `src/renderer/src/avatar/` | Energie-Kern mit Doppel-Orbit, Farbe je Zustand |
| Leisten | `src/renderer/src/leisten/` | Kommandozentrale: oben, links, rechts |
| Chat | `src/renderer/src/chat/` | Terminal-Stil, Streaming, [+]/[++], Bestätigungsboxen |
| Einstellungen | `src/renderer/src/einstellungen/` | Gehirn, Obsidian, Darstellung, Sicherheit, Einrichtungsassistent |
| Über Helios | `src/renderer/src/ueber-helios/` | Mythos, Motto, Bedeutung |
| Kern | `src/main/kern/` | Ablauf einer Chat-Runde |
| Gehirn | `src/main/gehirn/` | Claude Code (Abo) und Gemini (kostenlos, Freigabe pro Chat) |
| Persönlichkeit | `src/main/persoenlichkeit/` | Regeln, Aufbau der Anweisungen |
| Gedächtnis | `src/main/gedaechtnis/` | Vorlieben und Fakten, Vorschläge nur mit [j] |
| Obsidian | `src/main/obsidian/` | Alles unter `Agent/`, Chats als Notizen, Tagesprotokoll |
| Speicher | `src/main/speicher/` | Einstellungen, Chats, verschlüsselte Schlüssel |

## Geprüft

- 23 automatische Tests (`npm test`), Typprüfung, Build
- Vorschau-Aufnahmen mit nachgestellten Daten

## Offen für später

- Werkzeuge (Websuche, Dateien, Rechner, Code) und Schrittgrenze: Stufe 2
- Planung: Stufe 3
- Gmail, Kalender, Drive, YouTube, Börse, Stufe Rot mit Masterpasswort: Stufe 4
- Unter-Agenten: Stufe 5

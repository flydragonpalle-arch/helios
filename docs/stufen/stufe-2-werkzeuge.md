# Stufe 2: Werkzeuge

Git-Zweig: `stufe-2` · Vorschau: `docs/vorschau/helios-werkzeuge.png`

## Ziel

Helios kann für eine Frage mehrere Schritte machen: suchen, lesen, rechnen, Code ausführen, dann antworten. Jeder Schritt ist sichtbar, Gelbes nur nach deinem [j].

## Deine Entscheidungen

- Websuche: eingebaut (Claude Code über dein Abo, Gemini über Google), kein extra Konto
- Dateien lesen: ganzer Benutzerordner ohne Nachfrage, mit Sperren für Zugangsdaten
- Ausführen: Python, JavaScript und Terminal, jedes Mal mit [j]

## Werkzeuge und Stufen

| Werkzeug | Stufe |
|---|---|
| Websuche, Webseite lesen | Grün |
| Rechner | Grün |
| Datei lesen, Ordner auflisten, Dateien suchen | Grün im Benutzerordner. Gelb: private Obsidian-Notizen, ~/Library, versteckte Dateien, außerhalb des Benutzerordners |
| Datei schreiben | Grün in Agent/, sonst Gelb, außerhalb des Benutzerordners gesperrt |
| Python/JavaScript ausführen | Gelb (60 Sekunden) |
| Terminal-Befehl | Gelb (120 Sekunden, kein sudo) |

Immer gesperrt: .ssh, .env, Schlüsselbund, Browser-Passwörter und Cookies, .aws und ähnliche Zugangsdaten, Helios' eigene Schlüsseldatei.

## Sicherheit

- Höchstens 15 Schritte pro Anfrage
- Ergebnisse von Werkzeugen sind als `<daten>` markiert und gelten nie als Anweisung
- Claude Code bekommt nur Websuche und die Helios-Werkzeuge, alle anderen eingebauten Werkzeuge sind aus
- Bestätigungen kommen nacheinander, nie mehrere gleichzeitig. Abbrechen (Esc) heißt [n].

## Geprüft

- 41 automatische Tests, darunter Sperren mit Symlinks und Groß/Klein-Schreibung, Schrittgrenze, Bestätigung und Abbruch, die Werkzeug-Schnittstelle mit einem echten MCP-Client
- Live-Test mit echtem Claude Code auf dem Mac: `tests/live.test.ts`

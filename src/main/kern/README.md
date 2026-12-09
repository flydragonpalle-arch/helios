# Kern

`core.ts` steuert eine Chat-Runde: Nachricht annehmen, Werkzeuge zusammenstellen (Stufe 2 und 3), Gehirn fragen, Antwort streamen, Gedächtnis-Vorschlag erkennen, Plan und Quiz an die Antwort hängen, Chat und Notiz speichern, Protokoll schreiben.

- `interact()` in `core.ts`: alles, was auf deine Eingabe wartet (Bestätigung, Plan-Freigabe, Quiz, Karteikarten), kommt nacheinander, nie gleichzeitig. Abbrechen heißt immer „nein“.
- `antworten.ts`: prüft Antworten aus der Oberfläche, bevor sie in den Kern gehen.

# Lernen (Stufe 3)

Alles liegt in Obsidian unter `Agent/Lernen/`.

- `karteikarten.ts`: Leitner-System. **INTERVALS** = Tage bis zur nächsten Abfrage je Stufe (0, 1, 3, 7, 14, 30).
  Format pro Karte: `- Frage :: Antwort <!--helios:stufe=2,faellig=2026-12-12-->`. Eigene Zeilen ohne Kommentar sind neue Karten.
- `lernen.ts`: Stapel lesen und schreiben (`Agent/Lernen/Karteikarten/<Stapel>.md`), Quiz-Ergebnisse (`Agent/Lernen/Quiz-Ergebnisse.md`)
- `werkzeuge.ts`: Werkzeuge `quiz_frage`, `karteikarten_anlegen`, `karteikarten_abfragen`

Quiz-, Lernplan- und Erklär-Modus-Regeln für den Prompt: `persoenlichkeit/personality.ts` (PROJECT_RULES, LEARN_MODE_RULES).

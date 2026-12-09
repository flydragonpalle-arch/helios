# Projekte (Stufe 3)

Jedes Projekt ist eine Notiz in Obsidian: `Agent/Projekte/<Name>/<Name>.md`. Ziel und Termin stehen in den Eigenschaften oben, die Aufgaben unter `## Aufgaben`. Alles andere in der Notiz bleibt unverändert.

- `projektdatei.ts`: Format der Projektnotiz lesen und ändern (Ziel, Termin, Aufgaben `- [ ] Text · fällig JJJJ-MM-TT`)
- `projekte.ts`: Zugriff auf den Projektordner (ProjectFiles), Daten für die Projektseite
- `werkzeuge.ts`: Werkzeuge `projekt_anzeigen`, `projekt_anlegen`, `projekt_ziel_setzen`, `aufgaben_hinzufuegen`, `aufgabe_erledigt` (alle Grün) und die Kurzfassung für den Prompt (projectBrief)

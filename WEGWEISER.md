# Wegweiser: Was will ich ändern, wo finde ich es?

Jeder Baustein von Helios liegt in einem eigenen Ordner. In jedem Ordner erklärt eine `README.md`, was darin steckt.
Nach einer Änderung startest du Helios mit `npm run dev` neu. Mit `npm test` prüfst du, ob noch alles funktioniert.

## Aussehen (Oberfläche, `src/renderer/src/`)

| Ich will … | Datei |
|---|---|
| Farben ändern (Orange, Gold, Zustandsfarben) | `aussehen/farben.css` |
| Schriften tauschen | `aussehen/schriften.ts` und die CSS-Datei des Bereichs |
| Animationen, Tempo der Stufen Ruhig bis Maximal | `aussehen/animationen.css` |
| Knöpfe, Eingabefelder, Grundschrift | `aussehen/grundlagen.css` |
| Avatar (Kern, Ringe, Partikel) | `avatar/Avatar.tsx`, `avatar/avatar.css` |
| Texte unter dem Avatar („bereit“, „denkt nach“ …) | `avatar/Avatar.tsx` (STATE_LABEL) |
| Obere Leiste (Gehirn-Schalter, Abo-Anzeige) | `leisten/TopBar.tsx`, `leisten/leisten.css` |
| Linke Leiste (Projekte, Lernen, Verlauf, Werkzeuge) | `leisten/Sidebar.tsx`, `leisten/leisten.css` |
| Rechte Leiste (Protokoll, Gedächtnis) | `leisten/RightPanel.tsx`, `leisten/leisten.css` |
| Chat-Darstellung, [+]/[++], Eingabezeile | `chat/ChatView.tsx`, `chat/chat.css` |
| Werkzeugzeilen und rote Bestätigungsbox | `chat/ChatView.tsx` (Steps, ToolConfirmBox), `chat/chat.css` |
| Plan-Checkliste und Plan-Freigabe | `planung/PlanBox.tsx`, `planung/planung.css` |
| Quiz-Box und Karteikarten | `lernen/Quiz.tsx`, `lernen/Karteikarten.tsx`, `lernen/lernen.css` |
| Projektseite (Ziel, Aufgaben, Notizen) | `projekte/ProjectView.tsx`, `projekte/projekte.css` |
| Tastenkürzel der Boxen (j/n, a–d, Leertaste) | `hilfen/tasten.ts` und die jeweilige Box |
| Wie Antworten formatiert werden (fett, Listen, [sicher]) | `chat/richText.tsx` |
| Einstellungen-Fenster | `einstellungen/SettingsView.tsx`, `einstellungen/SettingsParts.tsx` |
| Google-Bereich und Einrichtungs-Anleitung | `einstellungen/GoogleSection.tsx` |
| Mail-Vorschau mit [j] senden / [e] Entwurf / [n] nein | `chat/ChatView.tsx` (ToolConfirmBox, choices) |
| Einrichtungsassistent beim ersten Start | `einstellungen/SetupView.tsx` |
| Seite „Über Helios“: Texte | `ueber-helios/texte.ts` |
| Seite „Über Helios“: Aussehen | `ueber-helios/AboutView.tsx`, `ueber-helios/ueber-helios.css` |
| Wie alles zusammengesetzt wird | `App.tsx` |

## Verhalten (Hauptprozess, `src/main/`)

| Ich will … | Datei |
|---|---|
| Persönlichkeit, Tabus, Antwortlänge | In Obsidian: `Agent/Helios/Regeln.md` (wirkt sofort). Vorlage für neue Vaults: `persoenlichkeit/personality.ts` (DEFAULT_RULES) |
| Feste Regeln (Format, Sicherheit, Gedächtnis-Vorschläge) | `persoenlichkeit/personality.ts` (SYSTEM_RULES) |
| Was Helios bei jeder Nachricht mitbekommt (Datum, Projekt, Gedächtnis) | `persoenlichkeit/prompt.ts` |
| Claude Code anbinden, Fehlermeldungen dazu | `gehirn/claudeCode.ts` |
| Gemini anbinden, Standardmodell | `gehirn/gemini.ts` |
| Ein neues Gehirn hinzufügen | `gehirn/types.ts` (Schnittstelle), dann `index.ts` |
| Gedächtnis: was als sensibel gilt, Format der Einträge | `gedaechtnis/memory.ts` |
| Gedächtnis-Vorschläge `<merken>` | `gedaechtnis/markers.ts` |
| Obsidian: Ordner, Chat-Notizen, Protokoll | `obsidian/vault.ts` |
| Ablauf einer Chat-Runde (senden, antworten, speichern) | `kern/core.ts` |
| Standard-Einstellungen, Speicherort der Chats | `speicher/store.ts` |
| Gespeicherte Schlüssel (Gemini-API-Schlüssel) | `speicher/secrets.ts` |
| Fenstergröße, Verbindung Oberfläche ↔ Hauptprozess | `index.ts` |
| Werkzeuge: welche es gibt, neues hinzufügen | `werkzeuge/index.ts` |
| Was gesperrt ist, wann Helios nachfragt (Dateien) | `werkzeuge/dateien.ts` |
| Code und Terminal: Zeitlimits, Arbeitsordner | `werkzeuge/ausfuehren.ts` |
| Schrittgrenze (15, mit Nachfrage bis 60), Anzeige der Schritte | `werkzeuge/runner.ts` |
| Regeln für Werkzeuge im Prompt | `persoenlichkeit/personality.ts` (TOOL_RULES) |
| Ab wann ein Plan freigegeben werden muss (5 Schritte) | `planung/plan.ts` (PLAN_APPROVAL_STEPS) |
| Regeln für Planung, Lernpläne, Quiz, Karteikarten | `persoenlichkeit/personality.ts` (PLAN_RULES, PROJECT_RULES) |
| Verhalten im Erklär-Modus | `persoenlichkeit/personality.ts` (LEARN_MODE_RULES) |
| Format der Projektnotiz (Ziel, Termin, Aufgaben) | `projekte/projektdatei.ts` |
| Projekt-Werkzeuge | `projekte/werkzeuge.ts` |
| Karteikarten: Abstände des Leitner-Systems | `lernen/karteikarten.ts` (INTERVALS) |
| Quiz- und Karteikarten-Werkzeuge, Quiz-Ergebnisse | `lernen/werkzeuge.ts`, `lernen/lernen.ts` |
| Google-Anmeldung, Berechtigungen (Scopes), Abmelden | `google/verbindung.ts` (GOOGLE_SCOPES) |
| Google-Fehlermeldungen („API nicht aktiviert“ …) | `google/api.ts` (explain) |
| Mails suchen, lesen, senden | `google/gmail.ts` |
| Kalender: Zeitraum, Standarddauer, Anzeige | `google/kalender.ts`, `google/zeit.ts` |
| Drive lesen und anlegen (Ordner „Helios“) | `google/drive.ts` |
| YouTube-Suche | `google/youtube.ts` |
| Regeln für Google im Prompt | `persoenlichkeit/personality.ts` (GOOGLE_RULES) |
| Warten auf deine Eingabe (Bestätigung, Plan, Quiz, Karten) | `kern/core.ts` (interact) |

## Gemeinsam und Tests

| Ich will … | Datei |
|---|---|
| Datentypen (Einstellungen, Chat, Nachricht) | `src/shared/types.ts` |
| Neue Funktion für die Oberfläche freigeben | `src/preload/index.ts` und `src/main/index.ts` |
| Tests | `tests/core.test.ts`, `tests/werkzeuge.test.ts`, `tests/stufe3.test.ts` |
| Live-Test mit echtem Claude Code (kostet etwas Abo) | `HELIOS_LIVE=1 npx vitest run tests/live.test.ts` |

## Stufen

Jede fertige Stufe ist beschrieben in `docs/stufen/` und auf GitHub als eigener Zweig gespeichert (`stufe-1`, `stufe-2` …). Diese Zweige werden nach Abschluss nicht mehr verändert.
Zu einer Stufe zurückspringen, um sie anzusehen: `git checkout stufe-1` (zurück zum aktuellen Stand: `git checkout main`).

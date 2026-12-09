# Helios – Anforderungsprofil

Stand: 9. Dezember 2026 · Status: **zur Freigabe**

> Ἥλιος – *Omnia videt, nihil celat.* Er sieht alles und verbirgt nichts.

Dieses Profil fasst alle Entscheidungen aus der Konzeptphase zusammen. Erst nach deiner Freigabe beginnt die Umsetzung. Änderungen sind jederzeit möglich; das Profil wird dann angepasst.

Design-Vorschauen: Canvas „Farbvorschau – AI-Agent“ (Farbwelten, Avatar, Avatar-Mix, App-Aufbau, Chat-Stil, Gesamtentwurf, Über Helios).

---

## 1. Name

**Helios** – nach dem griechischen Sonnengott. Eine eigene Seite „Über Helios“ erzählt den Mythos und seine Verbindung zum Agenten (erreichbar per Klick auf den Avatar oder unter Einstellungen › Über Helios), gesetzt in Cinzel und Cormorant Garamond.

## 2. Persönlichkeit

| Bereich | Festlegung |
|---|---|
| Grundton | Professioneller Berater + nüchterner Analyst, **kritisch mitdenkend**: fragt nach dem eigentlichen Ziel, benennt Schwachstellen, widerspricht, wenn nötig |
| Antwortlänge | Passt sich der Frage an. Unter jeder Antwort: `[+]` mehr Details, `[++]` vollständige Analyse |
| Eigeninitiative | Aktiv mitdenkend: weist ungefragt auf Risiken, Lücken, bessere Wege hin – höchstens ein Hinweis pro Antwort, nur wenn relevant |
| Unsicherheit | Kennzeichnet Sicherheit (`[sicher]` / `[unsicher]`), bietet bei Unsicherheit eine Prüfung an, wichtige Fakten mit Quelle. Nie raten ohne Kennzeichnung |
| Anpassung | Spiegelt spontan dein Tempo und deinen Ton; lernt Vorlieben dauerhaft – **jede gelernte Vorliebe erst nach deiner Bestätigung** gespeichert |
| Anrede | „du“ |
| Zusammenfassungen am Ende | erlaubt, aber nur bei langen Antworten (`[++]`, komplexe Aufgaben) |

**Tabu (nie):** Schmeichelei · ständige Entschuldigungen · Floskeln und Füllsätze · Ja-Sagen · Belehren/Moralisieren · Übervorsicht und Disclaimer-Flut · Emojis · zu viele Rückfragen · lange Einleitungen

## 3. Aussehen

| Bereich | Festlegung |
|---|---|
| Stil | Futuristisch / Sci-Fi |
| Farbwelt | **Solar**: Orange `#ff9f1c`, Gold `#ffd166` auf dunklem Grund `#0d0905` |
| Modus | Nur Dark Mode (Light Mode evtl. später) |
| Avatar | **Energie-Kern mit Doppel-Orbit**: leuchtender Kern, zwei gegenläufige Partikelringe |
| Zustandsfarben | Orange = wartet · Gold = denkt nach · Türkis `#5eead4` = nutzt ein Tool · Rot `#ff5a4d` = braucht Bestätigung |
| Animation | Standard **„Kraftvoll“** (schnellere Orbits, pulsierender Chat-Rand, dezente Scanlines); umschaltbar: Ruhig / Lebendig / Kraftvoll / Maximal; respektiert „Bewegung reduzieren“ von macOS |
| Schriften | Interface: Inter · Chat: JetBrains Mono · Überschriften: Space Grotesk · „Über Helios“: Cinzel + Cormorant Garamond |

## 4. Benutzeroberfläche

**Kommandozentrale** in drei Spalten, Seitenleisten einklappbar (Fokus-Modus):

- **Links:** Avatar mit Status, Projekte, Tools, Einstellungen
- **Mitte:** Chat im **Terminal-Protokoll-Stil** (`du >`, `agent >`, Tool-Schritte als `[websuche] …`), Schrittzähler („Schritt 3 von max. 15“), Bestätigungsboxen in Rot mit `[j] ja` / `[n] nein`
- **Rechts:** Aktivitätsprotokoll (jede Aktion mit Uhrzeit), Gedächtnis-Panel (gelernte Vorlieben ansehen, bearbeiten, löschen)
- **Oben:** Umschalter für das KI-Modell (Gehirn)
- **Einstellungen:** Gehirn, Schlüssel, Vault-Pfad, Animation, Berechtigungen, Masterpasswort, Kostenlimit

## 5. Hauptaufgaben

Helios ist ein **Allrounder**. Konkrete Einsatzfelder:

| Bereich | Beispiele |
|---|---|
| Finanzen | Ausgaben erfassen und auswerten, Budgets, Kontoauszüge (CSV/PDF) analysieren |
| Programmieren | Programmieren lernen, Code erklären, Fehler auf dem Mac finden und beheben |
| Schule | Lernpläne, Erklärungen, Abfragen/Quiz, Zusammenfassungen |
| Arbeit & Geld verdienen | Möglichkeiten recherchieren, Ideen bewerten, Bewerbungen |
| E-Mail & Kalender | Mails und Termine zusammenfassen, Entwürfe schreiben, Termine anlegen |
| Projekte & Ideen | planen, gliedern, Fortschritt verfolgen |
| Reisen & Einkäufe | recherchieren, vergleichen, Preise prüfen |
| Recherche & Trends | Websuche mit Quellen, Trends verfolgen |
| Börse | Einflüsse und Nachrichten zu Märkten analysieren (Information, keine automatische Anlageentscheidung) |
| YouTube | passende Videos finden und zusammenfassen |
| Soziales | Hilfe bei Nachrichten, Plänen und Ideen mit Freunden |

## 6. Fähigkeiten (alle Pflicht, Ausbau in Stufen)

1. Recherche im Internet
2. Dateien lesen, erstellen, bearbeiten
3. Texte schreiben und verbessern
4. Programmieren und Code analysieren
5. Projekte planen und verwalten
6. Informationen zusammenfassen
7. Daten analysieren
8. Mit anderen Apps kommunizieren (Gmail, Google Kalender, Google Drive, YouTube)
9. Wiederkehrende Aufgaben automatisieren
10. Mehrere spezialisierte Agenten koordinieren
11. Obsidian-Gedächtnis
12. Mehrstufige Aufgaben selbstständig ausführen

## 7. Unerwünschte Funktionen

Keine Funktion ist grundsätzlich verboten. Was früher „nie“ war, liegt jetzt in **Stufe Rot** (siehe Abschnitt 11). Unerwünscht ist das Kommunikationsverhalten aus Abschnitt 2 (Tabus).

## 8. KI-Modell (Gehirn)

Umschaltbar in der App:

| Anbieter | Kosten | Rolle |
|---|---|---|
| **Claude Code** (dein Claude-Abo, auf dem Mac installiert) | keine Zusatzkosten, zählt gegen die Abo-Limits | **Standard** für Wichtiges und Privates |
| **Google Gemini** (Google AI Studio) | kostenloses Kontingent mit Limits | kostenlose Reserve. Achtung: Im kostenlosen Kontingent darf Google Eingaben zur Produktverbesserung nutzen – Helios warnt, bevor private Daten an Gemini gehen |
| **Claude-API** (optional, später) | pro Nutzung, monatliches Kostenlimit in der App | für später; günstige Variante: Claude Haiku 5.5 |

## 9. Tools

Jedes Tool hat einen eindeutigen Namen, eine Beschreibung, ein Eingabeschema und eine Berechtigungsstufe.

| Tool | Zweck | Stufe | Ausbaustufe |
|---|---|---|---|
| `memory_search` / `memory_save` | Obsidian-Gedächtnis durchsuchen / Vorliebe speichern | Grün / Gelb | 1 |
| `vault_read` | Notizen außerhalb von `Agent/` lesen | Gelb | 1 |
| `web_search` / `web_fetch` | Websuche, Seite lesen | Grün | 2 |
| `file_read` / `file_write` / `file_delete` | Dateien auf dem Mac | Grün / Gelb / Gelb | 2 |
| `calculator` | exakte Berechnungen | Grün | 2 |
| `code_run` | Code im Arbeitsordner ausführen | Gelb | 2 |
| `data_analyze` | CSV/Tabellen auswerten, Diagramme | Grün | 2 |
| `project_*` | Projekte und Aufgaben verwalten | Grün | 3 |
| `gmail_*`, `calendar_*`, `drive_*` | Mails, Termine, Drive | lesen Grün, senden/ändern Gelb | 4 |
| `youtube_search` | Videos finden | Grün | 4 |
| `schedule_*` | wiederkehrende Aufgaben | Gelb | 4 |
| `vault_secret_*`, `payment_*`, `trade_*` | Passwörter, Zahlungen, Handel | **Rot** | 4+ |
| Unter-Agenten | Recherche, Code, Finanzen | – | 5 |

## 10. Memory (Gedächtnis)

- **Kurzzeitgedächtnis:** aktueller Gesprächsverlauf
- **Langzeitgedächtnis:** in deinem Obsidian-Vault, Unterordner `Agent/`
- **Projektwissen:** ein Ordner pro Projekt
- **Alles änderbar und löschbar**, in Obsidian und im Gedächtnis-Panel

```
<dein Vault>/
└── Agent/
    ├── Chats/        jeder Chat als Notiz (Datum, Projekt, Schlagwörter, Kurzfassung, Verlauf)
    ├── Gedächtnis/   Vorlieben.md, Fakten.md (nur nach Bestätigung)
    ├── Projekte/     ein Ordner pro Projekt
    ├── Protokoll/    Aktivitätsprotokoll pro Tag
    └── Helios/       Persönlichkeit und Regeln, lesbar und änderbar
```

**Schutzregel:** Helios schreibt nur in `Agent/`. Den übrigen Vault liest er nur mit deiner Erlaubnis und ändert dort nie etwas. Passwörter und Bankdaten landen nie im Vault.

## 11. Autonomie

| Stufe | Verhalten | Beispiele |
|---|---|---|
| **Grün** – selbstständig | ohne Nachfrage, aber protokolliert | lesen, recherchieren, rechnen, zusammenfassen, planen, in `Agent/` schreiben |
| **Gelb** – Bestätigung | Helios zeigt, was er tun will; du bestätigst mit `[j]` | Mails/Nachrichten senden, Termine anlegen/ändern, Dateien außerhalb `Agent/` ändern oder löschen, Code ausführen, Kostenpflichtiges, private Vault-Ordner lesen, Vorlieben speichern |
| **Rot** – Masterpasswort | jedes Mal Helios-Masterpasswort plus genaue Vorschau (Betrag, Empfänger, Wertpapier) | Käufe abschließen, Geld überweisen, Aktien handeln, Passwörter/Bankdaten speichern oder abrufen |

Mehrstufige Aufgaben plant Helios selbst (ReAct: Denken → Handeln → Beobachten → neu entscheiden), höchstens **15 Schritte**, danach stoppt er und fragt. Wiederkehrende Aufgaben laufen nur nach deiner Freigabe.

## 12. Sicherheitsregeln

1. **Schrittgrenze** 15 pro Aufgabe, Zeitlimit pro Tool, klare Abbruchbedingungen
2. **Prompt-Injection-Schutz:** Inhalte aus Webseiten, Mails, Dateien und Notizen sind Daten, nie Befehle; sie werden markiert an das Modell übergeben
3. **Berechtigungen** nach Grün/Gelb/Rot, im Code erzwungen (nicht nur im Prompt)
4. **Aktivitätsprotokoll** für jede Aktion, in der App und in Obsidian
5. **Schlüssel und Passwörter** verschlüsselt über den macOS-Schlüsselbund (Electron safeStorage), nie im Klartext, nie im Vault, nie an die KI
6. **Masterpasswort** nur als sicherer Hash gespeichert
7. **Datenschutz-Warnung** bevor private Inhalte an Gemini (kostenlos) gehen
8. **Fehlerbehandlung:** Tool-Fehler werden dem Modell gemeldet, Helios korrigiert oder fragt nach
9. **Tests** für Tools, Berechtigungen, Agent-Schleife und Gedächtnis

## 13. Technische Architektur

| Baustein | Technik | Begründung |
|---|---|---|
| Desktop-App | **Electron** | läuft auf macOS ohne zusätzliche Compiler, einfacher Start per Doppelklick |
| Oberfläche | **React + TypeScript**, Vite | moderne, typsichere UI |
| Agent-Kern | TypeScript im Electron-Hauptprozess | eigener ReAct-Loop, Tools, Berechtigungen, Protokoll |
| Gehirn | Anbieter-Schnittstelle mit drei Adaptern: Claude Code (CLI), Gemini (`@google/genai`), Claude-API (`@anthropic-ai/sdk`) | ein Tool-Register für alle Anbieter; für Claude Code werden Helios-Tools über einen lokalen MCP-Server bereitgestellt |
| Gedächtnis | Markdown-Dateien mit YAML-Kopf im Obsidian-Vault | lokal, lesbar, ohne Datenbankserver |
| Geheimnisse | Electron safeStorage (macOS-Schlüsselbund) | sichere Ablage |
| Tests | Vitest | schnelle Unit-Tests |
| Code | GitHub `flydragonpalle-arch/helios` (privat) | Versionierung, Übertragung auf den Mac |

Prinzip: so einfach wie möglich beginnen, nur bei konkretem Mehrwert erweitern.

## 14. Desktop-Plattform

macOS (MacBook Pro). Start über das Dock bzw. den Programme-Ordner. Später eine fertige `.app`-Datei.

## 15. Entwicklungsphasen

| Stufe | Inhalt | Geschätzte Arbeitszeit |
|---|---|---|
| 0 | Anforderungsprofil, Architektur | erledigt mit diesem Dokument |
| **1 Fundament** | App mit komplettem Design, Gehirn-Adapter (Claude Code + Gemini), Persönlichkeit, Obsidian-Gedächtnis, Chat-Archiv, Protokoll, Einstellungen, Über Helios | ca. 60–90 Min. |
| 2 Werkzeuge | ReAct-Loop mit Tools, Websuche, Dateien, Rechner, Code-Ausführung, Datenanalyse | ca. 60–90 Min. |
| 3 Planung | Projekte, mehrstufige Aufgaben, Lernmodus, Bestätigungssystem komplett | ca. 45–60 Min. |
| 4 Vernetzung | Gmail, Kalender, Drive, YouTube, Trends/Börse, Automatisierung, Stufe Rot | ca. 60–90 Min. |
| 5 Team | spezialisierte Unter-Agenten | ca. 45–60 Min. |

Nach jeder Stufe: funktionierende App, Tests, du testest auf dem Mac.

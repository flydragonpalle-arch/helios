# Helios

Persönlicher KI-Agent als Desktop-App für macOS.

*Omnia videt, nihil celat.* Er sieht alles und verbirgt nichts.

- Anforderungsprofil: [docs/ANFORDERUNGSPROFIL.md](docs/ANFORDERUNGSPROFIL.md)
- Wegweiser, was wo steht: [WEGWEISER.md](WEGWEISER.md)
- Stufen: [docs/stufen/](docs/stufen/)
- Vorschau: [docs/vorschau/](docs/vorschau/)

## Stand: Stufe 8 (ganzer Vault, alte Chats importieren, Fotos/Audio/Video anhängen)

- Kommandozentrale mit Avatar, Projekten, Verlauf, Aktivitätsprotokoll und Gedächtnis
- Chat im Terminal-Stil mit [+] mehr Details und [++] vollständige Analyse
- Gehirn umschaltbar: Claude Code (dein Abo) oder Gemini (kostenlos, mit Freigabe pro Chat)
- Obsidian: Chats, Gedächtnis, Projekte und Protokoll unter `Agent/`, nichts außerhalb davon
- Werkzeuge: Websuche, Webseiten, Dateien, Rechner, Python/JavaScript, Terminal. Gelbes nur nach [j]; nach 15 Schritten fragt Helios, ob er weitermachen darf
- Planung: Checkliste im Chat, live abgehakt; große Pläne gibst du vorher frei
- Projekte: Projektseite mit Ziel, Termin, Aufgaben und Notizen, alles in Obsidian
- Lernmodus: Quiz, Karteikarten (Leitner), Lernpläne und Erklär-Modus
- Google: Gmail, Kalender, Drive und YouTube über dein eigenes Google-Projekt. Lesen geht direkt; Mails zeigt Helios vorher komplett: [j] senden, [e] als Entwurf, [n] nein
- Börse: Watchlist mit Kursen und Gründen, Musterdepot mit Spielgeld; für Plus500 rechnet Helios Order-Zettel durch (Margin, Stop-Loss, Risiko), du tippst sie selbst ein
- Automatisierung: wiederkehrende Aufgaben (z. B. Morgenbriefing), solange Helios offen ist; nur Grünes
- Stufe Rot: Masterpasswort für Tresor und echtes Geld, Code per E-Mail ab 500 €, Notfallschlüssel
- Mehrere Google-Konten (Privat, Schule …): Helios liest in allen, du sagst im Chat, welches gemeint ist; Antworten gehen vom richtigen Konto
- Team: Helios verteilt große Aufgaben an Spezialisten (Recherche, Code, Finanzen, Lernen + Schreiben), live sichtbar im Chat
- Was du noch selbst einrichten musst: [docs/ZUM-SCHLUSS.md](docs/ZUM-SCHLUSS.md)

## Starten (Mac)

Voraussetzungen: Node.js 20 oder neuer. Für Claude Code muss `claude` installiert und angemeldet sein.

```bash
npm install
```

```bash
npm run dev
```

Prüfen und bauen:

```bash
npm test
```

```bash
npm run typecheck
```

```bash
npm run dist:mac
```

## Aufbau

Jeder Baustein hat einen eigenen Ordner mit einer kurzen README. Die Übersicht steht in [WEGWEISER.md](WEGWEISER.md).

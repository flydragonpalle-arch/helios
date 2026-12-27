# Stufe 6: Neues Design (Chat, 3D-Kugel, Befehle)

Git-Zweig: `stufe-6` · Vorschau: `docs/vorschau/stufe6-*.png`

## Deine Wünsche

- Nur ein großes Chatfenster, keine Leisten links, rechts oder oben.
- Die Helios-Kugel in der Mitte, richtig 3D.
- Schwarz-weiß: alles schwarz, das Eingabefeld weiß umrandet. Farbe zeigt nur die Kugel.
- Alles Weitere über Befehle mit `/`, auf Englisch, mit Vorschlagsliste.
- Eine Ansicht fürs Handy.

## Was neu ist

| Bereich | Wie es funktioniert |
|---|---|
| 3D-Kugel | `avatar/Orb3D.tsx` (three.js): Kern mit eigenem Shader (Licht, Glanz, fließende Energie, Randleuchten), Gitterschale, drei Partikelringe. Ohne WebGL eine flache Ersatzkugel. |
| Farben der Kugel | weiß bereit · blau denkt · violett arbeitet · gelb wartet auf dich · grün fertig (kurz) · rot Fehler (kurz). Tempo folgt Zustand und `/animation`. |
| Leerer Chat | Kugel groß in der Mitte, darunter „Was steht an?“. Sobald Nachrichten da sind, wandert sie klein nach oben. |
| Befehle | `befehle/befehle.ts`. `/` öffnet die Liste, ↑↓ wählen, Tab ergänzt, Enter öffnet. Deutsche Wörter und Füllwörter gehen auch (`/einstellungen`, `/open settings`, `//search history`). |
| Fenster | `befehle/Overlays.tsx`: Verlauf, Seitenleiste, Gehirn, Animation, Abo, Hilfe; Börse, Automatisierung, Tresor und Projekt als ganze Seite. Esc schließt. |
| Handy | Unter 640 px Breite: kleinere Kugel, Befehlsliste in voller Breite, Seitenleiste über den ganzen Bildschirm. |

## Befehle

| Befehl | Öffnet |
|---|---|
| `/settings` | Einstellungen |
| `/history` | Verlauf: Chats durchsuchen, Projekt wechseln |
| `/panel` | Seitenleiste: Hintergrund-Aufgaben, Abo, Karten, Aktivität, Gedächtnis |
| `/ai` | Gehirn wählen (`/ai gemini` wechselt direkt) |
| `/usage` | Abo: wie viel übrig ist |
| `/help` | Erklärung und alle Befehle |
| `/new` | Neuer Chat |
| `/stocks`, `/auto`, `/vault`, `/projects` | Börse, Automatisierungen, Tresor, Projekt-Übersicht |
| `/learn`, `/explain`, `/obsidian` | Karteikarten, Erklär-Modus, Chat in Obsidian |
| `/animation`, `/lock`, `/about` | Animation, Stufe Rot sperren, Über Helios |

## Was gleich bleibt

Alle Werkzeuge, Bestätigungen ([j]/[n]), Stufe Rot, Tresor, Team und Börse funktionieren wie vorher. Stufe-Rot-Boxen bleiben rot (echtes Geld). Ist Stufe Rot offen, steht oben rechts „Rot offen · sperren“.

## Nächster Schritt

Helios im Handy-Browser: Helios läuft auf dem Mac, das Handy verbindet sich über Tailscale.

# Stufe 6b: Tempo

## Dein Wunsch

Helios soll wesentlich schneller antworten, auch wenn die Recherche dafür weniger gründlich ist.

## Was bremste (gemessen auf deinem Mac)

| Teil | Zeit |
|---|---|
| Claude Code starten | 0,1 s |
| Modell (Haiku, Sonnet, Opus) bei kurzer Antwort | 2–3 s, kaum Unterschied |
| eine eingebaute Claude-Websuche | etwa 6 s, danach 3–5 s Lesen der langen Treffer |
| Webseite über WebFetch | mehrere Sekunden (ein zweites Modell fasst zusammen) |

## Was neu ist

| Bereich | Wie es funktioniert |
|---|---|
| `schnellsuche` | Google-News-RSS (Schlagzeilen mit Datum und Quelle) und Wikipedia gleichzeitig, unter 1 s, kurze Treffer |
| `wetter` | Open-Meteo: jetzt und bis 7 Tage, unter 1 s |
| Tempo schnell (Standard) | Sonnet (außer du hast ein Modell eingetragen), Claude-Websuche nur als Reserve, Seiten liest Helios selbst, kein Plan/Team bei kleinen Fragen, knappe Antworten |
| Tempo gründlich | wie vorher: Abo-Standardmodell, volle Websuche und WebFetch; die schnellen Werkzeuge gibt es auch hier |
| `/speed` | Wählen; `/speed gründlich` oder `/speed schnell` wechselt direkt. Unter dem Eingabefeld steht, was gilt. |

## Messung (echtes Claude, `tests/tempo.live.test.ts`)

| Frage | schnell | gründlich |
|---|---|---|
| Wetter morgen in Hamburg | 3,3 s | 3,7 s |
| Was gibt es Neues bei Nvidia? | 7,1 s | 32,6 s |
| ETF in drei Sätzen | 2,3 s | 3,0 s |

Vorher brauchte die Wetterfrage mit der Claude-Websuche 10–12 s und fand keine Vorhersage.

## Grenzen

Im Tempo schnell kennt Helios bei Nachrichten oft nur Schlagzeilen, nicht den ganzen Artikel. Dann sagt Helios das und schlägt `/speed gründlich` vor.

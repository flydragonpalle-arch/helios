# Stufe 4b: Zentrale (Börse, Automatisierung, Stufe Rot)

Git-Zweig: `stufe-4b` · Vorschau: `docs/vorschau/stufe4b-boerse.png`, `stufe4b-order.png`, `stufe4b-auto.png`, `stufe4b-tresor.png`, `stufe4b-tresorseite.png`, `stufe4b-einst-rot.png`

## Ziel

Helios beobachtet Börsenwerte, handelt im Musterdepot, erledigt wiederkehrende Aufgaben selbst und schützt Heikles (Passwörter, Bankdaten, echtes Geld) mit einem Masterpasswort.

## Deine Entscheidungen

- Automatisierung läuft nur, solange Helios offen ist. Verpasste Läufe holt Helios beim nächsten Start einmal nach.
- Börse: Musterdepot mit Spielgeld (10.000 €) jetzt, echter Broker später. Welcher Broker, entscheidest du zum Schluss.
- Passwort je nach Fall:
  - Musterdepot: nur [j]
  - Tresor: Masterpasswort jedes Mal
  - Echte Orders: Masterpasswort, danach 5 Minuten offen. Ab 500 € zusätzlich ein 6-stelliger Code per E-Mail.
- Passwort vergessen: Code per E-Mail an dich selbst (Tresor bleibt erhalten) oder ausgedruckter Notfallschlüssel (24 Zeichen).
- Alles, was du selbst einrichten musst, steht gesammelt in `docs/ZUM-SCHLUSS.md`.

## Was neu ist

| Bereich | Wie es funktioniert |
|---|---|
| Zentrale | Neuer Bereich links: Börse, Automatisierung, Tresor. Oben rechts zeigt „Rot gesperrt“ oder „Rot offen m:ss“; ein Klick sperrt sofort. |
| Börse | Watchlist mit Kurs, Heute, 1 Monat und Verlauf (Yahoo Finance, verzögert, alles in Euro). „Lage analysieren“ fragt Helios nach den Gründen; das Ergebnis steht als „Was den Markt bewegt“ mit Quellen auf der Seite. |
| Musterdepot | Kaufen und verkaufen mit Spielgeld nach [j]. Startkapital 10.000 €, zurücksetzbar. Gespiegelt nach `Agent/Börse/Übersicht.md`. |
| Echtes Depot | Anschluss vorbereitet, noch kein Broker verbunden. Jede Order zeigt vorher Broker, Wertpapier, Stück, Limit und Betrag. |
| Automatisierung | „Jeden Werktag um 7 Uhr Morgenbriefing“: im Chat sagen oder auf der Seite anlegen. Ergebnis in `Agent/Automatisierung/<Name>/` und als Mitteilung von macOS. Höchstens 20. |
| Tresor | Passwörter und Bankdaten verschlüsselt. Die KI sieht nur Namen und Feldnamen, nie die Werte. Anzeigen nur in der roten Box; „kopieren“ leert die Zwischenablage nach 30 s. |
| Einstellungen › Stufe Rot | Masterpasswort festlegen (mind. 8 Zeichen, keine Allerweltspasswörter), ändern, vergessen. Beim Festlegen zeigt Helios einmal den Notfallschlüssel. |
| Google | Beim Verbinden fragt Google jetzt immer, welches Konto (für mehrere Chrome-Profile). |

## Sicherheit

- Masterpasswort: nie gespeichert, nur ein Prüfwert (scrypt). Der Tresor ist mit AES-256-GCM verschlüsselt.
- Der Tresor-Schlüssel ist dreifach verpackt: mit dem Passwort, mit dem Notfallschlüssel und im macOS-Schlüsselbund. Den Schlüsselbund-Teil braucht der Weg „Code per E-Mail“, damit der Tresor nach dem Zurücksetzen nicht verloren ist. Folge: Wer deinen entsperrten Mac **und** dein Gmail hat, kann das Passwort zurücksetzen. Ohne Gmail nicht.
- 5 Fehlversuche: 5 Minuten Sperre, danach länger.
- E-Mail-Code: 6 Ziffern, 10 Minuten gültig, höchstens 5 Versuche, nur im Speicher (gehasht).
- Gibst du ein Passwort im Chat ein, nimmt Helios es nicht an und verweist auf die rote Box.
- Automatisierungen dürfen nur Grünes: lesen, recherchieren, in `Agent/` schreiben. Nachfragen werden übersprungen und im Ergebnis vermerkt. Keine Mails, keine Termine, keine Orders, kein Tresor.
- Börsendaten sind verzögert. Helios gibt keine Anlageberatung.

## Tests

`tests/stufe4b.test.ts` (22 Tests, nichts geht ins Netz): Masterpasswort, Sperre nach Fehlversuchen, Zurücksetzen per Notfallschlüssel und E-Mail-Code, 5-Minuten-Fenster, Code ab 500 €, Tresor-Werkzeuge ohne Klartext, nachgebautes Yahoo, Musterdepot, echte Order mit nachgebautem Broker, Zeitplan, Nachholen, Automatisierung ohne Gelb/Rot.

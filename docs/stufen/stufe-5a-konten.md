# Stufe 5a: Mehrere Google-Konten

Git-Zweig: `stufe-5a` · Vorschau: `docs/vorschau/stufe5a-konten.png`, `stufe5a-mail.png`, `stufe5a-clientdatei.png`

## Ziel

Helios arbeitet mit mehreren Google-Konten gleichzeitig (z. B. Privat, Schule, Verein). Im Chat sagst du einfach, welches gemeint ist.

## Deine Entscheidung

Variante 3 „Alle, frei wählbar“: Alle Konten sind immer verfügbar, du wählst im Chat („schau in mein Schul-Postfach“).

## Was neu ist

| Bereich | Wie es funktioniert |
|---|---|
| Einstellungen › Google | Liste der Konten: Name (anklicken = umbenennen), Adresse, Standard, Trennen. „+ Weiteres Konto verbinden“ öffnet die Google-Anmeldung mit Kontoauswahl. Abgelaufene Konten sind markiert. |
| Lesen | Mails, Termine und Drive durchsucht Helios ohne Angabe in allen Konten. Ergebnisse sind nach Konto getrennt, Termine nach Zeit sortiert mit Kontoname. |
| Konto nennen | Jedes Google-Werkzeug hat den Parameter `konto` (Name oder Adresse, auch Teil davon: „schule“). |
| IDs | Bei mehreren Konten tragen IDs das Konto vorne (`k2/abc…`). So liest, beantwortet oder ändert Helios immer im richtigen Konto. |
| Antworten | gehen automatisch vom Konto, bei dem die Mail ankam. |
| Neues | Neue Mails, Termine und Drive-Dateien gehen ans Standardkonto, außer du nennst ein anderes. Die Bestätigungsbox zeigt bei mehreren Konten immer „Von:“ bzw. „Konto:“. |
| Fehler | Ist ein Konto abgelaufen oder gestört, liefern die anderen trotzdem Ergebnisse; Helios sagt, welches Konto fehlt. |
| Mit einem Konto | bleibt alles wie in Stufe 4a (keine Konto-Vorsätze, keine Überschriften). |
| Client-Datei | In der Google Console „JSON herunterladen“: Helios findet `client_secret_….json` im Download-Ordner (auch später, sobald Helios wieder im Vordergrund ist), liest Client-ID und Clientschlüssel direkt in den Schlüsselbund und legt die Datei danach in den Papierkorb. Alternativ „Datei wählen …“ oder von Hand eintragen. |
| Umstieg | Die Verbindung aus Stufe 4a wird beim Start automatisch das erste Konto (Standard). |

## Sicherheit

- Alle Konten nutzen dein eines Google-Projekt (eine Client-ID). Jedes Konto hat seinen eigenen Zugang im macOS-Schlüsselbund.
- Trennen widerruft den Zugang dieses Kontos auch bei Google.
- Wechselst du die Client-ID, werden alle Konten getrennt (die alten Zugänge gehören zum alten Projekt).
- Der E-Mail-Code von Stufe Rot geht an die Adresse des Standardkontos.
- Höchstens 8 Konten.
- Die Client-Datei liest nur der Hauptprozess. Die Oberfläche sieht nur Dateiname und Datum, der Schlüssel geht nie an die Oberfläche oder an die KI. Angenommen werden nur Desktop-Clients bis 20 KB.

## Dateien

`src/main/google/konten.ts` (Kontenliste, Auswahl, IDs), `clientdatei.ts` (Import der Client-Datei), `verbindung.ts` (Anmeldung + Zugang je Konto), Werkzeuge in `gmail.ts`, `kalender.ts`, `drive.ts`, `youtube.ts`, Oberfläche `einstellungen/GoogleSection.tsx`, Tests `tests/stufe5a.test.ts`.

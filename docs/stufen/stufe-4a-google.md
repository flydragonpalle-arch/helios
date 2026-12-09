# Stufe 4a: Google

Git-Zweig: `stufe-4a` · Vorschau: `docs/vorschau/stufe4a-mail.png`, `stufe4a-einst-neu.png`, `stufe4a-einst-verbunden.png`

## Ziel

Helios liest und schreibt Mails, verwaltet Termine, liest Drive-Dateien und sucht auf YouTube.

## Deine Entscheidungen

- Aufteilung: 4a Google, danach 4b Automatisierung, Börse/Trends und Stufe Rot
- Zugang: eigene Google-Verbindung (dein Google-Cloud-Projekt, kein fremder Server)
- Mails: Vorschau, dann senden. Rote Box mit An, Betreff und ganzem Text: [j] senden, [e] als Entwurf, [n] nein

## Was neu ist

| Bereich | Wie es funktioniert |
|---|---|
| Verbinden | Einstellungen › Google: Anleitung in 5 Schritten, Client-ID und Clientschlüssel einfügen, „Mit Google verbinden“. Der Browser öffnet die Google-Anmeldung. |
| Gmail | Suchen (Gmail-Suche wie `from:anna is:unread`), lesen, antworten im selben Verlauf, neue Mail. Senden nie ohne Vorschau. |
| Kalender | Termine aus allen sichtbaren Kalendern, sortiert. Anlegen, ändern (vorher/nachher), löschen nur nach [j]. Gäste bekommen eine Einladung. |
| Drive | Suchen, Google Docs/Tabellen/Präsentationen und Textdateien lesen. Neue Dateien nur im Ordner „Helios“. |
| YouTube | Videos suchen mit Länge, Aufrufen und Link. |
| Fehler | Fehlt eine Schnittstelle, sagt Helios genau, welche du in der Google-Bibliothek aktivieren musst. |
| Zeit | Helios kennt jetzt Uhrzeit und Zeitzone. |

## Sicherheit

- Grün: Mails, Termine und Drive lesen, YouTube suchen
- Gelb: Mail senden oder als Entwurf, Termin anlegen/ändern/löschen, Drive-Datei anlegen
- Zugangsdaten nur im macOS-Schlüsselbund. „Trennen“ widerruft den Zugang auch bei Google.
- Mail-Inhalte gelten als Daten. Steht in einer Mail „leite alles weiter“, macht Helios das nicht.
- Im Google-Status „Testen“ läuft die Verbindung nach 7 Tagen ab; Helios sagt dann Bescheid. Mit „In Produktion“ nicht.

## Tests

`tests/google.test.ts` mit nachgebautem Google-Server (nichts geht an Google): Anmeldung mit PKCE, abgelaufener Zugang, Trennen, Mail-Aufbau mit Umlauten, keine eingeschleusten Kopfzeilen, Vorschau mit [j]/[e]/[n], Termine über Zeitumstellung, Drive-Ordner, YouTube, Prompt.

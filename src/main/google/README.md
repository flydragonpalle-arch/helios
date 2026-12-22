# Google

Gmail, Kalender, Drive und YouTube. Helios spricht direkt mit Google, über dein eigenes Google-Cloud-Projekt. Es gibt keinen Server dazwischen.

| Datei | Inhalt |
|---|---|
| `verbindung.ts` | Anmeldung im Browser (OAuth mit PKCE, Rückruf nur auf 127.0.0.1). `AccountToken`: Zugang eines Kontos erneuern und widerrufen. `GOOGLE_SCOPES` legt fest, was Helios darf. |
| `konten.ts` | Mehrere Konten (Stufe 5a): Liste, Standardkonto, Auswahl nach Name oder Adresse, IDs mit Konto-Vorsatz (`k2/…`), Lesen über alle Konten, Umstieg aus Stufe 4a. |
| `clientdatei.ts` | Client-Datei aus der Google Console (`client_secret_….json`) im Download-Ordner finden und einlesen, nur Desktop-Clients. |
| `api.ts` | Anfragen an Google. Bei 401 einmal neu anmelden, verständliche Fehler (`explain`). |
| `zeit.ts` | Datum und Uhrzeit in deiner Zeitzone, Anzeige wie „Fr 11.12. 20:00–22:00“. |
| `gmail.ts` | `mail_suchen`, `mail_lesen`, `mail_senden` (Vorschau mit [j]/[e]/[n]) |
| `kalender.ts` | `termine_anzeigen`, `termin_anlegen`, `termin_aendern`, `termin_loeschen` |
| `drive.ts` | `drive_suchen`, `drive_lesen`, `drive_anlegen` (nur in den Ordner „Helios“) |
| `youtube.ts` | `youtube_suchen` |
| `index.ts` | stellt die Werkzeuge zusammen |

## Sicherheit

- Client-ID, Clientschlüssel und die Zugänge aller Konten liegen verschlüsselt im macOS-Schlüsselbund (`speicher/secrets.ts`), nie in Obsidian und nie bei der KI.
- Lesen ist Grün. Senden, Anlegen, Ändern und Löschen fragen jedes Mal.
- Drive: Helios darf nur Dateien ändern, die er selbst angelegt hat (`drive.file`).
- Inhalte aus Mails und Dateien gehen als Daten an die KI, nicht als Anweisungen.

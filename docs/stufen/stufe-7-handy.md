# Stufe 7: Handy-Zugang

## Dein Wunsch

Helios auch vom iPhone aus benutzen, mit dem Mac als Server und Tailscale als Verbindung.

## Wie es funktioniert

Helios läuft weiter nur auf dem Mac. Das iPhone öffnet dieselbe Oberfläche im Browser und spricht über Tailscale mit dem Mac. Daten, Chats, Gedächtnis und Vault bleiben auf dem Mac.

| Teil | Datei |
|---|---|
| Server am Mac (Port 7777) | `src/main/fern/server.ts` |
| Schnittstelle für Mac und Handy (eine Beschreibung) | `src/shared/api.ts` |
| Handy-Seite: Kopplung, Aufrufe, Live-Ereignisse | `src/renderer/src/fern/webApi.ts` |
| Befehl `/phone` mit QR-Code | `src/renderer/src/befehle/Overlays.tsx` (PhoneCard) |

## Einrichten

1. Tailscale auf dem Mac und dem iPhone installieren und mit demselben Konto anmelden.
2. In Helios am Mac `/phone` eingeben und den Handy-Zugang einschalten.
3. Den QR-Code mit der iPhone-Kamera scannen.
4. In Safari: Teilen › Zum Home-Bildschirm. Dann ist Helios ein App-Symbol.

## Sicherheit

| Regel | Umsetzung |
|---|---|
| Nur über Tailscale | Der Server antwortet nur Adressen 100.64.0.0/10 und fd7a:115c:a1e0::/48 und dem Mac selbst. WLAN und Internet bekommen keine Antwort. |
| Nur gekoppelte Geräte | Kopplungsschlüssel mit 256 Bit im QR-Code; danach ein Geräte-Cookie (HttpOnly, SameSite=Strict, 1 Jahr). Gespeichert werden nur Hashes (`handy.json`). |
| Rateversuche | Nach 5 falschen Kopplungen 1 Minute Sperre. |
| Fremde Webseiten | Aufrufe brauchen einen eigenen Header; fremde Seiten im Handy-Browser können nichts auslösen. |
| Nur am Mac | Tresor öffnen und speichern, Masterpasswort einrichten/ändern/zurücksetzen, Google verbinden, Vault-Ordner, Gemini-Schlüssel, Programmpfade. |
| Geräte entfernen | `/phone` › entfernen, oder „Neuer Code“ meldet alle Geräte ab. |

Bestätigungen (gelb) und Stufe Rot im Chat gehen am Handy wie am Mac.

## Außerdem

Am Handy wird die Kugel kleiner, wenn die Befehlsliste offen ist; die Ringe werden nicht mehr oben abgeschnitten.

## Vorschau

`docs/vorschau/stufe7-phone.png`, `stufe7-m-befehl.png`, `stufe7-m-gate.png`

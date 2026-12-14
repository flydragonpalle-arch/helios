# Stufe Rot

Masterpasswort, Tresor und die Freigabe für heikle Aktionen.

- `krypto.ts`: scrypt, AES-256-GCM, Notfallschlüssel, 6-stellige Codes
- `tresor.ts`: `RotStore` – Passwort festlegen/prüfen/ändern/zurücksetzen, 5-Minuten-Fenster, Sperre nach Fehlversuchen, Tresor-Einträge (`tresor.json` im App-Ordner, nicht im Obsidian-Vault)
- `emailcode.ts`: Code per Gmail an dich selbst (Orders ab 500 €, Passwort vergessen)
- `freigabe.ts`: `rotFreigabe` – die rote Box mit Passwort/Code; `RevealBox` gibt Werte nur über Einmal-Marken an die Oberfläche
- `werkzeuge.ts`: tresor_liste, tresor_zeigen, tresor_anlegen, tresor_loeschen (die KI sieht nie Werte)

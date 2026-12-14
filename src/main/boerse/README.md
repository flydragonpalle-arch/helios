# Börse

- `kurse.ts`: Kurse und Suche über Yahoo Finance (inoffiziell, verzögert), Umrechnung in Euro
- `depot.ts`: `BoerseStore` – Watchlist, Musterdepot (Spielgeld, Start 10.000 €), Marktlage; Datei `boerse.json`, Spiegel in `Agent/Börse/Übersicht.md`
- `broker.ts`: Schnittstelle für einen echten Broker (noch keiner verbunden)
- `werkzeuge.ts`: kurse_abfragen, wert_suchen, watchlist, depot_anzeigen, marktlage_speichern, musterdepot_order ([j]), echte_order (Stufe Rot)

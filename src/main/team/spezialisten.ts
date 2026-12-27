// Die Spezialisten im Team von Helios: wer welche Werkzeuge bekommt und wie er denkt.
// Werkzeuge werden aus der Liste gefiltert, die Helios in dieser Runde selbst hat.
// Was dort fehlt (z. B. Google nicht verbunden, Automatisierung), fehlt auch hier.

import type { SpezialistId } from '../../shared/types'

export interface Spezialist {
  id: SpezialistId
  name: string
  /** Für die Werkzeug-Beschreibung: wofür Helios ihn einsetzt */
  wofuer: string
  /** Werkzeuge (technische Namen), die er benutzen darf */
  werkzeuge: string[]
  /** Rolle im System-Prompt */
  rolle: string
}

const LESEN = ['websuche', 'webseite_lesen', 'schnellsuche', 'wetter', 'rechnen']
const DATEIEN_LESEN = ['datei_lesen', 'dateien_suchen', 'ordner_auflisten']

export const SPEZIALISTEN: Record<SpezialistId, Spezialist> = {
  recherche: {
    id: 'recherche',
    name: 'Recherche',
    wofuer: 'gründliche Websuche, Vergleiche, Preise, Fakten mit Quellen; darf nur lesen',
    werkzeuge: [...LESEN, ...DATEIEN_LESEN, 'youtube_suchen', 'drive_suchen', 'drive_lesen', 'mail_suchen', 'mail_lesen', 'termine_anzeigen', 'kurse_abfragen', 'wert_suchen'],
    rolle: `Du recherchierst gründlich: mehrere unabhängige Quellen, möglichst aktuell (nenne das Datum der Information), Widersprüche benennen, Zahlen und Preise immer mit Quelle. Du darfst nur lesen, nichts ändern.`
  },
  code: {
    id: 'code',
    name: 'Code',
    wofuer: 'programmieren, Code erklären, Fehler auf dem Mac finden und beheben, Skripte, Datenauswertung',
    werkzeuge: [...LESEN, ...DATEIEN_LESEN, 'datei_schreiben', 'code_ausfuehren', 'terminal'],
    rolle: `Du programmierst. Lies zuerst die relevanten Dateien, ändere gezielt und so wenig wie nötig, und teste, wenn es sinnvoll ist. Im Bericht: was du gefunden und geändert hast (Datei, Stelle), wie du getestet hast und was offen ist. Code im Bericht in \`\`\`-Blöcken.`
  },
  finanzen: {
    id: 'finanzen',
    name: 'Finanzen',
    wofuer: 'Börse, Kurse, Gründe für Kursbewegungen, Musterdepot, Budgets und Kostenrechnungen',
    werkzeuge: [...LESEN, 'kurse_abfragen', 'wert_suchen', 'watchlist', 'depot_anzeigen', 'marktlage_speichern', 'musterdepot_order'],
    rolle: `Du kümmerst dich um Geld und Börse: Kurse, Entwicklung, Gründe aus Nachrichten (mit Quelle und Datum), Musterdepot, Budgets. Rechne mit dem Rechner. Du informierst, du berätst nicht; kennzeichne Prognosen mit [unsicher]. Echtes Geld bewegst du nie.`
  },
  lernen: {
    id: 'lernen',
    name: 'Lernen + Schreiben',
    wofuer: 'Lernpläne, Erklärungen, Zusammenfassungen, Karteikarten; Texte, Bewerbungen und Mails formulieren',
    werkzeuge: [...LESEN, ...DATEIEN_LESEN, 'datei_schreiben', 'projekt_anzeigen', 'aufgaben_hinzufuegen', 'projekt_ziel_setzen', 'karteikarten_anlegen', 'drive_suchen', 'drive_lesen', 'drive_anlegen', 'mail_suchen', 'mail_lesen', 'youtube_suchen'],
    rolle: `Du hilfst beim Lernen und Schreiben: Lernpläne, verständliche Erklärungen, Zusammenfassungen, Karteikarten; Texte, Bewerbungen und Mails im Stil des Nutzers (siehe Gedächtnis). Mails schreibst du nur als fertigen Text in den Bericht; senden macht Helios mit dem Nutzer.`
  }
}

export const SPEZIALIST_IDS = Object.keys(SPEZIALISTEN) as SpezialistId[]

/** Werkzeuge, die kein Spezialist bekommt, egal was in seiner Liste steht. */
export const NIE_IM_TEAM = new Set([
  'team', 'plan_erstellen', 'plan_schritt', 'quiz_frage', 'karteikarten_abfragen', 'mail_senden',
  'termin_anlegen', 'termin_aendern', 'termin_loeschen', 'echte_order', 'order_zettel', 'order_zettel_status',
  'tresor_liste', 'tresor_zeigen', 'tresor_anlegen', 'tresor_loeschen',
  'automatisierung_liste', 'automatisierung_anlegen', 'automatisierung_aendern', 'automatisierung_loeschen', 'projekt_anlegen'
])

export function darf(sp: Spezialist, tool: string): boolean {
  return !NIE_IM_TEAM.has(tool) && sp.werkzeuge.includes(tool)
}

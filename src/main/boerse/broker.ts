// Anschlussstelle für einen echten Broker. Noch ist keiner verbunden:
// das richten wir am Ende zusammen ein (nur Broker mit offizieller Schnittstelle).

export interface BrokerOrder {
  aktion: 'kauf' | 'verkauf'
  symbol: string
  stueck: number
  /** Limit in Handelswährung; ohne Limit = Bestens */
  limit?: number
}

export interface Broker {
  /** z. B. „Interactive Brokers“ */
  name: string
  konto(): Promise<{ depot: string; cashEur: number }>
  order(o: BrokerOrder): Promise<{ id: string; status: string }>
}

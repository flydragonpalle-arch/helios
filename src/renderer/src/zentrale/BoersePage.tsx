import { useCallback, useEffect, useState } from 'react'
import type { BoerseData, Quote } from '../../../shared/types'
import { helios } from '../api'
import { cleanError } from '../hilfen/errors'
import { Seite, Sparkline, eur, pct, tone } from './Seite'

interface Props {
  busy: boolean
  /** Schickt eine Nachricht an Helios (z. B. „Lage analysieren“) */
  onAsk: (text: string) => void
}

/** Börse: Watchlist, Musterdepot (Spielgeld), Marktlage und echtes Depot. */
export function BoersePage({ busy, onAsk }: Props) {
  const [d, setD] = useState<BoerseData | null>(null)
  const [quotes, setQuotes] = useState<Map<string, Quote>>(new Map())
  const [stand, setStand] = useState('')
  const [add, setAdd] = useState('')
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)

  const loadQuotes = useCallback(async (data: BoerseData) => {
    const syms = [...new Set([...data.watchlist.map((w) => w.symbol), ...data.muster.positions.map((p) => p.symbol)])]
    if (!syms.length) return
    setLoading(true)
    try {
      const q = await helios().boerse.quotes(syms)
      setQuotes(new Map(q.map((x) => [x.symbol, x])))
      setStand(new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }))
      setErr(q.length < syms.length ? 'Einige Kurse sind gerade nicht verfügbar (kostenlose Quelle).' : '')
    } catch (e) {
      setErr(cleanError(e))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void helios().boerse.data().then((x) => { setD(x); void loadQuotes(x) })
    return helios().on('boerse:changed', (x) => { setD(x); void loadQuotes(x) })
  }, [loadQuotes])

  const watch = async (a: string[], r: string[]) => {
    try {
      setD(await helios().boerse.watch(a, r))
      setAdd('')
      setErr('')
    } catch (e) {
      setErr(cleanError(e))
    }
  }

  if (!d) return <Seite title="Börse" sub="lädt …"><span className="muted">…</span></Seite>
  const m = d.muster
  const valueOf = (sym: string, stueck: number, einstand: number) => stueck * (quotes.get(sym)?.priceEur ?? einstand)
  const total = m.cash + m.positions.reduce((s, p) => s + valueOf(p.symbol, p.stueck, p.einstand), 0)
  const since = ((total - m.start) / m.start) * 100

  return (
    <Seite
      title="Börse"
      sub="Watchlist und Depot in Obsidian unter Agent/Börse/ · Kurse verzögert, keine Anlageberatung"
      actions={
        <>
          <button className="ghost" onClick={() => void loadQuotes(d)} disabled={loading}>{loading ? 'lädt …' : 'aktualisieren'}</button>
          <button className="btn-yes" disabled={busy} onClick={() => onAsk('Was bewegt gerade den Markt? Analysiere die Lage für meine Watchlist und mein Musterdepot und speichere die wichtigsten Punkte.')}>
            Lage analysieren
          </button>
        </>
      }
    >
      {err && <div className="msg msg-error">[hinweis] {err}</div>}
      <div className="zt-grid">
        <section className="pbox">
          <h3>Watchlist <span className="badge">{stand ? `Stand ${stand}` : ''}</span></h3>
          {d.watchlist.length === 0 ? (
            <p className="muted">Noch leer. Füge unten einen Wert hinzu oder sag Helios z. B. „Setz Apple und den MSCI World auf meine Watchlist“.</p>
          ) : (
            <table className="zt-table">
              <thead><tr><th>Wert</th><th>Kurs</th><th>Heute</th><th>1 Monat</th><th>Verlauf</th><th /></tr></thead>
              <tbody>
                {d.watchlist.map((w) => {
                  const q = quotes.get(w.symbol)
                  return (
                    <tr key={w.symbol}>
                      <td>{w.name} <span className="badge">{w.symbol}</span></td>
                      <td className="mono">{q ? eur(q.priceEur) : '–'}</td>
                      <td className={`mono ${q ? tone(q.changePct) : ''}`}>{q ? pct(q.changePct) : ''}</td>
                      <td className={`mono ${q ? tone(q.monthPct) : ''}`}>{q ? pct(q.monthPct) : ''}</td>
                      <td>{q && <Sparkline values={q.spark} />}</td>
                      <td><button className="mini" title="Von der Watchlist nehmen" onClick={() => void watch([], [w.symbol])}>×</button></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
          <form className="add-task" onSubmit={(e) => { e.preventDefault(); if (add.trim()) void watch([add.trim()], []) }}>
            <input value={add} onChange={(e) => setAdd(e.target.value)} placeholder="Wert hinzufügen: Name oder Symbol, z. B. Siemens, AAPL, BTC-EUR" />
            <button className="mini" type="submit">+ Wert</button>
          </form>
        </section>

        <section className="pbox">
          <h3>Musterdepot <span className="tag spiel">SPIELGELD</span></h3>
          <div className="zt-kv">
            <div><span>Gesamtwert</span><b className="big mono">{eur(total)}</b></div>
            <div><span>seit Start</span><b className={`big mono ${tone(since)}`}>{pct(since)}</b></div>
          </div>
          <table className="zt-table">
            <thead><tr><th>Position</th><th>Stück</th><th>Wert</th><th>+/−</th></tr></thead>
            <tbody>
              {m.positions.map((p) => {
                const q = quotes.get(p.symbol)
                const v = valueOf(p.symbol, p.stueck, p.einstand)
                const g = q ? ((q.priceEur - p.einstand) / p.einstand) * 100 : 0
                return (
                  <tr key={p.symbol}>
                    <td>{p.name}</td>
                    <td className="mono">{p.stueck.toLocaleString('de-DE')}</td>
                    <td className="mono">{eur(v)}</td>
                    <td className={`mono ${tone(g)}`}>{q ? pct(g) : ''}</td>
                  </tr>
                )
              })}
              <tr><td>Bargeld</td><td /><td className="mono">{eur(m.cash)}</td><td /></tr>
            </tbody>
          </table>
          <p className="muted small">
            {m.orders[0] ? `Letzte Order: ${m.orders[0].aktion === 'kauf' ? 'Kauf' : 'Verkauf'} ${m.orders[0].stueck} ${m.orders[0].name} am ${new Date(m.orders[0].zeit).toLocaleDateString('de-DE')} · ` : 'Sag Helios z. B. „Kauf 5 SAP im Musterdepot“ · '}
            [j] reicht, kein Passwort
          </p>
          <button className="link-btn small" onClick={() => { if (confirm('Musterdepot zurücksetzen? Alle Positionen und Orders werden gelöscht, du startest wieder mit 10.000 € Spielgeld.')) void helios().boerse.resetMuster().then(setD) }}>
            Musterdepot zurücksetzen
          </button>
        </section>

        <section className="pbox">
          <h3>Was den Markt bewegt <span className="badge">{d.marktlage ? `${new Date(d.marktlage.zeit).toLocaleDateString('de-DE')} · ${d.marktlage.quellen.length} Quellen` : ''}</span></h3>
          {d.marktlage ? (
            <ul className="zt-news">
              {d.marktlage.punkte.map((p, i) => <li key={i}><b>{p.titel}:</b> {p.text}</li>)}
            </ul>
          ) : (
            <p className="muted">Noch keine Analyse. Klick oben auf „Lage analysieren“.</p>
          )}
          {d.marktlage && d.marktlage.quellen.length > 0 && (
            <div className="zt-sources">
              {d.marktlage.quellen.map((q) => <button key={q} className="link-btn small" onClick={() => void helios().openExternal(q)}>{new URL(q).hostname.replace(/^www\./, '')} ↗</button>)}
            </div>
          )}
        </section>

        <section className="pbox zt-wide">
          <h3>Plus500 · Order-Zettel <span className="tag echt">ECHTES GELD</span></h3>
          <p className="muted small">Plus500 hat keine Schnittstelle und verbietet automatisches Handeln. Helios rechnet deine Order durch (Menge, Margin, Stop-Loss, Take-Profit), du tippst sie selbst in Plus500 ein. Sag z. B. „Zettel: Kauf Nvidia für 200 € Einsatz, Hebel 5, Stop bei 120 €“.</p>
          {(d.zettel ?? []).length ? (
            <table className="zt-table zt-zettel">
              <thead><tr><th>Order</th><th>Kurs</th><th>Hebel</th><th>Stop / Ziel</th><th>Margin</th><th>Risiko</th><th></th></tr></thead>
              <tbody>
                {(d.zettel ?? []).slice(0, 8).map((z) => (
                  <tr key={z.id} className={z.status}>
                    <td>{z.aktion === 'kauf' ? 'Kauf' : 'Verkauf'} {z.menge.toLocaleString('de-DE')} {z.name}<span className="zt-date">{new Date(z.zeit).toLocaleDateString('de-DE')}</span></td>
                    <td>{eur(z.kurs)}</td>
                    <td>1:{z.hebel}</td>
                    <td>{z.stopLoss !== null ? eur(z.stopLoss) : <span className="dn">kein SL</span>} / {z.takeProfit !== null ? eur(z.takeProfit) : '–'}</td>
                    <td>{eur(z.margin)}</td>
                    <td className="dn">{z.risiko !== null ? `−${eur(z.risiko)}` : 'offen'}</td>
                    <td>
                      {z.status === 'offen' ? (
                        <span className="zt-zettel-btns">
                          <button className="mini" onClick={() => void helios().boerse.zettelStatus(z.id, 'ausgefuehrt').then(setD)}>eingetippt</button>
                          <button className="mini" onClick={() => void helios().boerse.zettelStatus(z.id, 'verworfen').then(setD)}>verwerfen</button>
                        </span>
                      ) : (
                        <span className="muted small">{z.status === 'ausgefuehrt' ? '✓ eingetippt' : 'verworfen'}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="muted">Noch keine Order-Zettel.</p>
          )}
          <div className="row">
            <button className="ghost" onClick={() => void helios().boerse.openPlus500()}>Plus500 öffnen ↗</button>
            <span className="muted small">CFDs mit Hebel: Du kannst schnell viel verlieren. Information, keine Anlageberatung.</span>
          </div>
        </section>
      </div>
    </Seite>
  )
}

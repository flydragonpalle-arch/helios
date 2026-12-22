// Börsen-Werkzeuge: Kurse, Watchlist, Musterdepot (Gelb), echte Order (Rot), Marktlage.

import type { BoerseData, Quote } from '../../shared/types'
import { list, num, str, ToolDenied, type ToolContext, type ToolDef } from '../werkzeuge/types'
import { rotFreigabe, type RotDeps } from '../rot/freigabe'
import type { Broker } from './broker'
import { berechneZettel, zettelText } from './zettel'
import { DepotError, type BoerseStore } from './depot'
import { eur, QuoteError, signedPct, type QuoteSource } from './kurse'

export interface BoerseDeps {
  quotes: QuoteSource
  store: BoerseStore
  broker: () => Broker | null
  rot: RotDeps
  changed(d: BoerseData): void
  /** Stufe 5b: öffnet Plus500 im Browser */
  openPlus500?: () => Promise<void>
  now?: () => Date
}

function strings(v: unknown): string[] {
  if (Array.isArray(v)) return v.map(String).map((s) => s.trim()).filter(Boolean)
  if (typeof v === 'string') return v.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean)
  return []
}

export function quoteLine(q: Quote): string {
  const cur = q.currency !== 'EUR' ? ` (${q.price.toLocaleString('de-DE')} ${q.currency})` : ''
  return `${q.name} [${q.symbol}]: ${eur(q.priceEur)}${cur} · heute ${signedPct(q.changePct)} · 1 Monat ${signedPct(q.monthPct)} · Stand ${q.time.slice(0, 16).replace('T', ' ')} UTC`
}

const AKTION = { type: 'string' as const, enum: ['kauf', 'verkauf'] }

export function boerseTools(d: BoerseDeps, opts: { auto: boolean }): ToolDef[] {
  const changed = () => d.changed(d.store.data())

  const tools: ToolDef[] = [
    {
      name: 'kurse_abfragen',
      short: 'kurse',
      description: 'Aktuelle Kurse (verzögert) in Euro mit Änderung heute und über einen Monat. Werte als Symbol (AAPL, SAP.DE, BTC-EUR, ^GDAXI) oder Name.',
      parameters: { type: 'object', properties: { werte: { type: 'array', items: { type: 'string' }, description: 'Symbole oder Namen; leer = Watchlist' } }, required: [] },
      label: (a) => strings(a.werte).join(', ') || 'Watchlist',
      async run(args) {
        let werte = strings(args.werte).slice(0, 15)
        if (!werte.length) werte = d.store.data().watchlist.map((w) => w.symbol)
        if (!werte.length) return 'Die Watchlist ist leer. Nenne Werte oder füge sie mit watchlist hinzu.'
        const out: string[] = []
        for (const w of werte) {
          try {
            out.push(`- ${quoteLine(await d.quotes.resolve(w))}`)
          } catch (e) {
            if (e instanceof QuoteError && /erreichbar|antwortet/.test(e.message)) throw e
            out.push(`- ${w}: ${e instanceof Error ? e.message : e}`)
          }
        }
        return `${out.join('\n')}\n(Kurse verzögert, Quelle Yahoo Finance)`
      }
    },
    {
      name: 'wert_suchen',
      short: 'wert_suchen',
      description: 'Sucht das Börsen-Symbol zu einem Namen, z. B. „Siemens“ oder „MSCI World ETF“.',
      parameters: { type: 'object', properties: { suche: { type: 'string' } }, required: ['suche'] },
      label: (a) => String(a.suche ?? ''),
      async run(args) {
        const hits = await d.quotes.search(str(args, 'suche'))
        return hits.length ? hits.map((h) => `- ${h.name} [${h.symbol}] · ${h.boerse} · ${h.art}`).join('\n') : 'Nichts gefunden.'
      }
    },
    {
      name: 'watchlist',
      short: 'watchlist',
      description: 'Werte zur Watchlist hinzufügen oder entfernen. Ohne Angaben: zeigt die Watchlist.',
      parameters: {
        type: 'object',
        properties: {
          hinzufuegen: { type: 'array', items: { type: 'string' }, description: 'Symbole oder Namen' },
          entfernen: { type: 'array', items: { type: 'string' }, description: 'Symbole oder Namen' }
        },
        required: []
      },
      label: (a) => [...strings(a.hinzufuegen).map((x) => `+${x}`), ...strings(a.entfernen).map((x) => `−${x}`)].join(' ') || 'anzeigen',
      async run(args) {
        const add: { symbol: string; name: string }[] = []
        const fails: string[] = []
        for (const w of strings(args.hinzufuegen).slice(0, 10)) {
          try {
            const q = await d.quotes.resolve(w)
            add.push({ symbol: q.symbol, name: q.name })
          } catch (e) {
            fails.push(`${w}: ${e instanceof Error ? e.message : e}`)
          }
        }
        const rm = strings(args.entfernen)
        const data = add.length || rm.length ? await d.store.watch(add, rm) : d.store.data()
        if (add.length || rm.length) changed()
        const l = data.watchlist.map((w) => `- ${w.name} [${w.symbol}]`).join('\n') || '(leer)'
        return `Watchlist:\n${l}${fails.length ? `\nNicht gefunden: ${fails.join('; ')}` : ''}`
      }
    },
    {
      name: 'depot_anzeigen',
      short: 'depot',
      description: 'Zeigt das Musterdepot (Spielgeld) mit aktuellem Wert und, falls verbunden, das echte Depot.',
      parameters: { type: 'object', properties: {}, required: [] },
      label: () => 'Musterdepot',
      async run() {
        const m = d.store.data().muster
        let total = m.cash
        const lines: string[] = []
        for (const p of m.positions) {
          let kurs = p.einstand
          let note = ' (Kurs gerade nicht verfügbar, Einstand gezeigt)'
          try {
            kurs = (await d.quotes.quote(p.symbol)).priceEur
            note = ''
          } catch {
            /* Einstand zeigen */
          }
          const wert = p.stueck * kurs
          total += wert
          lines.push(`- ${p.name} [${p.symbol}]: ${p.stueck} Stück · ${eur(wert)} · ${signedPct(((kurs - p.einstand) / p.einstand) * 100)} seit Kauf${note}`)
        }
        const broker = d.broker()
        const offen = (d.store.data().zettel ?? []).filter((z) => z.status === 'offen')
        return [
          `Musterdepot (Spielgeld, Start ${eur(m.start)}): Gesamtwert ${eur(total)} · ${signedPct(((total - m.start) / m.start) * 100)} seit Start`,
          ...lines,
          `- Bargeld: ${eur(m.cash)}`,
          broker ? `Echtes Depot: ${broker.name} verbunden.` : 'Echtes Depot: Plus500, Orders über Order-Zettel (der Nutzer tippt sie selbst ein).',
          ...(offen.length ? [`Offene Order-Zettel: ${offen.map((z) => `${z.id} ${z.aktion} ${z.menge} ${z.name}`).join('; ')}`] : [])
        ].join('\n')
      }
    },
    {
      name: 'marktlage_speichern',
      short: 'marktlage',
      meta: false,
      description: 'Speichert deine Zusammenfassung „Was den Markt bewegt“ (3–6 Punkte mit Quellen) für die Börsen-Seite und Obsidian.',
      parameters: {
        type: 'object',
        properties: {
          punkte: { type: 'array', items: { type: 'object', properties: { titel: { type: 'string' }, text: { type: 'string' } }, required: ['titel', 'text'] } },
          quellen: { type: 'array', items: { type: 'string' }, description: 'Adressen der Quellen' }
        },
        required: ['punkte']
      },
      label: (a) => `${Array.isArray(a.punkte) ? a.punkte.length : '?'} Punkte`,
      async run(args) {
        const punkte = list(args, 'punkte').map((p) => ({ titel: String(p.titel ?? p.text ?? '').trim(), text: String(p.text ?? '').trim() })).filter((p) => p.titel)
        if (!punkte.length) throw new Error('Keine Punkte')
        await d.store.setMarktlage(punkte, strings(args.quellen))
        changed()
        return 'Marktlage gespeichert (Börsen-Seite und Agent/Börse/Übersicht.md).'
      }
    }
  ]

  if (opts.auto) return tools

  tools.push(
    {
      name: 'musterdepot_order',
      short: 'musterdepot',
      description: 'Kauft oder verkauft im Musterdepot (Spielgeld, kein echtes Geld) zum aktuellen Kurs. Der Nutzer bestätigt mit [j].',
      parameters: {
        type: 'object',
        properties: { aktion: AKTION, wert: { type: 'string', description: 'Symbol oder Name' }, stueck: { type: 'number' } },
        required: ['aktion', 'wert', 'stueck']
      },
      label: (a) => `${a.aktion === 'verkauf' ? 'Verkauf' : 'Kauf'} ${a.stueck ?? '?'} ${a.wert ?? ''}`,
      async run(args, ctx) {
        const aktion = args.aktion === 'verkauf' ? 'verkauf' : 'kauf'
        const stueck = num(args, 'stueck')!
        const q = await d.quotes.resolve(str(args, 'wert'))
        const m = d.store.data().muster
        const betrag = stueck * q.priceEur
        const cashAfter = aktion === 'kauf' ? m.cash - betrag : m.cash + betrag
        const choice = await ctx.choose({
          tool: 'musterdepot_order',
          title: `Musterdepot: ${aktion === 'kauf' ? 'Kauf' : 'Verkauf'} ${stueck} ${q.name}`,
          detail: `${aktion.toUpperCase()} ${stueck} ${q.name} [${q.symbol}] zu ${eur(q.priceEur)} = ${eur(betrag)}\nBargeld danach: ${eur(cashAfter)}`,
          note: 'Spielgeld, kein echtes Geld.',
          choices: [{ key: 'j', label: aktion === 'kauf' ? 'kaufen' : 'verkaufen', value: 'ja' }, { key: 'n', label: 'nein', value: 'nein' }]
        })
        if (choice !== 'ja') throw new ToolDenied('Vom Nutzer abgelehnt.')
        try {
          const o = await d.store.musterOrder(aktion, q, stueck)
          changed()
          ctx.log('info', `Musterdepot: ${aktion === 'kauf' ? 'Kauf' : 'Verkauf'} ${o.stueck} ${o.name} zu ${eur(o.kurs)}`)
          return `Ausgeführt (Musterdepot): ${aktion === 'kauf' ? 'Kauf' : 'Verkauf'} ${stueck} ${q.name} zu ${eur(q.priceEur)}. Bargeld jetzt ${eur(d.store.data().muster.cash)}.`
        } catch (e) {
          if (e instanceof DepotError) throw new Error(e.message)
          throw e
        }
      }
    },
    {
      name: 'echte_order',
      short: 'order',
      description:
        'Echte Order über den verbundenen Broker (echtes Geld, Stufe Rot: genaue Vorschau, Masterpasswort, ab 500 € Code per E-Mail). Nur wenn der Nutzer es ausdrücklich verlangt.',
      parameters: {
        type: 'object',
        properties: {
          aktion: AKTION,
          wert: { type: 'string' },
          stueck: { type: 'number' },
          limit: { type: 'number', description: 'Limit in Euro; ohne = bestens' }
        },
        required: ['aktion', 'wert', 'stueck']
      },
      label: (a) => `${a.aktion === 'verkauf' ? 'Verkauf' : 'Kauf'} ${a.stueck ?? '?'} ${a.wert ?? ''}`,
      async run(args, ctx: ToolContext) {
        const broker = d.broker()
        if (!broker) throw new ToolDenied('Kein Broker mit Schnittstelle verbunden. Für Plus500 nimm order_zettel: Helios rechnet die Order durch, der Nutzer tippt sie selbst ein.', true)
        const aktion = args.aktion === 'verkauf' ? 'verkauf' : 'kauf'
        const stueck = num(args, 'stueck')!
        if (!Number.isInteger(stueck) || stueck <= 0) throw new Error('Stückzahl muss eine ganze Zahl größer 0 sein')
        const limit = num(args, 'limit', false)
        const q = await d.quotes.resolve(str(args, 'wert'))
        const konto = await broker.konto()
        const kurs = limit ?? q.priceEur
        const betrag = stueck * kurs
        const detail = [
          `Broker:     ${broker.name} · Depot ${konto.depot}`,
          `Aktion:     ${aktion.toUpperCase()}`,
          `Wertpapier: ${q.name} · ${q.symbol}`,
          `Stück:      ${stueck}${limit ? `   Limit: ${eur(limit)}` : '   bestens (aktueller Kurs ' + eur(q.priceEur) + ')'}`,
          `Betrag:     ca. ${eur(betrag)} + Gebühren`,
          `Bargeld danach: ca. ${eur(aktion === 'kauf' ? konto.cashEur - betrag : konto.cashEur + betrag)}`
        ].join('\n')
        await rotFreigabe(ctx, d.rot, { tool: 'echte_order', art: 'echtgeld', betragEur: betrag, title: `echte Order: ${aktion === 'kauf' ? 'Kauf' : 'Verkauf'} ${stueck} ${q.name}`, detail, confirmLabel: 'Order senden', note: 'ECHTES GELD' })
        const r = await broker.order({ aktion, symbol: q.symbol, stueck, limit })
        ctx.log('confirm', `Echte Order gesendet (${broker.name}): ${aktion} ${stueck} ${q.name} · ${r.status}`)
        return `Order an ${broker.name} gesendet: ${aktion === 'kauf' ? 'Kauf' : 'Verkauf'} ${stueck} ${q.name}. Status: ${r.status} (Nr. ${r.id}).`
      }
    }
  )
  tools.push(
    {
      name: 'order_zettel',
      short: 'zettel',
      description:
        'Bereitet eine echte Order für Plus500 (CFD) vor: rechnet Menge, Positionswert, Margin, Verlust beim Stop-Loss und Gewinn beim Take-Profit durch. Helios sendet NICHTS: der Nutzer sieht den Zettel, Helios öffnet Plus500, der Nutzer tippt die Order selbst ein. Nur wenn der Nutzer eine echte Plus500-Order möchte. Menge oder Einsatz (Euro) angeben.',
      parameters: {
        type: 'object',
        properties: {
          aktion: { ...AKTION, description: 'kauf = auf steigende Kurse, verkauf = auf fallende Kurse' },
          wert: { type: 'string', description: 'Symbol oder Name' },
          menge: { type: 'number', description: 'Einheiten' },
          einsatz: { type: 'number', description: 'Sicherheitsleistung in Euro (statt menge)' },
          hebel: { type: 'number', description: 'Hebel, z. B. 5 für 1:5 (Standard 1)' },
          stop_loss: { type: 'number', description: 'Stop-Loss-Kurs in Euro' },
          take_profit: { type: 'number', description: 'Take-Profit-Kurs in Euro' },
          grund: { type: 'string', description: 'Kurz: warum diese Order (Worte des Nutzers)' }
        },
        required: ['aktion', 'wert']
      },
      label: (a) => `${a.aktion === 'verkauf' ? 'Verkauf' : 'Kauf'} ${a.menge ?? (a.einsatz ? `${a.einsatz} €` : '?')} ${a.wert ?? ''}`,
      async run(args, ctx) {
        const q = await d.quotes.resolve(str(args, 'wert'))
        let z
        try {
          z = berechneZettel(q, {
            aktion: args.aktion === 'verkauf' ? 'verkauf' : 'kauf',
            menge: num(args, 'menge', false),
            einsatz: num(args, 'einsatz', false),
            hebel: num(args, 'hebel', false),
            stopLoss: num(args, 'stop_loss', false),
            takeProfit: num(args, 'take_profit', false),
            grund: str(args, 'grund', false)
          }, (d.now ?? (() => new Date()))())
        } catch (e) {
          if (e instanceof DepotError) throw new Error(e.message)
          throw e
        }
        const choice = await ctx.choose({
          tool: 'order_zettel',
          title: `Order-Zettel Plus500: ${z.aktion === 'kauf' ? 'Kauf' : 'Verkauf'} ${z.menge} ${z.name}`,
          detail: zettelText(z),
          note: 'Helios sendet nichts. CFDs mit Hebel: Du kannst schnell viel verlieren. Information, keine Anlageberatung.',
          choices: [
            { key: 'j', label: 'merken + Plus500 öffnen', value: 'oeffnen' },
            { key: 'm', label: 'nur merken', value: 'merken' },
            { key: 'n', label: 'verwerfen', value: 'nein' }
          ]
        })
        if (choice !== 'oeffnen' && choice !== 'merken') throw new ToolDenied('Der Nutzer hat den Zettel verworfen.')
        await d.store.addZettel(z)
        changed()
        ctx.log('confirm', `Order-Zettel Plus500: ${z.aktion} ${z.menge} ${z.name} (nichts gesendet)`)
        let opened = false
        if (choice === 'oeffnen' && d.openPlus500) {
          await d.openPlus500().then(() => (opened = true), () => undefined)
        }
        return `Order-Zettel ${z.id} gemerkt${opened ? ', Plus500 ist im Browser geöffnet' : ''}. Der Nutzer tippt die Order selbst ein. Wenn er sagt, dass sie drin ist (oder sie verwirft), markiere es mit order_zettel_status.`
      }
    },
    {
      name: 'order_zettel_status',
      short: 'zettel',
      description: 'Markiert einen Order-Zettel als in Plus500 ausgeführt oder als verworfen, wenn der Nutzer das sagt. Ohne id: der neueste offene Zettel.',
      parameters: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          status: { type: 'string', enum: ['ausgefuehrt', 'verworfen'] },
          kurs: { type: 'number', description: 'Tatsächlicher Kurs in Plus500, falls genannt' }
        },
        required: ['status']
      },
      label: (a) => `${String(a.id ?? 'neuester')} → ${String(a.status ?? '')}`,
      async run(args, ctx) {
        const status = args.status === 'verworfen' ? 'verworfen' : 'ausgefuehrt'
        try {
          const z = await d.store.setZettelStatus(str(args, 'id', false) || undefined, status, num(args, 'kurs', false))
          changed()
          ctx.log('info', `Order-Zettel ${z.id}: ${status === 'ausgefuehrt' ? 'in Plus500 ausgeführt' : 'verworfen'}`)
          return `Zettel ${z.id} (${z.aktion} ${z.menge} ${z.name}) ist jetzt ${status === 'ausgefuehrt' ? 'ausgeführt' : 'verworfen'}.`
        } catch (e) {
          if (e instanceof DepotError) throw new Error(e.message)
          throw e
        }
      }
    }
  )
  return tools
}

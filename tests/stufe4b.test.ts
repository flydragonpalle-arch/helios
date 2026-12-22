import { NIE_IM_TEAM } from '../src/main/team/spezialisten'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Interaction, InteractionAnswer, Routine } from '../src/shared/types'
import { EmailCode, RevealBox, RotStore, rotFreigabe, tresorTools, parseFields, type RotDeps } from '../src/main/rot'
import { BoerseStore, QuoteSource, boerseTools, type Broker } from '../src/main/boerse'
import { AutoScheduler, AutoStore, isDue, parseTage, parseUhrzeit, tageText, lastSlot, autoTools } from '../src/main/automatisierung'
import { ToolRunner, type ToolContext } from '../src/main/werkzeuge'
import { HeliosCore } from '../src/main/kern/core'
import { autoExtension, boerseExtension, rotExtension } from '../src/main/kern/bausteine'
import { sanitizeAnswer } from '../src/main/kern/antworten'
import type { Provider } from '../src/main/gehirn/types'
import { ChatStore, SettingsStore } from '../src/main/speicher/store'
import { VaultService } from '../src/main/obsidian/vault'

const FAST = { N: 1 << 10, r: 8, p: 1 }
const keychain = { wrap: (b: Buffer) => `kc:${b.toString('base64')}`, unwrap: (s: string) => Buffer.from(s.slice(3), 'base64') }

let dir: string
beforeEach(async () => { dir = await mkdtemp(path.join(os.tmpdir(), 'helios4b-')) })
afterEach(async () => { await rm(dir, { recursive: true, force: true }) })

function clock(start = 1_800_000_000_000) {
  let t = start
  return { now: () => t, add: (ms: number) => { t += ms } }
}

/** Werkzeug-Umgebung, die Rot-Boxen mit vorgegebenen Antworten beantwortet. */
function ctxWith(answers: InteractionAnswer[], seen: unknown[] = [], choose: string | null = 'ja') {
  const ctx: ToolContext = {
    signal: new AbortController().signal, home: dir, vaultPath: null, workDir: dir, blockedDirs: [],
    confirm: async (r) => (seen.push(r), choose !== null),
    choose: async (r) => (seen.push(r), choose),
    interact: (async (req: unknown) => {
      seen.push(req)
      return answers.shift() ?? { kind: (req as { kind: string }).kind, ok: false }
    }) as ToolContext['interact'],
    log: () => {}
  }
  return ctx
}

async function rotSetup(c = clock()) {
  const store = new RotStore(path.join(dir, 'tresor.json'), keychain, c.now, FAST)
  await store.load()
  const mails: { to: string; subject: string; text: string }[] = []
  const code = new EmailCode({ address: () => 'ich@gmail.com', send: async (to, subject, text) => void mails.push({ to, subject, text }) }, c.now)
  const deps: RotDeps = { store, code, reveal: new RevealBox(), changed: () => {} }
  return { store, code, mails, deps, c }
}
const codeOf = (m: { text: string }) => m.text.match(/\d{6}/)![0]

describe('Stufe Rot: Masterpasswort und Tresor', () => {
  it('speichert nur einen Prüfwert, nie Passwort oder Werte', async () => {
    const { store } = await rotSetup()
    const rk = await store.setup('Sonnen-Aufgang-42')
    expect(rk).toMatch(/^[A-Z2-9]{6}(-[A-Z2-9]{6}){3}$/)
    await store.save({ name: 'WLAN Zuhause', fields: [{ key: 'f0', label: 'Passwort', secret: true, value: 'geheim-WLAN-77' }] }, 'Sonnen-Aufgang-42')
    const raw = await readFile(path.join(dir, 'tresor.json'), 'utf8')
    expect(raw).not.toContain('Sonnen-Aufgang-42')
    expect(raw).not.toContain('geheim-WLAN-77')
    expect(raw).toContain('WLAN Zuhause')
    expect(store.list()[0].fields[0]).toEqual({ key: 'f0', label: 'Passwort', secret: true })
    expect((await store.get(store.list()[0].id, 'Sonnen-Aufgang-42')).fields[0].value).toBe('geheim-WLAN-77')
    await expect(store.get(store.list()[0].id, 'falsch-falsch')).rejects.toThrow(/falsch/)
  })

  it('weist schwache Passwörter ab und sperrt nach 5 Fehlversuchen', async () => {
    const { store, c } = await rotSetup()
    await expect(store.setup('kurz')).rejects.toThrow(/8 Zeichen/)
    await expect(store.setup('passwort123')).rejects.toThrow(/erraten/)
    await store.setup('Richtig-Gutes-PW')
    for (let i = 0; i < 5; i++) expect(await store.verify('daneben-123')).toBe(false)
    expect(store.lockedFor()).toBeGreaterThan(200)
    await expect(store.verify('Richtig-Gutes-PW')).rejects.toThrow(/Fehlversuche/)
    c.add(5 * 60_000 + 1000)
    expect(await store.verify('Richtig-Gutes-PW')).toBe(true)
  })

  it('Passwort vergessen: Notfallschlüssel oder Schlüsselbund, der Tresor bleibt', async () => {
    const { store } = await rotSetup()
    const rk = await store.setup('Erstes-Passwort-1')
    await store.save({ name: 'Bank', fields: [{ key: 'f0', label: 'PIN', secret: true, value: '4711' }] }, 'Erstes-Passwort-1')
    await expect(store.resetWithRecoveryKey('AAAAAA-AAAAAA-AAAAAA-AAAAAA', 'Neues-Passwort-2')).rejects.toThrow(/Notfallschlüssel/)
    await store.resetWithRecoveryKey(rk.toLowerCase().replace(/-/g, ' '), 'Neues-Passwort-2')
    expect(await store.verify('Erstes-Passwort-1')).toBe(false)
    expect((await store.get(store.list()[0].id, 'Neues-Passwort-2')).fields[0].value).toBe('4711')
    await store.resetAfterEmailCode('Drittes-Passwort-3')
    expect((await store.get(store.list()[0].id, 'Drittes-Passwort-3')).fields[0].value).toBe('4711')
    // Notfallschlüssel gilt weiter
    await store.resetWithRecoveryKey(rk, 'Viertes-Passwort-4')
    expect(await store.verify('Viertes-Passwort-4')).toBe(true)
  })

  it('E-Mail-Code: einmal gültig, 10 Minuten, nur für den Zweck', async () => {
    const { code, mails, c } = await rotSetup()
    expect(await code.start('reset', 'Test')).toBe('ich…@gmail.com')
    const k = codeOf(mails[0])
    expect(mails[0].subject).toContain(k)
    expect(code.verify('order', k)).toBe(false)
    expect(code.verify('reset', '000000' === k ? '111111' : '000000')).toBe(false)
    expect(code.verify('reset', k)).toBe(true)
    expect(code.verify('reset', k)).toBe(false)
    await code.start('reset', 'Test')
    c.add(10 * 60_000 + 1)
    expect(code.verify('reset', codeOf(mails[1]))).toBe(false)
  })
})

describe('Stufe Rot: Freigabe', () => {
  it('ohne Masterpasswort gibt es keine Rot-Aktion', async () => {
    const { deps } = await rotSetup()
    await expect(rotFreigabe(ctxWith([]), deps, { tool: 't', title: 'x', detail: 'x', art: 'tresor', confirmLabel: 'ok' })).rejects.toThrow(/Masterpasswort/)
  })

  it('Tresor: jedes Mal Passwort; falsches Passwort fragt erneut, abgelehnt bricht ab', async () => {
    const { store, deps } = await rotSetup()
    await store.setup('Mein-Masterpasswort')
    const seen: Interaction[] = []
    const r = await rotFreigabe(ctxWith([{ kind: 'rot', ok: true, password: 'falsch-falsch' }, { kind: 'rot', ok: true, password: 'Mein-Masterpasswort' }], seen as unknown[]), deps,
      { tool: 't', title: 'Tresor', detail: 'x', art: 'tresor', confirmLabel: 'öffnen' })
    expect(r.password).toBe('Mein-Masterpasswort')
    expect(seen).toHaveLength(2)
    expect((seen[1] as { error?: string }).error).toMatch(/falsch \(2 Versuche/)
    expect(store.windowLeft()).toBe(0)
    await expect(rotFreigabe(ctxWith([{ kind: 'rot', ok: false }]), deps, { tool: 't', title: 'x', detail: 'x', art: 'tresor', confirmLabel: 'ok' })).rejects.toThrow(/abgelehnt/)
  })

  it('echtes Geld: Passwort gilt 5 Minuten, ab 500 € zusätzlich E-Mail-Code', async () => {
    const { store, deps, mails, c } = await rotSetup()
    await store.setup('Mein-Masterpasswort')
    const small = { tool: 'echte_order', title: 'Kauf', detail: 'x', art: 'echtgeld' as const, betragEur: 200, confirmLabel: 'senden' }
    const seen: { password: boolean; emailTo: string | null }[] = []
    await rotFreigabe(ctxWith([{ kind: 'rot', ok: true, password: 'Mein-Masterpasswort' }], seen), deps, small)
    expect(seen[0]).toMatchObject({ password: true, emailTo: null })
    expect(store.windowLeft()).toBe(300)
    await rotFreigabe(ctxWith([{ kind: 'rot', ok: true }], seen), deps, small)
    expect(seen[1].password).toBe(false)
    // ab 500 €: Code nötig, Passwort noch im Fenster nicht
    const big = { ...small, betragEur: 1200 }
    const ctx = ctxWith([], seen)
    ctx.interact = (async (req: unknown) => {
      seen.push(req as never)
      return { kind: 'rot', ok: true, code: codeOf(mails[mails.length - 1]) }
    }) as ToolContext['interact']
    await rotFreigabe(ctx, deps, big)
    expect(seen[2]).toMatchObject({ password: false, emailTo: 'ich…@gmail.com' })
    c.add(5 * 60_000 + 1)
    expect(store.windowLeft()).toBe(0)
  })

  it('ab 500 € ohne Google: abgelehnt', async () => {
    const { store, deps } = await rotSetup()
    await store.setup('Mein-Masterpasswort')
    deps.code = new EmailCode({ address: () => null, send: async () => {} })
    await expect(rotFreigabe(ctxWith([]), deps, { tool: 't', title: 'x', detail: 'x', art: 'echtgeld', betragEur: 900, confirmLabel: 'ok' })).rejects.toThrow(/Google/)
  })

  it('die Oberfläche kann nur erlaubte Felder schicken', () => {
    expect(sanitizeAnswer({ kind: 'rot', ok: true, password: 'x'.repeat(500), values: { f0: 'a', 'bad key!': 'b' }, extra: 1 }))
      .toEqual({ kind: 'rot', ok: true, password: 'x'.repeat(200), values: { f0: 'a' } })
    expect(sanitizeAnswer({ kind: 'tresor' })).toEqual({ kind: 'tresor', ok: true })
  })
})

describe('Tresor-Werkzeuge', () => {
  it('Anlegen: Werte kommen aus der Box, die KI sieht sie nie', async () => {
    const { store, deps } = await rotSetup()
    await store.setup('Mein-Masterpasswort')
    const seen: any[] = []
    const runner = new ToolRunner(tresorTools(deps), ctxWith([{ kind: 'rot', ok: true, password: 'Mein-Masterpasswort', values: { f0: 'ferdi', f1: 'N3tfl!x' } }], seen), () => {})
    const r = await runner.call('tresor_anlegen', { name: 'Netflix' })
    expect(seen[0].fields).toEqual([{ key: 'f0', label: 'Benutzer', secret: false }, { key: 'f1', label: 'Passwort', secret: true }])
    expect(r.text).toContain('Netflix')
    expect(r.text).not.toContain('N3tfl!x')
    expect((await runner.call('tresor_liste', {})).text).toBe('<daten quelle="werkzeug:tresor_liste">\n- Netflix (Benutzer, Passwort)\n</daten>')
  })

  it('Zeigen: geheime Werte nur über ein Token, danach weg', async () => {
    const { store, deps } = await rotSetup()
    await store.setup('Mein-Masterpasswort')
    await store.save({ name: 'WLAN Zuhause', fields: [{ key: 'f0', label: 'Name', secret: false, value: 'FRITZ!Box' }, { key: 'f1', label: 'Passwort', secret: true, value: 'w-l-a-n-99' }] }, 'Mein-Masterpasswort')
    const seen: any[] = []
    let tokenValue: string | null = null
    const ctx = ctxWith([{ kind: 'rot', ok: true, password: 'Mein-Masterpasswort' }], seen)
    const inner = ctx.interact
    ctx.interact = (async (req: any) => {
      if (req.kind === 'tresor') {
        seen.push(req)
        tokenValue = deps.reveal.get(req.fields[1].token)
        return { kind: 'tresor', ok: true }
      }
      return inner(req)
    }) as ToolContext['interact']
    const r = await new ToolRunner(tresorTools(deps), ctx, () => {}).call('tresor_zeigen', { name: 'wlan' })
    const box = seen.find((x) => x.kind === 'tresor')
    expect(box.fields[0]).toMatchObject({ label: 'Name', value: 'FRITZ!Box' })
    expect(box.fields[1].value).toBeUndefined()
    expect(tokenValue).toBe('w-l-a-n-99')
    expect(deps.reveal.get(box.fields[1].token)).toBeNull()
    expect(r.text).not.toContain('w-l-a-n-99')
    expect(r.text).toContain('Den Inhalt kennst du nicht')
  })

  it('Feldnamen: Geheimes wird erkannt', () => {
    expect(parseFields('IBAN, BIC, Kontoinhaber').map((f) => f.secret)).toEqual([true, false, false])
    expect(parseFields(['Benutzer', 'PIN']).map((f) => f.secret)).toEqual([false, true])
  })
})

function fakeYahoo() {
  const calls: string[] = []
  const chart = (symbol: string, currency: string, price: number, closes: number[]) => ({
    chart: { result: [{ meta: { symbol, currency, regularMarketPrice: price, regularMarketTime: 1_800_000_000, longName: `${symbol} Inc.` }, indicators: { quote: [{ close: closes }] } }] }
  })
  const fetchImpl = async (u: string) => {
    calls.push(u)
    const url = new URL(u)
    const json = (b: unknown) => new Response(JSON.stringify(b))
    if (url.pathname.endsWith('/USDEUR=X')) return json(chart('USDEUR=X', 'EUR', 0.9, [0.9]))
    if (url.pathname.endsWith('/GBPEUR=X')) return json(chart('GBPEUR=X', 'EUR', 1.2, [1.2]))
    if (url.pathname.endsWith('/NVDA')) return json(chart('NVDA', 'USD', 150, [100, 140, 152, 150]))
    if (url.pathname.endsWith('/SAP.DE')) return json(chart('SAP.DE', 'EUR', 240, [250, 238]))
    if (url.pathname.endsWith('/VOD.L')) return json(chart('VOD.L', 'GBp', 7000, [7000]))
    if (url.pathname.includes('/search')) return json({ quotes: [{ symbol: 'SAP', shortname: 'SAP SE', quoteType: 'EQUITY' }, { symbol: 'SAP.DE', longname: 'SAP SE', quoteType: 'EQUITY', exchDisp: 'XETRA' }] })
    return new Response('{}', { status: 404 })
  }
  return { calls, fetchImpl }
}

describe('Börse', () => {
  it('Kurse in Euro, Änderung heute und über einen Monat', async () => {
    const y = fakeYahoo()
    const q = new QuoteSource(y.fetchImpl)
    const n = await q.quote('nvda')
    expect(n).toMatchObject({ symbol: 'NVDA', currency: 'USD', price: 150, priceEur: 135, changePct: -1.32, monthPct: 50 })
    expect(n.spark).toEqual([90, 126, 136.8, 135])
    expect((await q.quote('VOD.L')).price).toBe(70)
    expect((await q.resolve('SAP')).symbol).toBe('SAP.DE')
    await q.quote('NVDA')
    expect(y.calls.filter((c) => c.includes('/NVDA'))).toHaveLength(1)
  })

  async function boerseSetup(choose: string | null = 'ja', broker: Broker | null = null) {
    const y = fakeYahoo()
    const store = new BoerseStore(path.join(dir, 'boerse.json'))
    await store.load()
    const { deps: rot, store: rs, mails } = await rotSetup()
    if (!rs.isSetUp()) await rs.setup('Mein-Masterpasswort')
    const seen: any[] = []
    const answers: InteractionAnswer[] = []
    const deps = { quotes: new QuoteSource(y.fetchImpl), store, broker: () => broker, rot, changed: () => {} }
    const runner = new ToolRunner(boerseTools(deps, { auto: false }), ctxWith(answers, seen, choose), () => {})
    return { store, runner, seen, answers, mails, deps }
  }

  it('Musterdepot: [j] kauft mit Spielgeld, zu wenig Geld oder Stück wird abgelehnt', async () => {
    const { store, runner, seen } = await boerseSetup()
    const r = await runner.call('musterdepot_order', { aktion: 'kauf', wert: 'NVDA', stueck: 10 })
    expect(seen[0].detail).toContain('KAUF 10 NVDA Inc. [NVDA] zu 135,00 € = 1.350 €')
    expect(r.text).toContain('Ausgeführt')
    expect(store.data().muster.cash).toBe(8650)
    expect((await runner.call('musterdepot_order', { aktion: 'kauf', wert: 'NVDA', stueck: 1000 })).text).toMatch(/Zu wenig Spielgeld/)
    expect((await runner.call('musterdepot_order', { aktion: 'verkauf', wert: 'NVDA', stueck: 11 })).text).toMatch(/nur 10 Stück/)
    await runner.call('musterdepot_order', { aktion: 'verkauf', wert: 'NVDA', stueck: 10 })
    expect(store.data().muster).toMatchObject({ cash: 10000, positions: [] })
    expect(store.markdown()).toContain('Verkauf 10 NVDA Inc.')
  })

  it('Stufe 5b: Order-Zettel Plus500 rechnet durch, öffnet Plus500 und sendet nichts', async () => {
    const { store, runner, seen, deps } = await boerseSetup('oeffnen')
    let opened = 0
    ;(deps as { openPlus500?: () => Promise<void> }).openPlus500 = async () => { opened++ }
    const r = await runner.call('order_zettel', { aktion: 'kauf', wert: 'NVDA', menge: 10, hebel: 5, stop_loss: 120, take_profit: 160, grund: 'Test' })
    expect(r.isError).toBeFalsy()
    expect(seen[0].detail).toContain('Menge:        10 Einheiten')
    expect(seen[0].detail).toContain('Hebel:        1:5')
    expect(seen[0].detail).toMatch(/Stop-Loss:\s+120,00 €\s+→ Verlust ca\. 150,00 €/)
    expect(seen[0].detail).toMatch(/Positionswert: 1\.350(,00)? € · Sicherheitsleistung \(Margin\) ca\. 270(,00)? € · Chance\/Risiko 1,7 : 1/)
    expect(seen[0].note).toMatch(/sendet nichts/)
    expect(opened).toBe(1)
    const z = store.data().zettel![0]
    expect(z).toMatchObject({ status: 'offen', menge: 10, margin: 270, risiko: 150, chance: 250 })
    expect(store.data().muster.cash).toBe(10000)
    expect(store.markdown()).toContain('## Order-Zettel Plus500')
    expect((await runner.call('order_zettel_status', { status: 'ausgefuehrt', kurs: 136 })).text).toContain('ausgeführt')
    expect(store.data().zettel![0]).toMatchObject({ status: 'ausgefuehrt', ausgefuehrtZu: 136 })
  })

  it('Stufe 5b: Order-Zettel prüft Stop-Loss, Einsatz und Hebel; [n] merkt nichts', async () => {
    const { store, runner } = await boerseSetup('merken')
    expect((await runner.call('order_zettel', { aktion: 'kauf', wert: 'NVDA', menge: 1, stop_loss: 140 })).text).toMatch(/falschen Seite/)
    expect((await runner.call('order_zettel', { aktion: 'verkauf', wert: 'NVDA', menge: 1, stop_loss: 130 })).text).toMatch(/falschen Seite/)
    expect((await runner.call('order_zettel', { aktion: 'kauf', wert: 'NVDA', menge: 1, hebel: 1000 })).text).toMatch(/Hebel/)
    expect((await runner.call('order_zettel', { aktion: 'kauf', wert: 'NVDA' })).text).toMatch(/Menge oder Einsatz/)
    await runner.call('order_zettel', { aktion: 'kauf', wert: 'NVDA', einsatz: 270, hebel: 5 })
    expect(store.data().zettel![0]).toMatchObject({ menge: 10, margin: 270, stopLoss: null })
    const no = await boerseSetup(null)
    const before = (no.store.data().zettel ?? []).length
    expect((await no.runner.call('order_zettel', { aktion: 'kauf', wert: 'NVDA', menge: 1 })).isError).toBe(true)
    expect((no.store.data().zettel ?? []).length).toBe(before)
  })

  it('Stufe 5b: Zettel nie in Automatisierungen oder im Team; echte_order verweist darauf', async () => {
    const { deps, runner } = await boerseSetup()
    expect(boerseTools(deps, { auto: true }).map((t) => t.name)).not.toContain('order_zettel')
    expect(NIE_IM_TEAM.has('order_zettel')).toBe(true)
    expect((await runner.call('echte_order', { aktion: 'kauf', wert: 'NVDA', stueck: 1 })).text).toMatch(/order_zettel/)
  })

  it('Musterdepot: [n] ändert nichts', async () => {
    const { store, runner } = await boerseSetup(null)
    expect((await runner.call('musterdepot_order', { aktion: 'kauf', wert: 'NVDA', stueck: 1 })).isError).toBe(true)
    expect(store.data().muster.cash).toBe(10000)
  })

  it('echte Order: ohne Broker gesperrt; mit Broker ab 500 € Passwort + Code', async () => {
    expect((await (await boerseSetup()).runner.call('echte_order', { aktion: 'kauf', wert: 'NVDA', stueck: 8 })).text).toMatch(/kein Broker/i)
    const orders: unknown[] = []
    const broker: Broker = { name: 'Testbroker', konto: async () => ({ depot: '…4471', cashEur: 5000 }), order: async (o) => (orders.push(o), { id: 'o1', status: 'angenommen' }) }
    const { runner, seen, answers, mails } = await boerseSetup('ja', broker)
    answers.push({ kind: 'rot', ok: true, password: 'Mein-Masterpasswort', code: 'später' })
    const ctxAnswer = answers[0] as { code?: string }
    // Code steht erst nach dem Versand fest: beim Fragen eintragen
    Object.defineProperty(ctxAnswer, 'code', { get: () => codeOf(mails[0]) })
    const r = await runner.call('echte_order', { aktion: 'kauf', wert: 'NVDA', stueck: 8, limit: 150 })
    expect(seen[0]).toMatchObject({ kind: 'rot', password: true, emailTo: 'ich…@gmail.com', confirmLabel: 'Order senden' })
    expect(seen[0].detail).toContain('Betrag:     ca. 1.200 €')
    expect(orders).toEqual([{ aktion: 'kauf', symbol: 'NVDA', stueck: 8, limit: 150 }])
    expect(r.text).toContain('angenommen')
  })

  it('in Automatisierungen: nur lesen, keine Orders', async () => {
    const { deps } = await boerseSetup()
    const names = boerseTools(deps, { auto: true }).map((t) => t.name)
    expect(names).toContain('kurse_abfragen')
    expect(names).not.toContain('musterdepot_order')
    expect(names).not.toContain('echte_order')
    expect(rotExtension(deps.rot).tools({ auto: true, projectId: 'x' })).toEqual([])
  })
})

describe('Automatisierung', () => {
  it('versteht Wochentage und Uhrzeiten', () => {
    expect(parseTage('Mo-Fr')).toEqual([1, 2, 3, 4, 5])
    expect(parseTage('täglich')).toEqual([1, 2, 3, 4, 5, 6, 7])
    expect(parseTage('Sa, So')).toEqual([6, 7])
    expect(parseTage(['Fr', 'mo'])).toEqual([1, 5])
    expect(parseTage('Fr-Mo')).toEqual([1, 5, 6, 7])
    expect(() => parseTage('irgendwann')).toThrow()
    expect(parseUhrzeit('7')).toBe('07:00')
    expect(parseUhrzeit('18.30 Uhr')).toBe('18:30')
    expect(() => parseUhrzeit('25:00')).toThrow()
    expect(tageText([1, 2, 3, 4, 5])).toBe('Mo–Fr')
  })

  it('fällig nach dem geplanten Zeitpunkt, Verpasstes einmal nachholen', () => {
    // Mo 14.12.2026
    const r = { aktiv: true, tage: [1, 2, 3, 4, 5], uhrzeit: '07:00', createdAt: new Date(2026, 11, 10, 12).toISOString(), lastRun: null } as Routine
    expect(lastSlot(r.tage, r.uhrzeit, new Date(2026, 11, 14, 6, 59))?.getDate()).toBe(11)
    expect(isDue(r, new Date(2026, 11, 10, 13))).toBe(false)
    expect(isDue(r, new Date(2026, 11, 11, 7, 0))).toBe(true)
    // Helios war übers Wochenende zu: Montag früh holt er Freitag nach (einmal)
    const ran = { ...r, lastRun: new Date(2026, 11, 10, 7, 1).toISOString() }
    expect(isDue(ran, new Date(2026, 11, 14, 6))).toBe(true)
    expect(isDue({ ...ran, lastRun: new Date(2026, 11, 14, 6).toISOString() }, new Date(2026, 11, 14, 6, 30))).toBe(false)
    expect(isDue({ ...r, aktiv: false }, new Date(2026, 11, 11, 8))).toBe(false)
  })

  it('Planer: führt Fälliges aus, legt Ergebnis ab, wartet wenn Helios beschäftigt ist', async () => {
    let now = new Date(2026, 11, 14, 6, 0)
    const store = new AutoStore(path.join(dir, 'auto.json'), () => now)
    await store.load()
    const r = await store.add({ name: 'Morgenbriefing', auftrag: 'Termine und Mails', tage: [1, 2, 3, 4, 5], uhrzeit: '07:00', projectId: 'p' })
    let busy = true
    const runs: string[] = []
    const delivered: string[] = []
    const s = new AutoScheduler(store, async (x) => (busy ? { status: 'busy', text: '', chatId: null } : (runs.push(x.name), { status: 'ok', text: '# Briefing', chatId: 'c1' })),
      async (x, res) => (delivered.push(res.text), `Agent/Automatisierung/${x.name}/x.md`), () => {}, () => now)
    await s.tick()
    expect(runs).toEqual([])
    now = new Date(2026, 11, 14, 7, 0, 30)
    await s.tick()
    expect(runs).toEqual([])
    expect(store.find(r.id)!.lastRun).toBeNull()
    busy = false
    await s.tick()
    await s.tick()
    expect(runs).toEqual(['Morgenbriefing'])
    expect(delivered).toEqual(['# Briefing'])
    expect(store.find('morgen')).toMatchObject({ lastStatus: 'ok', lastNote: 'Agent/Automatisierung/Morgenbriefing/x.md', lastChatId: 'c1' })
  })

  it('Anlegen nur mit [j]', async () => {
    const store = new AutoStore(path.join(dir, 'auto.json'))
    await store.load()
    const seen: any[] = []
    const tools = autoTools({ store, projectId: 'p', now: () => new Date(2026, 11, 14, 6), changed: () => {} })
    const no = new ToolRunner(tools, ctxWith([], seen, null), () => {})
    expect((await no.call('automatisierung_anlegen', { name: 'Briefing', auftrag: 'x', tage: 'Mo-Fr', uhrzeit: '7:00' })).isError).toBe(true)
    expect(store.list()).toEqual([])
    const yes = new ToolRunner(tools, ctxWith([], seen, 'ja'), () => {})
    const r = await yes.call('automatisierung_anlegen', { name: 'Briefing', auftrag: 'Termine', tage: 'Mo-Fr', uhrzeit: '7:00' })
    expect(seen[1].detail).toContain('Mo–Fr um 07:00')
    expect(r.text).toContain('nächster Lauf Mo., 14.12.')
    expect(autoExtension(store, () => new Date(), () => {}).tools({ auto: true, projectId: 'p' })).toEqual([])
  })

  it('Kern: Automatisierungs-Lauf fragt nie nach, Gelbes wird übersprungen', async () => {
    const settings = new SettingsStore(path.join(dir, 'einstellungen.json'))
    await settings.load()
    let system = ''
    let denied = ''
    const provider: Provider = {
      id: 'claude-code', label: 'x',
      async send(req) {
        system = req.system
        denied = (await req.tools!.call('terminal', { befehl: 'echo hi', ordner: '~' })).text
        return '# Bericht\nAlles ruhig.'
      }
    }
    const events: string[] = []
    const { deps: rot } = await rotSetup()
    const core = new HeliosCore(settings, new ChatStore(path.join(dir, 'chats')), new VaultService(() => null), { 'claude-code': provider, gemini: provider },
      (e, p) => { if (e === 'agent:interaction' && (p as { interaction: unknown }).interaction) events.push(e) }, undefined,
      { home: dir, workDir: dir, blockedDirs: [], extensions: [rotExtension(rot), boerseExtension({ quotes: new QuoteSource(fakeYahoo().fetchImpl), store: new BoerseStore(path.join(dir, 'b.json')), broker: () => null, rot, changed: () => {} })] })
    const chat = await core.createChat()
    await core.send(chat.id, 'Briefing', 'normal', { auto: true, title: 'Morgenbriefing' })
    expect(events).toEqual([])
    expect(denied).toMatch(/abgelehnt/)
    expect(system).toContain('## Automatisierung: dieser Lauf (fest)')
    expect(system).toContain('## Börse (fest)')
    expect(system).not.toContain('## Stufe Rot und Tresor')
    const saved = (await core.getChat(chat.id))!
    expect(saved.title).toBe('⟳ Morgenbriefing')
    expect(core.recentLogs().map((l) => l.text)).toEqual(expect.arrayContaining([expect.stringContaining('„Morgenbriefing“: „Terminal-Befehl')]))
  })
})

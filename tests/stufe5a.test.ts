// Stufe 5a: mehrere Google-Konten (frei wählbar).

import { describe, expect, it } from 'vitest'
import { GoogleAccounts, GoogleAuth, googleTools, guessName, type AccountStore } from '../src/main/google'
import type { GoogleSecretName } from '../src/main/google/verbindung'
import { ToolRunner, type ToolContext } from '../src/main/werkzeuge'
import { buildSystemPrompt } from '../src/main/persoenlichkeit/prompt'
import type { GoogleAccount } from '../src/shared/types'

class MemStore implements AccountStore {
  accounts: GoogleAccount[] = []
  defaultId: string | null = null
  get() { return { accounts: this.accounts, defaultId: this.defaultId } }
  async save(a: GoogleAccount[], d: string | null) { this.accounts = a; this.defaultId = d }
}

class MemSecrets {
  v: Partial<Record<GoogleSecretName, string>> = { googleClientId: 'x.apps.googleusercontent.com', googleClientSecret: 'GOCSPX-geheim' }
  get(n: GoogleSecretName) { return this.v[n] ?? null }
  async set(n: GoogleSecretName, val: string | null) { if (val === null) delete this.v[n]; else this.v[n] = val }
}

type Call = { url: URL; method: string; body?: string; token: string }
const b64u = (s: string) => Buffer.from(s).toString('base64').replace(/\+/g, '-').replace(/\//g, '_')

/** Zwei Postfächer: Zugang RT-privat → Token AT-privat usw. */
function world(opts: { loginEmail?: string; brokenSchool?: boolean } = {}) {
  const calls: Call[] = []
  const fetchImpl = async (u: string, init?: RequestInit) => {
    const url = new URL(u)
    const token = String((init?.headers as Record<string, string> | undefined)?.authorization ?? '').replace('Bearer ', '')
    const body = typeof init?.body === 'string' ? init.body : init?.body?.toString()
    calls.push({ url, method: init?.method ?? 'GET', body, token })
    const json = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status })
    if (url.pathname === '/token') {
      const p = new URLSearchParams(body)
      if (p.get('grant_type') === 'authorization_code') return json({ access_token: 'AT-neu', refresh_token: 'RT-neu', expires_in: 3600, scope: '' })
      const rt = p.get('refresh_token') ?? ''
      return json({ access_token: rt.replace('RT', 'AT'), expires_in: 3600 })
    }
    if (url.pathname === '/revoke') return json({})
    if (url.pathname.endsWith('/profile')) return json({ emailAddress: opts.loginEmail ?? 'max.muster@gymnasium-nord.de' })
    const who = token === 'AT-privat' ? 'privat' : token === 'AT-schule' ? 'schule' : '?'
    if (who === 'schule' && opts.brokenSchool) return json({ error: { message: 'kaputt' } }, 500)
    if (url.pathname.endsWith('/messages') && init?.method !== 'POST') return json({ messages: [{ id: `m-${who}` }] })
    if (/\/messages\/m-\w+$/.test(url.pathname)) {
      const id = url.pathname.split('/').pop()!
      return json({ id, threadId: `t-${who}`, snippet: `Post ${who}`, payload: { mimeType: 'text/plain', body: { data: b64u(`Text ${who}`) }, headers: [
        { name: 'From', value: who === 'schule' ? 'Frau Lehmann <lehmann@gymnasium-nord.de>' : 'Anna <anna@example.com>' },
        { name: 'Subject', value: `Betreff ${who}` }, { name: 'Message-ID', value: `<${id}@x>` }
      ] } })
    }
    if (url.pathname.endsWith('/messages/send')) return json({ id: `s-${who}` })
    if (url.pathname.endsWith('/calendarList')) return json({ items: [{ id: 'primary-id', primary: true }] })
    if (url.pathname.endsWith('/events') && (init?.method ?? 'GET') === 'GET') {
      return json({ items: [{ id: `e-${who}`, summary: who === 'schule' ? 'Elternabend' : 'Kino', start: { dateTime: who === 'schule' ? '2026-12-10T18:00:00+01:00' : '2026-12-11T20:00:00+01:00' }, end: { dateTime: who === 'schule' ? '2026-12-10T19:00:00+01:00' : '2026-12-11T22:00:00+01:00' } }] })
    }
    if (url.pathname.endsWith('/events') && init?.method === 'POST') return json({ id: `neu-${who}`, summary: 'X', start: { dateTime: '2026-12-12T10:00:00+01:00' }, end: { dateTime: '2026-12-12T11:00:00+01:00' } })
    return json({ error: { message: 'nicht gefunden' } }, 404)
  }
  const secrets = new MemSecrets()
  const store = new MemStore()
  const openBrowser = async (url: string) => {
    const u = new URL(url)
    setTimeout(() => void fetch(`${u.searchParams.get('redirect_uri')}?code=C&state=${u.searchParams.get('state')}`), 5)
  }
  const auth = new GoogleAuth(secrets, openBrowser, fetchImpl)
  const g = new GoogleAccounts(auth, secrets, store, fetchImpl)
  return { calls, secrets, store, auth, g }
}

/** Zwei verbundene Konten: Privat (Standard) und Schule. */
function twoAccounts(opts: Parameters<typeof world>[0] = {}, answer: string | boolean = 'senden') {
  const w = world(opts)
  w.store.accounts = [{ id: 'k1', name: 'Privat', email: 'ich@gmail.com' }, { id: 'k2', name: 'Schule', email: 'max.muster@gymnasium-nord.de' }]
  w.store.defaultId = 'k1'
  w.secrets.v['googleRefreshToken:k1'] = 'RT-privat'
  w.secrets.v['googleRefreshToken:k2'] = 'RT-schule'
  const asked: { title: string; detail: string; note?: string }[] = []
  const ctx: ToolContext = {
    signal: new AbortController().signal, home: '/tmp', vaultPath: null, workDir: '/tmp', blockedDirs: [],
    confirm: async (r) => { asked.push(r); return answer !== false },
    choose: async (r) => { asked.push(r); return typeof answer === 'string' ? answer : null },
    interact: async () => { throw new Error('nein') },
    log: () => {}
  }
  const runner = new ToolRunner(googleTools(w.g, 'Europe/Berlin', () => '2026-12-09'), ctx, () => {})
  return { ...w, runner, asked }
}

describe('Konten verwalten', () => {
  it('übernimmt die alte Einzelverbindung als erstes Konto', async () => {
    const w = world()
    w.secrets.v.googleRefreshToken = 'RT-privat'
    expect(await w.g.migrate('ich@gmail.com')).toBe(true)
    expect(w.store.accounts).toEqual([{ id: 'k1', email: 'ich@gmail.com', name: 'Ich' }])
    expect(w.secrets.v.googleRefreshToken).toBeUndefined()
    expect(w.secrets.v['googleRefreshToken:k1']).toBe('RT-privat')
    expect(w.g.connected()).toBe(true)
    expect(await w.g.migrate('ich@gmail.com')).toBe(false)
  })
  it('verbindet ein weiteres Konto, Name aus der Adresse; dasselbe Konto erneut ersetzt nur den Zugang', async () => {
    const w = world()
    w.store.accounts = [{ id: 'k1', name: 'Privat', email: 'ich@gmail.com' }]
    w.store.defaultId = 'k1'
    w.secrets.v['googleRefreshToken:k1'] = 'RT-privat'
    const a = await w.g.add()
    expect(a).toEqual({ id: 'k2', email: 'max.muster@gymnasium-nord.de', name: 'Gymnasium nord' })
    expect(w.secrets.v['googleRefreshToken:k2']).toBe('RT-neu')
    expect(w.store.defaultId).toBe('k1')
    const again = await w.g.add()
    expect(again.id).toBe('k2')
    expect(w.store.accounts).toHaveLength(2)
    expect(guessName('anna.schmidt@gmail.com')).toBe('Anna schmidt')
  })
  it('umbenennen, Standard wechseln, trennen', async () => {
    const { g, store, calls } = twoAccounts()
    await g.rename('k2', '  Schul-Postfach ')
    expect(store.accounts[1].name).toBe('Schul-Postfach')
    await expect(g.rename('k2', 'privat')).rejects.toThrow(/schon/)
    await expect(g.rename('k2', 'k1')).rejects.toThrow(/sprechenden/)
    await g.setDefault('k2')
    expect(g.default()?.email).toBe('max.muster@gymnasium-nord.de')
    await g.remove('k2')
    expect(calls.some((c) => c.url.pathname === '/revoke')).toBe(true)
    expect(g.default()?.id).toBe('k1')
    expect(store.defaultId).toBe('k1')
  })
  it('ein neuer Client trennt alle Konten, derselbe nicht', async () => {
    const { g, store, secrets } = twoAccounts()
    await g.setClient('x.apps.googleusercontent.com', 'GOCSPX-neuerschluessel')
    expect(store.accounts).toHaveLength(2)
    await g.setClient('y.apps.googleusercontent.com', 'GOCSPX-neuerschluessel')
    expect(store.accounts).toHaveLength(0)
    expect(secrets.v['googleRefreshToken:k1']).toBeUndefined()
  })
})

describe('Werkzeuge mit mehreren Konten', () => {
  it('sucht ohne Angabe in allen Konten, IDs tragen das Konto', async () => {
    const { runner } = twoAccounts()
    const r = await runner.call('mail_suchen', {})
    expect(r.text).toContain('### Privat (ich@gmail.com)')
    expect(r.text).toContain('### Schule (max.muster@gymnasium-nord.de)')
    expect(r.text).toContain('[k1/m-privat]')
    expect(r.text).toContain('[k2/m-schule]')
  })
  it('„im Schul-Postfach“: nur das genannte Konto', async () => {
    const { runner, calls } = twoAccounts()
    const r = await runner.call('mail_suchen', { konto: 'schule' })
    expect(r.text).toContain('[k2/m-schule]')
    expect(r.text).not.toContain('m-privat')
    expect(calls.filter((c) => c.url.pathname.endsWith('/messages')).every((c) => c.token === 'AT-schule')).toBe(true)
    const bad = await runner.call('mail_suchen', { konto: 'Arbeit' })
    expect(bad.text).toMatch(/Kein Google-Konto „Arbeit“.*Privat \(ich@gmail\.com\), Schule/s)
  })
  it('Antwort geht vom Konto, bei dem die Mail ankam, und die Box zeigt „Von“', async () => {
    const { runner, calls, asked } = twoAccounts()
    const r = await runner.call('mail_senden', { an: 'lehmann@gymnasium-nord.de', text: 'Danke!', antwort_auf: 'k2/m-schule' })
    expect(r.text).toContain('von max.muster@gymnasium-nord.de')
    expect(asked[0].detail).toMatch(/^Von:\s+Schule \(max\.muster@gymnasium-nord\.de\)/)
    const send = calls.find((c) => c.url.pathname.endsWith('/messages/send'))!
    expect(send.token).toBe('AT-schule')
    expect(JSON.parse(send.body!).threadId).toBe('t-schule')
  })
  it('neue Mail ohne Angabe vom Standardkonto', async () => {
    const { runner, calls, asked } = twoAccounts()
    await runner.call('mail_senden', { an: 'anna@example.com', betreff: 'Hi', text: 'Hallo' })
    expect(asked[0].detail).toMatch(/^Von:\s+Privat \(ich@gmail\.com\)/)
    expect(calls.find((c) => c.url.pathname.endsWith('/messages/send'))!.token).toBe('AT-privat')
  })
  it('mail_lesen mit Konto-Vorsatz liest im richtigen Postfach', async () => {
    const { runner } = twoAccounts()
    const r = await runner.call('mail_lesen', { id: 'k2/m-schule' })
    expect(r.text).toContain('Konto: Schule')
    expect(r.text).toContain('Text schule')
  })
  it('Termine aus allen Konten, nach Zeit sortiert und mit Kontoname', async () => {
    const { runner } = twoAccounts()
    const r = await runner.call('termine_anzeigen', {})
    const lines = r.text.split('\n').filter((l) => l.startsWith('- '))
    expect(lines[0]).toContain('Elternabend · Schule, Kalender: Hauptkalender · [k2/e-schule]')
    expect(lines[1]).toContain('Kino · Privat, Kalender')
  })
  it('ein kaputtes Konto stoppt die anderen nicht', async () => {
    const { runner } = twoAccounts({ brokenSchool: true })
    const r = await runner.call('termine_anzeigen', {})
    expect(r.text).toContain('Kino')
    expect(r.text).toMatch(/Konto Schule .*: /)
  })
  it('neuer Termin im genannten Konto, Box nennt das Konto', async () => {
    const { runner, calls, asked } = twoAccounts({}, true)
    const r = await runner.call('termin_anlegen', { titel: 'Lernen', start: '2026-12-12T10:00', konto: 'Schule' })
    expect(asked[0].note).toContain('Konto: Schule')
    expect(calls.find((c) => c.method === 'POST' && c.url.pathname.endsWith('/events'))!.token).toBe('AT-schule')
    expect(r.text).toContain('[k2/neu-schule]')
  })
  it('mit nur einem Konto bleibt alles wie in Stufe 4a', async () => {
    const w = world()
    w.store.accounts = [{ id: 'k1', name: 'Privat', email: 'ich@gmail.com' }]
    w.secrets.v['googleRefreshToken:k1'] = 'RT-privat'
    const runner = new ToolRunner(googleTools(w.g, 'Europe/Berlin', () => '2026-12-09'), {
      signal: new AbortController().signal, home: '/tmp', vaultPath: null, workDir: '/tmp', blockedDirs: [],
      confirm: async () => true, choose: async () => 'senden', interact: async () => { throw new Error('nein') }, log: () => {}
    }, () => {})
    const r = await runner.call('mail_suchen', {})
    expect(r.text).toContain('[m-privat]')
    expect(r.text).not.toContain('###')
  })
  it('der Prompt nennt alle Konten und das Standardkonto', () => {
    const base = { rules: '# R', projectName: 'A', now: new Date(2026, 11, 9, 14, 5), depth: 'normal' as const, memory: [], includeMemory: false, tools: true, timeZone: 'Europe/Berlin' }
    const p = buildSystemPrompt({ ...base, google: { email: 'ich@gmail.com', accounts: [
      { name: 'Privat', email: 'ich@gmail.com', isDefault: true }, { name: 'Schule', email: 'max.muster@gymnasium-nord.de', isDefault: false }
    ] } })
    expect(p).toContain('Google verbunden mit 2 Konten: Privat (ich@gmail.com, Standard); Schule (max.muster@gymnasium-nord.de)')
    expect(p).toContain('Antworten gehen automatisch vom Konto')
  })
})

describe('Client-Datei aus der Google Console', () => {
  it('liest Desktop-Clients, lehnt Web-Clients und Unsinn ab', async () => {
    const { parseClientFile } = await import('../src/main/google/clientdatei')
    expect(parseClientFile(JSON.stringify({ installed: { client_id: ' 123-abc.apps.googleusercontent.com ', client_secret: 'GOCSPX-geheim123', redirect_uris: ['http://localhost'] } })))
      .toEqual({ id: '123-abc.apps.googleusercontent.com', secret: 'GOCSPX-geheim123' })
    expect(() => parseClientFile(JSON.stringify({ web: { client_id: 'x', client_secret: 'y' } }))).toThrow(/Webanwendung/)
    expect(() => parseClientFile('kein json')).toThrow(/keine gültige/)
    expect(() => parseClientFile(JSON.stringify({ installed: { client_id: 'x' } }))).toThrow(/fehlen/)
  })
  it('findet die neueste client_secret-Datei im Ordner und ignoriert andere', async () => {
    const { findClientFile, readClientFile } = await import('../src/main/google/clientdatei')
    const { promises: fs } = await import('node:fs')
    const os = await import('node:os')
    const path = await import('node:path')
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'helios-dl-'))
    expect(await findClientFile(dir)).toBeNull()
    const ok = (s: string) => JSON.stringify({ installed: { client_id: `${s}.apps.googleusercontent.com`, client_secret: 'GOCSPX-1234567890' } })
    await fs.writeFile(path.join(dir, 'client_secret_alt.apps.googleusercontent.com.json'), ok('alt'))
    await fs.utimes(path.join(dir, 'client_secret_alt.apps.googleusercontent.com.json'), new Date(2026, 0, 1), new Date(2026, 0, 1))
    await fs.writeFile(path.join(dir, 'client_secret_neu.apps.googleusercontent.com.json'), ok('neu'))
    await fs.writeFile(path.join(dir, 'andere.json'), ok('x'))
    await fs.writeFile(path.join(dir, 'client_secret_riesig.json'), 'x'.repeat(30_000))
    const f = await findClientFile(dir)
    expect(f?.name).toBe('client_secret_neu.apps.googleusercontent.com.json')
    expect((await readClientFile(f!.file)).id).toBe('neu.apps.googleusercontent.com')
    await fs.rm(dir, { recursive: true })
  })
})

// Stufe 7: Handy-Zugang (Server, Kopplung, Sperren)
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { FernServer, isTailnetOrLocal, remoteSettingsPatch, type Handler } from '../src/main/fern/server'

let server: FernServer | null = null
afterEach(() => { server?.stop(); server = null })

async function setup() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'helios-fern-'))
  await fs.writeFile(path.join(dir, 'index.html'), '<html>helios</html>')
  const calls: { name: string; args: unknown[] }[] = []
  const handlers = new Map<string, Handler>()
  for (const name of ['settings:get', 'settings:update', 'chat:send', 'tresor:get', 'rot:change']) {
    handlers.set(name, (...args) => { calls.push({ name, args }); return { name } })
  }
  handlers.set('boom', () => { throw new Error('kaputt') })
  const port = 17000 + Math.floor(Math.random() * 2000)
  server = new FernServer({ file: path.join(dir, 'handy.json'), handlers, staticDir: dir, port })
  await server.load()
  await server.setActive(true)
  const base = `http://127.0.0.1:${port}`
  const H = { 'Content-Type': 'application/json', 'X-Helios': '1' }
  const call = (name: string, args: unknown[] = [], cookie = '') =>
    fetch(`${base}/api/aufruf`, { method: 'POST', headers: { ...H, ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify({ name, args }) })
  const pair = async (key: string) => {
    const r = await fetch(`${base}/api/koppeln`, { method: 'POST', headers: H, body: JSON.stringify({ key, name: 'iPhone' }) })
    return { r, cookie: (r.headers.get('set-cookie') ?? '').split(';')[0] }
  }
  return { dir, base, call, pair, calls, H }
}

describe('Handy-Zugang', () => {
  it('nur Tailscale und der Mac selbst', () => {
    for (const a of ['127.0.0.1', '::1', '::ffff:127.0.0.1', '100.64.0.1', '100.101.102.103', '100.127.255.255', 'fd7a:115c:a1e0::1']) expect(isTailnetOrLocal(a)).toBe(true)
    for (const a of ['192.168.1.20', '10.0.0.5', '100.63.0.1', '100.128.0.1', '8.8.8.8', 'fe80::1', undefined]) expect(isTailnetOrLocal(a)).toBe(false)
  })

  it('ohne Kopplung nichts, mit Kopplungs-Link ein Gerät', async () => {
    const t = await setup()
    expect((await t.call('settings:get')).status).toBe(401)
    expect((await t.pair('falsch-falsch-falsch-falsch')).r.status).toBe(401)
    const link = await server!.pairLink()
    const key = link.url!.split('#koppeln=')[1]
    const { r, cookie } = await t.pair(key)
    expect(r.status).toBe(200)
    expect(r.headers.get('set-cookie')).toMatch(/HttpOnly; SameSite=Strict/)
    const ok = await (await t.call('settings:get', [], cookie)).json()
    expect(ok).toEqual({ ok: true, value: { name: 'settings:get' } })
    expect(server!.devices).toHaveLength(1)
    // Schlüssel nur als Hash gespeichert
    const saved = await fs.readFile(path.join(t.dir, 'handy.json'), 'utf8')
    expect(saved).not.toContain(key)
    expect(saved).not.toContain(cookie.split('=')[1])
    // Neuer Code meldet alle Geräte ab
    await server!.newKey(false)
    expect((await t.call('settings:get', [], cookie)).status).toBe(401)
  })

  it('Tresor, Masterpasswort und Pfade nur am Mac', async () => {
    const t = await setup()
    const key = (await server!.pairLink()).url!.split('#koppeln=')[1]
    const { cookie } = await t.pair(key)
    expect((await t.call('tresor:get', ['x', 'pw'], cookie)).status).toBe(403)
    expect((await t.call('rot:change', ['a', 'b'], cookie)).status).toBe(403)
    expect(t.calls.some((c) => c.name.startsWith('tresor') || c.name.startsWith('rot'))).toBe(false)
    await t.call('settings:update', [{ tempo: 'gruendlich', vaultPath: '/etc', claudeCode: { path: '/bin/evil', model: '' } }], cookie)
    expect(t.calls.at(-1)).toEqual({ name: 'settings:update', args: [{ tempo: 'gruendlich' }] })
    expect(await (await t.call('boom', [], cookie)).json()).toMatchObject({ ok: false })
    expect(remoteSettingsPatch(null)).toEqual({})
  })

  it('fremde Seiten können nichts auslösen, Kopplung hat eine Sperre', async () => {
    const t = await setup()
    const r = await fetch(`${t.base}/api/aufruf`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{"name":"chat:send"}' })
    expect(r.status).toBe(403)
    for (let i = 0; i < 5; i++) await t.pair('xxxxxxxxxxxxxxxxxxxxxxxxxxx' + i)
    const key = (await server!.pairLink()).url!.split('#koppeln=')[1]
    expect((await t.pair(key)).r.status).toBe(429)
  })

  it('liefert die Oberfläche und schickt Ereignisse live', async () => {
    const t = await setup()
    expect(await (await fetch(`${t.base}/`)).text()).toContain('helios')
    expect((await fetch(`${t.base}/../../etc/passwd`)).status).toBe(404)
    const key = (await server!.pairLink()).url!.split('#koppeln=')[1]
    const { cookie } = await t.pair(key)
    const ac = new AbortController()
    const res = await fetch(`${t.base}/api/ereignisse`, { headers: { Cookie: cookie }, signal: ac.signal })
    const reader = res.body!.getReader()
    await reader.read()
    server!.broadcast('agent:delta', { text: 'Hallo' })
    const { value } = await reader.read()
    expect(new TextDecoder().decode(value)).toBe('event: agent:delta\ndata: {"text":"Hallo"}\n\n')
    ac.abort()
  })
})

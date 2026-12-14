// Wiederkehrende Aufgaben. Laufen nur, solange Helios offen ist; Verpasstes holt Helios beim Start einmal nach.
// Gespeichert im App-Ordner (automatisierung.json).

import { promises as fs } from 'node:fs'
import { randomUUID } from 'node:crypto'
import type { Routine } from '../../shared/types'
import { lastSlot, nextSlot } from './zeitplan'

export class AutoStore {
  private list_: Routine[] = []
  constructor(private readonly path: string, private readonly now: () => Date = () => new Date()) {}

  async load(): Promise<void> {
    try {
      const raw = JSON.parse(await fs.readFile(this.path, 'utf8')) as Routine[]
      this.list_ = Array.isArray(raw) ? raw : []
    } catch {
      this.list_ = []
    }
  }

  list(): Routine[] {
    return structuredClone(this.list_)
  }

  find(nameOrId: string): Routine | undefined {
    const n = nameOrId.trim().toLowerCase()
    return this.list().find((r) => r.id === nameOrId || r.name.toLowerCase() === n) ?? this.list().find((r) => r.name.toLowerCase().includes(n))
  }

  async add(r: Pick<Routine, 'name' | 'auftrag' | 'tage' | 'uhrzeit' | 'projectId'>): Promise<Routine> {
    const name = r.name.replace(/\s+/g, ' ').trim().slice(0, 60)
    if (!name) throw new Error('Name fehlt')
    if (!r.auftrag.trim()) throw new Error('Auftrag fehlt')
    if (this.list_.some((x) => x.name.toLowerCase() === name.toLowerCase())) throw new Error(`Eine Automatisierung „${name}“ gibt es schon`)
    if (this.list_.length >= 20) throw new Error('Höchstens 20 Automatisierungen')
    const routine: Routine = {
      id: randomUUID().slice(0, 8), name, auftrag: r.auftrag.trim().slice(0, 2000), tage: r.tage, uhrzeit: r.uhrzeit, projectId: r.projectId,
      aktiv: true, createdAt: this.now().toISOString(), lastRun: null, lastStatus: null, lastNote: null, lastChatId: null
    }
    this.list_.push(routine)
    await this.save()
    return structuredClone(routine)
  }

  async update(id: string, patch: Partial<Omit<Routine, 'id' | 'createdAt'>>): Promise<Routine> {
    const r = this.list_.find((x) => x.id === id)
    if (!r) throw new Error('Automatisierung nicht gefunden')
    Object.assign(r, patch)
    await this.save()
    return structuredClone(r)
  }

  async remove(id: string): Promise<void> {
    this.list_ = this.list_.filter((x) => x.id !== id)
    await this.save()
  }

  private async save(): Promise<void> {
    const tmp = `${this.path}.tmp`
    await fs.writeFile(tmp, JSON.stringify(this.list_, null, 1))
    await fs.rename(tmp, this.path)
  }
}

/** Ist ein geplanter Zeitpunkt seit dem letzten Lauf (oder dem Anlegen) vergangen? */
export function isDue(r: Routine, now: Date): boolean {
  if (!r.aktiv) return false
  const slot = lastSlot(r.tage, r.uhrzeit, now)
  if (!slot) return false
  return slot.getTime() > Date.parse(r.lastRun ?? r.createdAt)
}

export function nextRun(r: Routine, now: Date): Date | null {
  return r.aktiv ? nextSlot(r.tage, r.uhrzeit, now) : null
}

export interface RunResult {
  /** busy: Helios arbeitet gerade an etwas anderem, später nochmal */
  status: 'ok' | 'fehler' | 'busy'
  text: string
  chatId: string | null
}

export class AutoScheduler {
  private timer: ReturnType<typeof setInterval> | null = null
  private running = false

  constructor(
    private readonly store: AutoStore,
    private readonly run: (r: Routine) => Promise<RunResult>,
    /** Ergebnis ablegen (Obsidian-Notiz, Mitteilung). Liefert den Notizpfad. */
    private readonly deliver: (r: Routine, res: RunResult) => Promise<string | null>,
    private readonly changed: (list: Routine[]) => void = () => undefined,
    private readonly now: () => Date = () => new Date()
  ) {}

  start(everyMs = 30_000, firstAfterMs = 20_000): void {
    this.stop()
    this.timer = setInterval(() => void this.tick(), everyMs)
    setTimeout(() => void this.tick(), firstAfterMs)
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  isRunning(): boolean {
    return this.running
  }

  /** Führt fällige Automatisierungen nacheinander aus. */
  async tick(): Promise<void> {
    if (this.running) return
    this.running = true
    try {
      for (const r of this.store.list().filter((x) => isDue(x, this.now()))) {
        const res = await this.execute(r)
        if (res.status === 'busy') break
      }
    } finally {
      this.running = false
    }
  }

  /** Sofort ausführen (Knopf „jetzt ausführen“). */
  async runNow(id: string): Promise<RunResult> {
    const r = this.store.find(id)
    if (!r) throw new Error('Automatisierung nicht gefunden')
    if (this.running) throw new Error('Gerade läuft schon eine Automatisierung')
    this.running = true
    try {
      return await this.execute(r)
    } finally {
      this.running = false
    }
  }

  private async execute(r: Routine): Promise<RunResult> {
    let res: RunResult
    try {
      res = await this.run(r)
    } catch (e) {
      res = { status: 'fehler', text: e instanceof Error ? e.message : String(e), chatId: null }
    }
    if (res.status === 'busy') return res
    const note = await this.deliver(r, res).catch(() => null)
    await this.store.update(r.id, { lastRun: this.now().toISOString(), lastStatus: res.status, lastNote: note, lastChatId: res.chatId })
    this.changed(this.store.list())
    return res
  }
}

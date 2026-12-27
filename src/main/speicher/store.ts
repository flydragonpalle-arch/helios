// Einstellungen und Chats als JSON-Dateien im App-Datenordner.

import { promises as fs } from 'node:fs'
import path from 'node:path'
import type { Chat, ChatSummary, Settings } from '../../shared/types'
import { DEFAULT_GEMINI_MODEL } from '../gehirn/gemini'

export const DEFAULT_SETTINGS: Settings = {
  setupDone: false,
  provider: 'claude-code',
  animation: 'power',
  tempo: 'schnell',
  vaultPath: null,
  claudeCode: { path: '', model: '' },
  gemini: { model: DEFAULT_GEMINI_MODEL, sendMemory: false },
  google: { email: null },
  projects: [{ id: 'allgemein', name: 'Allgemein' }],
  activeProjectId: 'allgemein',
  leftPanelOpen: true,
  rightPanelOpen: true
}

export function mergeSettings(base: Settings, patch: Partial<Settings>): Settings {
  return {
    ...base,
    ...patch,
    claudeCode: { ...base.claudeCode, ...(patch.claudeCode ?? {}) },
    gemini: { ...base.gemini, ...(patch.gemini ?? {}) },
    google: { ...base.google, ...(patch.google ?? {}) },
    projects: patch.projects ?? base.projects
  }
}

export class SettingsStore {
  private value: Settings = DEFAULT_SETTINGS
  constructor(private readonly file: string) {}

  async load(): Promise<Settings> {
    try {
      const raw = JSON.parse(await fs.readFile(this.file, 'utf8')) as Partial<Settings>
      this.value = mergeSettings(DEFAULT_SETTINGS, raw)
    } catch {
      this.value = DEFAULT_SETTINGS
    }
    if (this.value.projects.length === 0) this.value.projects = DEFAULT_SETTINGS.projects
    if (!this.value.projects.some((p) => p.id === this.value.activeProjectId)) this.value.activeProjectId = this.value.projects[0].id
    return this.value
  }

  get(): Settings {
    return this.value
  }

  async update(patch: Partial<Settings>): Promise<Settings> {
    this.value = mergeSettings(this.value, patch)
    await fs.mkdir(path.dirname(this.file), { recursive: true })
    await fs.writeFile(this.file, JSON.stringify(this.value, null, 2))
    return this.value
  }
}

const ID = /^[a-z0-9-]{6,64}$/

export class ChatStore {
  constructor(private readonly dir: string) {}

  private file(id: string): string {
    if (!ID.test(id)) throw new Error('Ungültige Chat-ID')
    return path.join(this.dir, `${id}.json`)
  }

  async get(id: string): Promise<Chat | null> {
    try {
      return JSON.parse(await fs.readFile(this.file(id), 'utf8')) as Chat
    } catch {
      return null
    }
  }

  async save(chat: Chat): Promise<void> {
    await fs.mkdir(this.dir, { recursive: true })
    const p = this.file(chat.id)
    await fs.writeFile(`${p}.tmp`, JSON.stringify(chat, null, 2))
    await fs.rename(`${p}.tmp`, p)
  }

  async list(): Promise<ChatSummary[]> {
    let names: string[] = []
    try {
      names = await fs.readdir(this.dir)
    } catch {
      return []
    }
    const out: ChatSummary[] = []
    for (const n of names) {
      if (!n.endsWith('.json')) continue
      const c = await this.get(n.slice(0, -5))
      if (c) out.push({ id: c.id, title: c.title, projectId: c.projectId, updatedAt: c.updatedAt })
    }
    return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }

  async remove(id: string): Promise<void> {
    await fs.rm(this.file(id), { force: true })
  }
}

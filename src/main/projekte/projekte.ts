// Projekte im Vault: Agent/Projekte/<Name>/<Name>.md plus weitere Notizen im selben Ordner.

import { promises as fs } from 'node:fs'
import path from 'node:path'
import type { Project, ProjectInfo, ProjectTask } from '../../shared/types'
import { AGENT_DIR, atomicWrite, safeFileName, type VaultService } from '../obsidian/vault'
import { addTasks, parseProjectNote, setGoal, setTaskDone } from './projektdatei'

export class ProjectFiles {
  constructor(
    private readonly vault: VaultService,
    private readonly ready: () => Promise<boolean>
  ) {}

  private async note(name: string): Promise<{ abs: string; text: string }> {
    if (!(await this.ready())) throw new Error('Projekte brauchen einen eingerichteten Obsidian-Vault (Einstellungen › Obsidian).')
    const abs = await this.vault.ensureProjectFolder(name)
    return { abs, text: await fs.readFile(abs, 'utf8') }
  }

  private async change(name: string, fn: (text: string) => string): Promise<void> {
    const { abs, text } = await this.note(name)
    await atomicWrite(abs, fn(text))
  }

  async info(project: Project): Promise<ProjectInfo> {
    const base: ProjectInfo = { id: project.id, name: project.name, goal: '', tasks: [], files: [], vaultReady: false }
    if (!(await this.ready())) return base
    const { abs, text } = await this.note(project.name)
    const parsed = parseProjectNote(text)
    const dir = path.dirname(abs)
    const files = (await fs.readdir(dir, { withFileTypes: true }).catch(() => []))
      .filter((d) => d.isFile() && d.name.endsWith('.md') && d.name !== path.basename(abs))
      .map((d) => d.name)
      .sort((a, b) => a.localeCompare(b, 'de'))
    const folder = safeFileName(project.name)
    return {
      ...base,
      ...parsed,
      files,
      notePath: `${AGENT_DIR}/Projekte/${folder}/${folder}.md`,
      vaultReady: true
    }
  }

  async setGoal(name: string, goal: string | undefined, due: string | null | undefined): Promise<void> {
    await this.change(name, (t) => setGoal(t, goal, due))
  }

  async addTasks(name: string, tasks: { text: string; due?: string }[]): Promise<void> {
    await this.change(name, (t) => addTasks(t, tasks))
  }

  async setTaskDone(name: string, nr: number, done: boolean): Promise<ProjectTask> {
    let task: ProjectTask | undefined
    await this.change(name, (t) => {
      const r = setTaskDone(t, nr, done)
      task = r.task
      return r.text
    })
    return task as ProjectTask
  }

  /** Pfad einer Notiz im Projektordner relativ zum Vault (für „In Obsidian öffnen“). */
  fileRel(name: string, file: string): string {
    const folder = safeFileName(name)
    if (file.includes('/') || file.includes('\\') || file.startsWith('.')) throw new Error('Ungültiger Dateiname')
    return `${AGENT_DIR}/Projekte/${folder}/${file}`
  }
}

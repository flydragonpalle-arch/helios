// Sichere Brücke zwischen Oberfläche und Hauptprozess. Die Oberfläche bekommt
// nur diese Funktionen, keinen Zugriff auf Node.js oder das Dateisystem.

import { contextBridge, ipcRenderer } from 'electron'
import type {
  AnswerDepth, Chat, ChatSummary, DetectedVault, HeliosEvents, Interaction, InteractionAnswer, LogEntry, MemoryEntry, MemoryKind,
  GoogleStatus, ProjectInfo, ProviderCheck, ProviderId, SendResult, Settings, VaultStatus,
  BoerseData, Quote, RotStatus, RoutineInfo, TresorEntry, TresorField, TresorIndexEntry
} from '../shared/types'

const call = <R>(name: string, ...args: unknown[]): Promise<R> => ipcRenderer.invoke(`helios:${name}`, ...args)

const api = {
  settings: {
    get: () => call<Settings>('settings:get'),
    update: (patch: Partial<Settings>) => call<Settings>('settings:update', patch)
  },
  projects: {
    add: (name: string) => call<Settings>('project:add', name),
    get: (id: string) => call<ProjectInfo>('project:get', id),
    toggleTask: (id: string, nr: number, done: boolean) => call<ProjectInfo>('project:toggleTask', id, nr, done),
    addTask: (id: string, text: string, due?: string) => call<ProjectInfo>('project:addTask', id, text, due),
    setGoal: (id: string, goal: string, due: string | null) => call<ProjectInfo>('project:setGoal', id, goal, due)
  },
  google: {
    status: () => call<GoogleStatus>('google:status'),
    setClient: (id: string, secret: string) => call<GoogleStatus>('google:setClient', id, secret),
    /** Neueste client_secret_….json im Download-Ordner (nur Name und Datum) */
    findClientFile: () => call<{ name: string; modified: string } | null>('google:findClientFile'),
    /** Liest die gefundene oder eine gewählte Client-Datei ein; trash = danach in den Papierkorb */
    importClientFile: (source: 'gefunden' | 'waehlen', trash: boolean) => call<GoogleStatus>('google:importClientFile', source, trash),
    connect: () => call<GoogleStatus>('google:connect'),
    cancel: () => call<void>('google:cancel'),
    /** Trennt ein Konto (Kennung, z. B. k2) */
    disconnect: (id: string) => call<GoogleStatus>('google:disconnect', id),
    rename: (id: string, name: string) => call<GoogleStatus>('google:rename', id, name),
    setDefault: (id: string) => call<GoogleStatus>('google:setDefault', id)
  },
  rot: {
    status: () => call<RotStatus>('rot:status'),
    setup: (pw: string) => call<{ recoveryKey: string; status: RotStatus }>('rot:setup', pw),
    change: (oldPw: string, newPw: string) => call<RotStatus>('rot:change', oldPw, newPw),
    resetRecovery: (key: string, newPw: string) => call<RotStatus>('rot:resetRecovery', key, newPw),
    resetEmailStart: () => call<string>('rot:resetEmailStart'),
    resetEmail: (code: string, newPw: string) => call<RotStatus>('rot:resetEmail', code, newPw),
    lock: () => call<RotStatus>('rot:lock')
  },
  tresor: {
    get: (id: string, pw: string) => call<TresorEntry>('tresor:get', id, pw),
    save: (entry: { id?: string; name: string; fields: (TresorField & { value: string })[] }, pw: string) => call<TresorIndexEntry>('tresor:save', entry, pw),
    remove: (id: string, pw: string) => call<RotStatus>('tresor:delete', id, pw),
    reveal: (token: string) => call<string | null>('tresor:reveal', token),
    copy: (value: string | null, token?: string) => call<boolean>('tresor:copy', value, token)
  },
  boerse: {
    data: () => call<BoerseData>('boerse:data'),
    quotes: (symbols?: string[]) => call<Quote[]>('boerse:quotes', symbols),
    watch: (add: string[], remove: string[]) => call<BoerseData>('boerse:watch', add, remove),
    resetMuster: () => call<BoerseData>('boerse:resetMuster'),
    /** Stufe 5b: Order-Zettel als eingetippt oder verworfen markieren */
    zettelStatus: (id: string, status: 'ausgefuehrt' | 'verworfen') => call<BoerseData>('boerse:zettelStatus', id, status),
    openPlus500: () => call<void>('boerse:openPlus500')
  },
  auto: {
    list: () => call<RoutineInfo[]>('auto:list'),
    setActive: (id: string, on: boolean) => call<RoutineInfo[]>('auto:setActive', id, on),
    remove: (id: string) => call<RoutineInfo[]>('auto:remove', id),
    runNow: (id: string) => call<RoutineInfo[]>('auto:runNow', id)
  },
  learn: {
    due: () => call<number>('learn:due')
  },
  chats: {
    create: (projectId?: string) => call<Chat>('chat:create', projectId),
    list: () => call<ChatSummary[]>('chat:list'),
    get: (id: string) => call<Chat | null>('chat:get', id),
    send: (id: string, text: string, depth: AnswerDepth = 'normal') => call<SendResult>('chat:send', id, text, depth),
    cancel: () => call<void>('chat:cancel'),
    answer: (id: string, answer: InteractionAnswer) => call<void>('chat:answer', id, answer),
    pendingInteraction: () => call<Interaction | null>('chat:pendingInteraction'),
    setLearnMode: (id: string, on: boolean) => call<Chat>('chat:setLearnMode', id, on),
    consentGemini: (id: string) => call<void>('chat:consentGemini', id),
    respondProposal: (chatId: string, messageId: string, proposalId: string, accept: boolean, kind: MemoryKind) =>
      call<Chat>('chat:respondProposal', chatId, messageId, proposalId, accept, kind)
  },
  memory: {
    list: () => call<MemoryEntry[]>('memory:list'),
    add: (kind: MemoryKind, text: string) => call<MemoryEntry[]>('memory:add', kind, text),
    edit: (entry: MemoryEntry, text: string | null) => call<MemoryEntry[]>('memory:edit', entry, text)
  },
  log: {
    list: () => call<LogEntry[]>('log:list')
  },
  vault: {
    status: () => call<VaultStatus>('vault:status'),
    detect: () => call<DetectedVault[]>('vault:detect'),
    choose: () => call<string | null>('vault:choose'),
    setup: () => call<string[]>('vault:setup'),
    openNote: (rel: string) => call<void>('vault:openNote', rel)
  },
  secrets: {
    status: () => call<{ geminiKey: boolean }>('secrets:status'),
    setGeminiKey: (key: string | null) => call<void>('secrets:setGeminiKey', key)
  },
  providers: {
    check: (id: ProviderId) => call<ProviderCheck>('provider:check', id),
    geminiModels: () => call<string[]>('gemini:models')
  },
  openExternal: (url: string) => call<void>('app:openExternal', url),
  on<K extends keyof HeliosEvents>(event: K, fn: (payload: HeliosEvents[K]) => void): () => void {
    const channel = `helios:event:${event}`
    const listener = (_e: unknown, payload: HeliosEvents[K]) => fn(payload)
    ipcRenderer.on(channel, listener)
    return () => ipcRenderer.removeListener(channel, listener)
  }
}

export type HeliosApi = typeof api

contextBridge.exposeInMainWorld('helios', api)

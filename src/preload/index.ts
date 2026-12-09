// Sichere Brücke zwischen Oberfläche und Hauptprozess. Die Oberfläche bekommt
// nur diese Funktionen, keinen Zugriff auf Node.js oder das Dateisystem.

import { contextBridge, ipcRenderer } from 'electron'
import type {
  AnswerDepth, Chat, ChatSummary, DetectedVault, HeliosEvents, LogEntry, MemoryEntry, MemoryKind,
  ProviderCheck, ProviderId, SendResult, Settings, ToolConfirm, VaultStatus
} from '../shared/types'

const call = <R>(name: string, ...args: unknown[]): Promise<R> => ipcRenderer.invoke(`helios:${name}`, ...args)

const api = {
  settings: {
    get: () => call<Settings>('settings:get'),
    update: (patch: Partial<Settings>) => call<Settings>('settings:update', patch)
  },
  projects: {
    add: (name: string) => call<Settings>('project:add', name)
  },
  chats: {
    create: (projectId?: string) => call<Chat>('chat:create', projectId),
    list: () => call<ChatSummary[]>('chat:list'),
    get: (id: string) => call<Chat | null>('chat:get', id),
    send: (id: string, text: string, depth: AnswerDepth = 'normal') => call<SendResult>('chat:send', id, text, depth),
    cancel: () => call<void>('chat:cancel'),
    confirmTool: (id: string, accept: boolean) => call<void>('chat:confirmTool', id, accept),
    pendingConfirm: () => call<ToolConfirm | null>('chat:pendingConfirm'),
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

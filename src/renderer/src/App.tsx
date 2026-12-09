import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  AgentState, AnswerDepth, Chat, ChatSummary, LogEntry, MemoryEntry, MemoryKind, Settings, ToolConfirm, ToolStep, UsageInfo
} from '../../shared/types'
import { helios } from './api'
import { ChatView, type PendingConsent } from './chat/ChatView'
import { SettingsView } from './einstellungen/SettingsView'
import { SetupView } from './einstellungen/SetupView'
import { AboutView } from './ueber-helios/AboutView'
import { RightPanel } from './leisten/RightPanel'
import { Sidebar } from './leisten/Sidebar'
import { TopBar } from './leisten/TopBar'
import { cleanError } from './hilfen/errors'

type View = 'chat' | 'settings' | 'about'

export function App() {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [chats, setChats] = useState<ChatSummary[]>([])
  const [chat, setChat] = useState<Chat | null>(null)
  const [state, setState] = useState<AgentState>('idle')
  const [stateDetail, setStateDetail] = useState<string | undefined>()
  const [streaming, setStreaming] = useState<{ messageId: string; text: string } | null>(null)
  const [liveSteps, setLiveSteps] = useState<ToolStep[]>([])
  const [toolConfirm, setToolConfirm] = useState<ToolConfirm | null>(null)
  const [busy, setBusy] = useState(false)
  const [logs, setLogs] = useState<LogEntry[]>([])
  const [memory, setMemory] = useState<MemoryEntry[]>([])
  const [vaultReady, setVaultReady] = useState(false)
  const [usage, setUsage] = useState<UsageInfo | null>(null)
  const [view, setView] = useState<View>('chat')
  const [consent, setConsent] = useState<PendingConsent | null>(null)
  const [notice, setNotice] = useState('')
  const chatRef = useRef<Chat | null>(null)
  chatRef.current = chat

  const refreshChats = useCallback(async () => setChats(await helios().chats.list()), [])
  const refreshVault = useCallback(async () => {
    const st = await helios().vault.status()
    setVaultReady(st.agentFolderReady)
    if (st.agentFolderReady) setMemory(await helios().memory.list())
    else setMemory([])
  }, [])

  useEffect(() => {
    const api = helios()
    void api.settings.get().then(setSettings)
    void api.log.list().then(setLogs)
    void refreshChats()
    void refreshVault()
    const off = [
      api.on('agent:state', (e) => {
        setState(e.state)
        setStateDetail(e.detail)
      }),
      api.on('agent:delta', (e) => {
        if (e.chatId === chatRef.current?.id) setStreaming({ messageId: e.messageId, text: e.text })
      }),
      api.on('agent:step', (e) => {
        if (e.chatId !== chatRef.current?.id) return
        setLiveSteps((prev) => {
          const i = prev.findIndex((x) => x.id === e.step.id)
          return i >= 0 ? prev.map((x, j) => (j === i ? e.step : x)) : [...prev, e.step]
        })
      }),
      api.on('agent:confirm', (e) => {
        if (e.confirm === null || e.chatId === chatRef.current?.id) setToolConfirm(e.confirm)
      }),
      api.on('agent:done', (e) => {
        if (e.chatId === chatRef.current?.id) setChat(e.chat)
        void refreshChats()
      }),
      api.on('log:entry', (l) => setLogs((prev) => [...prev.slice(-299), l])),
      api.on('memory:changed', setMemory),
      api.on('usage', setUsage)
    ]
    return () => off.forEach((f) => f())
  }, [refreshChats, refreshVault])

  if (!settings) return <div className="loading">Helios startet …</div>

  const update = async (patch: Partial<Settings>) => setSettings(await helios().settings.update(patch))

  const ensureChat = async (): Promise<Chat> => {
    if (chatRef.current && chatRef.current.projectId === settings.activeProjectId) return chatRef.current
    const c = await helios().chats.create(settings.activeProjectId)
    setChat(c)
    chatRef.current = c
    return c
  }

  const send = async (text: string, depth: AnswerDepth = 'normal') => {
    setNotice('')
    const c = await ensureChat()
    setBusy(true)
    setStreaming(null)
    setLiveSteps([])
    try {
      const r = await helios().chats.send(c.id, text, depth)
      if (!r.ok) {
        if (r.code === 'GEMINI_CONSENT_REQUIRED') {
          setConsent({ text, depth, message: r.message })
          setState('confirm')
        } else {
          setNotice(r.message)
        }
      }
    } catch (e) {
      setNotice(cleanError(e))
    } finally {
      setBusy(false)
      setStreaming(null)
      setLiveSteps([])
      setToolConfirm(null)
    }
  }

  const answerConsent = async (yes: boolean) => {
    const pending = consent
    setConsent(null)
    setState('idle')
    if (!yes || !pending || !chatRef.current) return
    await helios().chats.consentGemini(chatRef.current.id)
    await send(pending.text, pending.depth)
  }

  const openChat = async (id: string) => {
    if (busy) return
    const c = await helios().chats.get(id)
    if (c) {
      setChat(c)
      setConsent(null)
      setNotice('')
      setView('chat')
    }
  }

  const newChat = () => {
    if (busy) return
    setChat(null)
    setConsent(null)
    setNotice('')
    setView('chat')
  }

  const respondProposal = async (messageId: string, proposalId: string, accept: boolean, kind: MemoryKind) => {
    if (!chatRef.current) return
    try {
      setChat(await helios().chats.respondProposal(chatRef.current.id, messageId, proposalId, accept, kind))
    } catch (e) {
      setNotice(cleanError(e))
    }
  }

  const projectName = settings.projects.find((p) => p.id === settings.activeProjectId)?.name ?? 'Allgemein'
  const shownChat = chat && chat.projectId === settings.activeProjectId ? chat : null

  return (
    <div className={`app lv-${settings.animation} st-${state}`}>
      <div className="scanlines" aria-hidden="true" />
      <TopBar
        settings={settings}
        usage={usage}
        busy={busy}
        onProvider={(p) => void update({ provider: p })}
        onAnimation={(a) => void update({ animation: a })}
        onToggleLeft={() => void update({ leftPanelOpen: !settings.leftPanelOpen })}
        onToggleRight={() => void update({ rightPanelOpen: !settings.rightPanelOpen })}
      />
      <div className="cols">
        {settings.leftPanelOpen && (
          <Sidebar
            settings={settings}
            state={state}
            stateDetail={stateDetail}
            chats={chats}
            activeChatId={shownChat?.id ?? null}
            onNewChat={newChat}
            onOpenChat={(id) => void openChat(id)}
            onSelectProject={(id) => { if (!busy) { void update({ activeProjectId: id }); setChat(null) } }}
            onAddProject={async (name) => { setSettings(await helios().projects.add(name)); setChat(null) }}
            onOpenSettings={() => setView('settings')}
            onOpenAbout={() => setView('about')}
          />
        )}
        <ChatView
          chat={shownChat}
          projectName={projectName}
          provider={settings.provider}
          state={state}
          busy={busy}
          streaming={streaming}
          liveSteps={liveSteps}
          toolConfirm={toolConfirm}
          consent={consent}
          notice={notice}
          onSend={(t, d) => void send(t, d)}
          onCancel={() => void helios().chats.cancel()}
          onConsent={(y) => void answerConsent(y)}
          onToolConfirm={(id, y) => void helios().chats.confirmTool(id, y)}
          onProposal={(m, p, a, k) => void respondProposal(m, p, a, k)}
          onOpenNote={(rel) => void helios().vault.openNote(rel).catch((e) => setNotice(cleanError(e)))}
        />
        {settings.rightPanelOpen && (
          <RightPanel
            logs={logs}
            memory={memory}
            vaultReady={vaultReady}
            onAddMemory={async (k, t) => setMemory(await helios().memory.add(k, t))}
            onEditMemory={async (e, t) => setMemory(await helios().memory.edit(e, t))}
            onOpenSettings={() => setView('settings')}
          />
        )}
      </div>
      {view === 'settings' && <SettingsView settings={settings} onSettings={(s) => { setSettings(s); void refreshVault() }} onClose={() => { setView('chat'); void refreshVault() }} />}
      {view === 'about' && <AboutView onClose={() => setView('chat')} />}
      {!settings.setupDone && <SetupView settings={settings} onSettings={(s) => { setSettings(s); void refreshVault() }} onDone={() => void refreshVault()} />}
    </div>
  )
}

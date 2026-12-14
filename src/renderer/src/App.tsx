import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  AgentState, AnswerDepth, Chat, ChatSummary, RotStatus, Interaction, InteractionAnswer, LogEntry, MemoryEntry, MemoryKind, Plan, QuizItem, Settings, TeamMember, ToolStep, UsageInfo
} from '../../shared/types'
import { helios } from './api'
import { ChatView, type PendingConsent } from './chat/ChatView'
import { SettingsView } from './einstellungen/SettingsView'
import { SetupView } from './einstellungen/SetupView'
import { AboutView } from './ueber-helios/AboutView'
import { RightPanel } from './leisten/RightPanel'
import { Sidebar, type Center } from './leisten/Sidebar'
import { BoersePage } from './zentrale/BoersePage'
import { AutoPage } from './zentrale/AutoPage'
import { TresorPage } from './zentrale/TresorPage'
import { TopBar } from './leisten/TopBar'
import { cleanError } from './hilfen/errors'
import { ProjectView } from './projekte/ProjectView'

type View = 'chat' | 'settings' | 'about'

export function App() {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [chats, setChats] = useState<ChatSummary[]>([])
  const [chat, setChat] = useState<Chat | null>(null)
  const [state, setState] = useState<AgentState>('idle')
  const [stateDetail, setStateDetail] = useState<string | undefined>()
  const [streaming, setStreaming] = useState<{ messageId: string; text: string } | null>(null)
  const [liveSteps, setLiveSteps] = useState<ToolStep[]>([])
  const [livePlan, setLivePlan] = useState<Plan | null>(null)
  const [liveQuiz, setLiveQuiz] = useState<QuizItem[]>([])
  const [liveTeam, setLiveTeam] = useState<TeamMember[]>([])
  const [interaction, setInteraction] = useState<Interaction | null>(null)
  const [center, setCenter] = useState<Center>('chat')
  const [rot, setRot] = useState<RotStatus | null>(null)
  const [zentrale, setZentrale] = useState<{ boerse: number; auto: number }>({ boerse: 0, auto: 0 })
  const [projectRefresh, setProjectRefresh] = useState(0)
  const [dueCards, setDueCards] = useState(0)
  const [googleConnected, setGoogleConnected] = useState(false)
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
    setDueCards(st.agentFolderReady ? await helios().learn.due() : 0)
    setGoogleConnected((await helios().google.status()).connected)
  }, [])

  useEffect(() => {
    const api = helios()
    void api.settings.get().then(setSettings)
    void api.log.list().then(setLogs)
    void refreshChats()
    void refreshVault()
    void api.rot.status().then(setRot)
    void api.boerse.data().then((d) => setZentrale((z) => ({ ...z, boerse: d.watchlist.length })))
    void api.auto.list().then((l) => setZentrale((z) => ({ ...z, auto: l.filter((r) => r.aktiv).length })))
    const off = [
      api.on('rot:changed', setRot),
      api.on('boerse:changed', (d) => setZentrale((z) => ({ ...z, boerse: d.watchlist.length }))),
      api.on('auto:changed', (l) => setZentrale((z) => ({ ...z, auto: l.filter((r) => r.aktiv).length }))),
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
      api.on('agent:interaction', (e) => {
        if (e.interaction === null || e.chatId === chatRef.current?.id) setInteraction(e.interaction)
      }),
      api.on('agent:plan', (e) => {
        if (e.chatId === chatRef.current?.id) setLivePlan(e.plan)
      }),
      api.on('agent:quiz', (e) => {
        if (e.chatId === chatRef.current?.id) setLiveQuiz((prev) => [...prev, e.item])
      }),
      api.on('agent:team', (e) => {
        if (e.chatId !== chatRef.current?.id) return
        setLiveTeam((prev) => {
          const i = prev.findIndex((x) => x.id === e.member.id)
          return i >= 0 ? prev.map((x, j) => (j === i ? e.member : x)) : [...prev, e.member]
        })
      }),
      api.on('projects:changed', () => {
        setProjectRefresh((n) => n + 1)
        void api.settings.get().then(setSettings)
      }),
      api.on('learn:changed', (e) => setDueCards(e.due)),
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
    setCenter('chat')
    setStreaming(null)
    setLiveSteps([])
    setLivePlan(null)
    setLiveQuiz([])
    setLiveTeam([])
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
      setLivePlan(null)
      setLiveQuiz([])
      setLiveTeam([])
      setInteraction(null)
      setProjectRefresh((n) => n + 1)
    }
  }

  /** Frage aus einer Seite der Zentrale: immer in einem neuen Chat */
  const askNew = async (text: string) => {
    if (busy) return
    setChat(null)
    chatRef.current = null
    await send(text)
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
      if (c.projectId !== settings.activeProjectId) await update({ activeProjectId: c.projectId })
      setChat(c)
      setConsent(null)
      setNotice('')
      setView('chat')
      setCenter('chat')
    }
  }

  const newChat = () => {
    if (busy) return
    setChat(null)
    setConsent(null)
    setNotice('')
    setView('chat')
    setCenter('chat')
  }

  const answer = (id: string, a: InteractionAnswer) => {
    setInteraction(null)
    void helios().chats.answer(id, a)
  }

  const setLearnMode = async (on: boolean) => {
    if (!chatRef.current) return
    try {
      setChat(await helios().chats.setLearnMode(chatRef.current.id, on))
    } catch (e) {
      setNotice(cleanError(e))
    }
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
        rot={rot}
        onLockRot={() => void helios().rot.lock().then(setRot)}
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
            onSelectProject={(id) => { if (!busy) { void update({ activeProjectId: id }); setChat(null); setProjectRefresh((n) => n + 1) } }}
            onAddProject={async (name) => { setSettings(await helios().projects.add(name)); setChat(null) }}
            onOpenSettings={() => setView('settings')}
            onOpenAbout={() => setView('about')}
            center={center}
            onShowProject={() => setCenter('projekt')}
            dueCards={dueCards}
            onReviewCards={() => void send('Frag mich bitte meine fälligen Karteikarten ab.')}
            googleConnected={googleConnected}
            zentrale={{ ...zentrale, tresor: rot?.setUp ? rot.entries.length : null }}
            onShowZentrale={(c) => { setView('chat'); setCenter(c) }}
          />
        )}
        {center === 'boerse' ? (
          <BoersePage busy={busy} onAsk={(t) => void askNew(t)} />
        ) : center === 'auto' ? (
          <AutoPage busy={busy} onAsk={(t) => void askNew(t)} onOpenChat={(id) => void openChat(id)} onOpenNote={(rel) => void helios().vault.openNote(rel).catch((e) => setNotice(cleanError(e)))} />
        ) : center === 'tresor' ? (
          <TresorPage onOpenSettings={() => setView('settings')} />
        ) : center === 'projekt' ? (
          <ProjectView
            projectId={settings.activeProjectId}
            projectName={projectName}
            chats={chats}
            refreshKey={projectRefresh}
            onShowChat={() => setCenter('chat')}
            onOpenChat={(id) => void openChat(id)}
            onOpenNote={(rel) => void helios().vault.openNote(rel).catch((e) => setNotice(cleanError(e)))}
            onOpenSettings={() => setView('settings')}
          />
        ) : (
        <ChatView
          chat={shownChat}
          projectName={projectName}
          provider={settings.provider}
          state={state}
          busy={busy}
          streaming={streaming}
          liveSteps={liveSteps}
          livePlan={livePlan}
          liveQuiz={liveQuiz}
          liveTeam={liveTeam}
          interaction={interaction}
          consent={consent}
          notice={notice}
          onSend={(t, d) => void send(t, d)}
          onCancel={() => void helios().chats.cancel()}
          onConsent={(y) => void answerConsent(y)}
          onAnswer={answer}
          onProposal={(m, p, a, k) => void respondProposal(m, p, a, k)}
          onOpenNote={(rel) => void helios().vault.openNote(rel).catch((e) => setNotice(cleanError(e)))}
          onLearnMode={(on) => void setLearnMode(on)}
          onShowProject={() => setCenter('projekt')}
        />
        )}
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

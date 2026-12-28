import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  Attachment,
  AgentState, AnswerDepth, Chat, ChatSummary, RotStatus, RoutineInfo, Interaction, InteractionAnswer, LogEntry, MemoryEntry, MemoryKind, Plan, QuizItem, Settings, TeamMember, ToolStep, UsageInfo
} from '../../shared/types'
import { helios } from './api'
import { ChatView, type PendingConsent } from './chat/ChatView'
import { SettingsView } from './einstellungen/SettingsView'
import { SetupView } from './einstellungen/SetupView'
import { AboutView } from './ueber-helios/AboutView'
import type { Center } from './leisten/Sidebar'
import { BoersePage } from './zentrale/BoersePage'
import { AutoPage } from './zentrale/AutoPage'
import { TresorPage } from './zentrale/TresorPage'
import type { OrbMood } from './avatar/Orb3D'
import type { CommandId } from './befehle/befehle'
import { ANIMATIONS, TEMPOS, PhoneCard, ImportCard, FullSheet, HelpCard, HistoryCard, PanelDrawer, Picker, PROVIDERS, UsageCard } from './befehle/Overlays'
import { cleanError } from './hilfen/errors'
import { ProjectView } from './projekte/ProjectView'

type View = 'chat' | 'settings' | 'about'
/** Kleine Fenster, die ein Befehl öffnet */
type Overlay = null | 'history' | 'panel' | 'ai' | 'animation' | 'usage' | 'help' | 'speed' | 'phone' | 'import'

const STATUS: Record<AgentState, string> = { idle: 'bereit', thinking: 'denkt', tool: 'arbeitet', confirm: 'wartet auf dich' }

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
  const [routines, setRoutines] = useState<RoutineInfo[]>([])
  const [overlay, setOverlay] = useState<Overlay>(null)
  /** kurzes Aufleuchten der Kugel: grün nach einer Antwort, rot bei Fehler */
  const [flash, setFlash] = useState<{ mood: OrbMood; until: number } | null>(null)
  const [projectRefresh, setProjectRefresh] = useState(0)
  const [dueCards, setDueCards] = useState(0)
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
  }, [])

  useEffect(() => {
    const api = helios()
    void api.settings.get().then(setSettings)
    void api.log.list().then(setLogs)
    void refreshChats()
    void refreshVault()
    void api.rot.status().then(setRot)
    void api.auto.list().then(setRoutines)
    const off = [
      api.on('rot:changed', setRot),
      api.on('auto:changed', () => void api.auto.list().then(setRoutines)),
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
        if (e.chatId === chatRef.current?.id) {
          setChat(e.chat)
          const last = e.chat.messages[e.chat.messages.length - 1]
          setFlash({ mood: last?.error ? 'fehler' : 'fertig', until: Date.now() + (last?.error ? 2600 : 1600) })
        }
        void refreshChats()
      }),
      api.on('log:entry', (l) => setLogs((prev) => [...prev.slice(-299), l])),
      api.on('memory:changed', setMemory),
      api.on('usage', setUsage)
    ]
    return () => off.forEach((f) => f())
  }, [refreshChats, refreshVault])

  useEffect(() => {
    if (!flash) return
    const t = setTimeout(() => setFlash(null), Math.max(0, flash.until - Date.now()))
    return () => clearTimeout(t)
  }, [flash])

  useEffect(() => {
    if (notice) setFlash({ mood: 'fehler', until: Date.now() + 2600 })
  }, [notice])

  if (!settings) return <div className="loading">Helios startet …</div>

  const update = async (patch: Partial<Settings>) => setSettings(await helios().settings.update(patch))

  const ensureChat = async (): Promise<Chat> => {
    if (chatRef.current && chatRef.current.projectId === settings.activeProjectId) return chatRef.current
    const c = await helios().chats.create(settings.activeProjectId)
    setChat(c)
    chatRef.current = c
    return c
  }

  const send = async (text: string, depth: AnswerDepth = 'normal', attachments?: Attachment[]) => {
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
      const r = await helios().chats.send(c.id, text, depth, attachments)
      if (!r.ok) {
        if (r.code === 'GEMINI_CONSENT_REQUIRED') {
          setConsent({ text, depth, attachments, message: r.message })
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
    await send(pending.text, pending.depth, pending.attachments)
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
  const openNote = (rel: string) => void helios().vault.openNote(rel).catch((e) => setNotice(cleanError(e)))
  const closeAll = () => { setOverlay(null); setCenter('chat') }

  const mood: OrbMood = interaction || consent ? 'wartet'
    : state === 'thinking' ? 'denkt'
    : state === 'tool' ? 'arbeitet'
    : state === 'confirm' ? 'wartet'
    : flash?.mood ?? (busy ? 'denkt' : 'bereit')
  const statusText = flash && !busy ? (flash.mood === 'fertig' ? 'fertig' : 'fehler') : (stateDetail && state !== 'idle' ? stateDetail : STATUS[state])

  /** Ein Befehl aus dem Eingabefeld (/settings, /history …) */
  const runCommand = (id: CommandId, arg: string) => {
    setNotice('')
    switch (id) {
      case 'new': closeAll(); newChat(); return
      case 'settings': closeAll(); setView('settings'); return
      case 'about': closeAll(); setView('about'); return
      case 'history': case 'panel': case 'usage': case 'help': case 'phone': case 'import': setCenter('chat'); setOverlay(id); return
      case 'ai': {
        const hit = PROVIDERS.find((x) => arg && (x.id.startsWith(arg) || x.label.toLowerCase().startsWith(arg)))
        if (hit && !busy) { void update({ provider: hit.id }); return }
        setOverlay('ai'); return
      }
      case 'animation': {
        const hit = ANIMATIONS.find((x) => arg && (x.id.startsWith(arg) || x.label.toLowerCase().startsWith(arg)))
        if (hit) { void update({ animation: hit.id }); return }
        setOverlay('animation'); return
      }
      case 'speed': {
        const a = arg.replace('ü', 'ue')
        const hit = TEMPOS.find((x) => a && (x.id.startsWith(a) || x.label.toLowerCase().replace('ü', 'ue').startsWith(a) || (a === 'fast' && x.id === 'schnell') || (a === 'slow' && x.id === 'gruendlich')))
        if (hit) { void update({ tempo: hit.id }); return }
        setOverlay('speed'); return
      }
      case 'stocks': setOverlay(null); setCenter('boerse'); return
      case 'auto': setOverlay(null); setCenter('auto'); return
      case 'vault': setOverlay(null); setCenter('tresor'); return
      case 'projects': setOverlay(null); setCenter('projekt'); return
      case 'learn': closeAll(); void send('Frag mich bitte meine fälligen Karteikarten ab.'); return
      case 'explain':
        if (!chatRef.current) { setNotice('Erklär-Modus geht pro Chat: schreib erst eine Nachricht, dann /explain.'); return }
        void setLearnMode(!chatRef.current.learnMode); return
      case 'obsidian':
        if (shownChat?.notePath) openNote(shownChat.notePath)
        else setNotice('Dieser Chat hat noch keine Obsidian-Notiz.')
        return
      case 'lock': void helios().rot.lock().then(setRot); return
    }
  }

  const rotOpen = !!rot?.setUp && rot.windowLeft > 0

  return (
    <div className={`app lv-${settings.animation}`}>
      <div className="drag-strip" aria-hidden="true" />
      {rotOpen && <button className="rot-float" onClick={() => runCommand('lock', '')} title="Masterpasswort gilt noch. Klick: sofort sperren">Rot offen · sperren</button>}
      <ChatView
        chat={shownChat}
        projectName={projectName}
        tempo={settings.tempo ?? 'schnell'}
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
        mood={mood}
        animation={settings.animation}
        statusText={statusText}
        userName=""
        onSend={(t, d, a) => void send(t, d, a)}
        onCancel={() => void helios().chats.cancel()}
        onConsent={(y) => void answerConsent(y)}
        onAnswer={answer}
        onProposal={(m, p, a, k) => void respondProposal(m, p, a, k)}
        onOpenNote={openNote}
        onCommand={runCommand}
      />

      {center === 'boerse' && <FullSheet onClose={() => setCenter('chat')}><BoersePage busy={busy} onAsk={(t) => { setCenter('chat'); void askNew(t) }} /></FullSheet>}
      {center === 'auto' && <FullSheet onClose={() => setCenter('chat')}><AutoPage busy={busy} onAsk={(t) => { setCenter('chat'); void askNew(t) }} onOpenChat={(id) => void openChat(id)} onOpenNote={openNote} /></FullSheet>}
      {center === 'tresor' && <FullSheet onClose={() => setCenter('chat')}><TresorPage onOpenSettings={() => { setCenter('chat'); setView('settings') }} /></FullSheet>}
      {center === 'projekt' && (
        <FullSheet onClose={() => setCenter('chat')}>
          <ProjectView
            projectId={settings.activeProjectId}
            projectName={projectName}
            chats={chats}
            refreshKey={projectRefresh}
            onShowChat={() => setCenter('chat')}
            onOpenChat={(id) => void openChat(id)}
            onOpenNote={openNote}
            onOpenSettings={() => { setCenter('chat'); setView('settings') }}
          />
        </FullSheet>
      )}

      {overlay === 'panel' && (
        <PanelDrawer
          logs={logs}
          memory={memory}
          vaultReady={vaultReady}
          routines={routines}
          usage={usage}
          provider={settings.provider}
          rot={rot}
          dueCards={dueCards}
          onAddMemory={async (k, t) => setMemory(await helios().memory.add(k, t))}
          onEditMemory={async (e, t) => setMemory(await helios().memory.edit(e, t))}
          onOpenSettings={() => { setOverlay(null); setView('settings') }}
          onCommand={(c) => { setOverlay(null); runCommand(c, '') }}
          onClose={() => setOverlay(null)}
        />
      )}
      {overlay === 'history' && (
        <HistoryCard
          chats={chats}
          projects={settings.projects}
          activeProjectId={settings.activeProjectId}
          activeChatId={shownChat?.id ?? null}
          onOpen={(id) => { setOverlay(null); void openChat(id) }}
          onProject={(id) => { if (!busy) { void update({ activeProjectId: id }); setChat(null); setProjectRefresh((n) => n + 1) } }}
          onClose={() => setOverlay(null)}
        />
      )}
      {overlay === 'ai' && <Picker title="Gehirn wählen" options={PROVIDERS} value={settings.provider} onPick={(id) => { if (!busy) void update({ provider: id }); setOverlay(null) }} onClose={() => setOverlay(null)} />}
      {overlay === 'animation' && <Picker title="Animation" options={ANIMATIONS} value={settings.animation} onPick={(id) => { void update({ animation: id }); setOverlay(null) }} onClose={() => setOverlay(null)} />}
      {overlay === 'speed' && <Picker title="Tempo" options={TEMPOS} value={settings.tempo ?? 'schnell'} onPick={(id) => { void update({ tempo: id }); setOverlay(null) }} onClose={() => setOverlay(null)} />}
      {overlay === 'import' && <ImportCard web={document.documentElement.classList.contains('is-web')} onClose={() => setOverlay(null)} />}
      {overlay === 'phone' && <PhoneCard web={document.documentElement.classList.contains('is-web')} onClose={() => setOverlay(null)} />}
      {overlay === 'usage' && <UsageCard usage={usage} provider={settings.provider} autoSwitch={settings.autoSwitch !== false} onAutoSwitch={(on) => void update({ autoSwitch: on })} onClose={() => setOverlay(null)} />}
      {overlay === 'help' && <HelpCard onClose={() => setOverlay(null)} />}

      {view === 'settings' && <SettingsView settings={settings} onSettings={(s) => { setSettings(s); void refreshVault() }} onClose={() => { setView('chat'); void refreshVault() }} />}
      {view === 'about' && <AboutView onClose={() => setView('chat')} />}
      {!settings.setupDone && <SetupView settings={settings} onSettings={(s) => { setSettings(s); void refreshVault() }} onDone={() => void refreshVault()} />}
    </div>
  )
}

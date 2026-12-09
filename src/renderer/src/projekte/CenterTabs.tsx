/** Umschalter oben in der Mitte: Chat oder Projekt-Übersicht. */
export function CenterTabs({ view, onChat, onProject }: { view: 'chat' | 'projekt'; onChat: () => void; onProject: () => void }) {
  return (
    <div className="center-tabs" role="tablist" aria-label="Ansicht">
      <button role="tab" aria-selected={view === 'chat'} className={view === 'chat' ? 'on' : ''} onClick={onChat}>Chat</button>
      <button role="tab" aria-selected={view === 'projekt'} className={view === 'projekt' ? 'on' : ''} onClick={onProject}>Übersicht</button>
    </div>
  )
}

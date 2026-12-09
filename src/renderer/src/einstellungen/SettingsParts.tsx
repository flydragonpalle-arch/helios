// Bausteine für Einstellungen und Einrichtung: Obsidian und Gehirn.

import { useEffect, useState } from 'react'
import type { DetectedVault, ProviderCheck, Settings, VaultStatus } from '../../../shared/types'
import { helios } from '../api'
import { cleanError } from '../hilfen/errors'

export function VaultSection({ settings, onSettings, onReady }: {
  settings: Settings
  onSettings: (s: Settings) => void
  onReady?: () => void
}) {
  const [status, setStatus] = useState<VaultStatus | null>(null)
  const [detected, setDetected] = useState<DetectedVault[]>([])
  const [confirm, setConfirm] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  const refresh = async () => setStatus(await helios().vault.status())
  useEffect(() => {
    void refresh()
    void helios().vault.detect().then(setDetected)
  }, [settings.vaultPath])

  const choose = async (path: string | null) => {
    if (!path) return
    setErr('')
    setMsg('')
    onSettings(await helios().settings.update({ vaultPath: path }))
  }

  const setup = async () => {
    try {
      setErr('')
      const created = await helios().vault.setup()
      setMsg(created.length ? `Angelegt: ${created.join(', ')}` : 'Agent/ war bereits vollständig eingerichtet.')
      setConfirm(false)
      await refresh()
      onReady?.()
    } catch (e) {
      setErr(cleanError(e))
    }
  }

  return (
    <div className="set-block">
      <h3>Obsidian-Vault</h3>
      {detected.length > 0 && (
        <div className="choices">
          <span className="muted small">In Obsidian gefunden:</span>
          {detected.map((v) => (
            <label key={v.path} className="choice">
              <input type="radio" name="vault" checked={settings.vaultPath === v.path} onChange={() => void choose(v.path)} />
              <span className="mono">{v.path}</span>
            </label>
          ))}
        </div>
      )}
      <div className="row">
        <span className="mono path">{settings.vaultPath ?? 'kein Vault gewählt'}</span>
        <button className="ghost" onClick={async () => choose(await helios().vault.choose())}>Anderen Ordner wählen …</button>
      </div>
      {status?.configured && !status.exists && <div className="err-line">Ordner nicht gefunden.</div>}
      {status?.exists && status.agentFolderReady && <div className="ok-line">✓ Agent/ ist eingerichtet. Chats, Gedächtnis und Protokoll werden hier gespeichert.</div>}
      {status?.exists && !status.agentFolderReady && !confirm && (
        <button className="btn-primary" onClick={() => setConfirm(true)}>Agent/-Ordner einrichten …</button>
      )}
      {confirm && (
        <div className="confirm-box amber">
          <span className="cb-title">? bestätigung</span>
          <span>Helios legt in deinem Vault den Ordner <b>Agent/</b> an, mit Chats/, Gedächtnis/ (Vorlieben.md, Fakten.md), Projekte/, Protokoll/, Helios/Regeln.md und README.md. Bestehende Dateien werden nicht verändert, deine übrigen Notizen nicht angefasst.</span>
          <div className="cb-actions">
            <button className="btn-yes" onClick={() => void setup()}>[j] anlegen</button>
            <button className="btn-no" onClick={() => setConfirm(false)}>[n] abbrechen</button>
          </div>
        </div>
      )}
      {msg && <div className="ok-line">{msg}</div>}
      {err && <div className="err-line">{err}</div>}
    </div>
  )
}

export function BrainSection({ settings, onSettings }: { settings: Settings; onSettings: (s: Settings) => void }) {
  const [cc, setCc] = useState<ProviderCheck | null>(null)
  const [gm, setGm] = useState<ProviderCheck | null>(null)
  const [hasKey, setHasKey] = useState(false)
  const [key, setKey] = useState('')
  const [models, setModels] = useState<string[]>([])
  const [ccPath, setCcPath] = useState(settings.claudeCode.path)
  const [ccModel, setCcModel] = useState(settings.claudeCode.model)
  const [err, setErr] = useState('')

  useEffect(() => {
    void helios().providers.check('claude-code').then(setCc)
    void helios().secrets.status().then((s) => {
      setHasKey(s.geminiKey)
      if (s.geminiKey) void loadModels()
    })
  }, [])

  const loadModels = async () => {
    try {
      setModels(await helios().providers.geminiModels())
    } catch (e) {
      setGm({ ok: false, detail: cleanError(e) })
    }
  }

  const saveKey = async (value: string | null) => {
    try {
      setErr('')
      await helios().secrets.setGeminiKey(value)
      setKey('')
      setHasKey(Boolean(value))
      if (value) {
        const r = await helios().providers.check('gemini')
        setGm(r)
        if (r.ok) await loadModels()
      } else {
        setGm(null)
        setModels([])
      }
    } catch (e) {
      setErr(cleanError(e))
    }
  }

  const saveCc = async () => {
    onSettings(await helios().settings.update({ claudeCode: { path: ccPath.trim(), model: ccModel.trim() } }))
    setCc(await helios().providers.check('claude-code'))
  }

  return (
    <div className="set-block">
      <h3>Gehirn</h3>
      <div className="radio-row" role="radiogroup" aria-label="Standard-Gehirn">
        {(['claude-code', 'gemini'] as const).map((id) => (
          <label key={id} className="choice">
            <input type="radio" name="provider" checked={settings.provider === id} onChange={async () => onSettings(await helios().settings.update({ provider: id }))} />
            {id === 'claude-code' ? 'Claude Code (dein Claude-Abo)' : 'Gemini (kostenloses Kontingent)'}
          </label>
        ))}
      </div>

      <h4>Claude Code</h4>
      <div className={cc?.ok ? 'ok-line' : 'err-line'}>{cc ? (cc.ok ? `✓ ${cc.detail}` : `✗ ${cc.detail}`) : 'prüfe …'}</div>
      <div className="grid2">
        <label>Pfad (leer = automatisch)<input value={ccPath} onChange={(e) => setCcPath(e.target.value)} placeholder="/Users/…/.local/bin/claude" /></label>
        <label>Modell (leer = Standard)<input value={ccModel} onChange={(e) => setCcModel(e.target.value)} placeholder="z. B. sonnet oder opus" /></label>
      </div>
      <button className="ghost" onClick={() => void saveCc()}>Speichern und prüfen</button>
      <p className="muted small">Nicht angemeldet? Im Terminal <code className="ic">claude</code> starten und mit deinem Claude-Konto anmelden. Die Nutzung zählt gegen die Limits deines Abos.</p>

      <h4>Gemini</h4>
      <p className="muted small">
        Schlüssel kostenlos bei Google AI Studio erstellen:{' '}
        <button className="link" onClick={() => void helios().openExternal('https://aistudio.google.com/apikey')}>aistudio.google.com/apikey</button>.
        Im kostenlosen Kontingent darf Google Eingaben zur Verbesserung seiner Produkte nutzen.
      </p>
      {hasKey ? (
        <div className="row">
          <span className="ok-line">✓ Schlüssel sicher im Schlüsselbund gespeichert</span>
          <button className="ghost" onClick={() => void saveKey(null)}>Entfernen</button>
        </div>
      ) : (
        <form className="row" onSubmit={(e) => { e.preventDefault(); if (key.trim()) void saveKey(key) }}>
          <input type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder="Gemini-API-Schlüssel" aria-label="Gemini-API-Schlüssel" autoComplete="off" />
          <button type="submit" className="ghost" disabled={!key.trim()}>Speichern</button>
        </form>
      )}
      {gm && <div className={gm.ok ? 'ok-line' : 'err-line'}>{gm.ok ? `✓ ${gm.detail}` : `✗ ${gm.detail}`}</div>}
      {hasKey && (
        <div className="grid2">
          <label>
            Modell
            <select value={settings.gemini.model} onChange={async (e) => onSettings(await helios().settings.update({ gemini: { ...settings.gemini, model: e.target.value } }))}>
              {[settings.gemini.model, ...models.filter((m) => m !== settings.gemini.model)].map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
          <label className="check">
            <input type="checkbox" checked={settings.gemini.sendMemory} onChange={async (e) => onSettings(await helios().settings.update({ gemini: { ...settings.gemini, sendMemory: e.target.checked } }))} />
            Gedächtnis auch an Gemini senden
          </label>
        </div>
      )}
      {err && <div className="err-line">{err}</div>}
    </div>
  )
}

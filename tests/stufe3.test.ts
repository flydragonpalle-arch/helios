import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { HeliosEvents, InteractionAnswer } from '../src/shared/types'
import { HeliosCore } from '../src/main/kern/core'
import { sanitizeAnswer } from '../src/main/kern/antworten'
import type { Provider, ProviderRequest } from '../src/main/gehirn/types'
import { ChatStore, SettingsStore } from '../src/main/speicher/store'
import { VaultService, renderChatNote } from '../src/main/obsidian/vault'
import { addTasks, daysUntil, parseProjectNote, setGoal, setTaskDone } from '../src/main/projekte/projektdatei'
import { addCards, applyRatings, cardId, parseDeck, rateCard } from '../src/main/lernen/karteikarten'
import { buildSystemPrompt } from '../src/main/persoenlichkeit/prompt'

describe('Projektdatei', () => {
  const old = '# Mathe\n\nProjektnotizen von Helios.\n\n## Eigene Gedanken\n\n- [ ] keine Aufgabe, eigene Liste\n'
  it('liest alte Notizen ohne Eigenschaften', () => {
    expect(parseProjectNote(old)).toEqual({ goal: '', due: undefined, tasks: [] })
  })
  it('ergänzt Ziel, Termin und Aufgaben, ohne den Rest zu ändern', () => {
    let t = setGoal(old, 'Abi mit 12 Punkten', '2027-04-20')
    t = addTasks(t, [{ text: 'Analysis wiederholen', due: '2026-12-20' }, { text: '  Formelsammlung   besorgen ' }])
    t = addTasks(t, [{ text: 'Probeklausur' }])
    expect(t).toContain('# Mathe\n\nProjektnotizen von Helios.\n\n## Eigene Gedanken\n\n- [ ] keine Aufgabe, eigene Liste\n')
    expect(t.startsWith('---\ntyp: helios-projekt\nziel: "Abi mit 12 Punkten"\ntermin: 2027-04-20\n---\n')).toBe(true)
    const p = parseProjectNote(t)
    expect(p.goal).toBe('Abi mit 12 Punkten')
    expect(p.due).toBe('2027-04-20')
    expect(p.tasks).toEqual([
      { nr: 1, text: 'Analysis wiederholen', done: false, due: '2026-12-20' },
      { nr: 2, text: 'Formelsammlung besorgen', done: false, due: undefined },
      { nr: 3, text: 'Probeklausur', done: false, due: undefined }
    ])
    const r = setTaskDone(t, 2, true)
    expect(r.text).toContain('- [x] Formelsammlung besorgen')
    expect(parseProjectNote(r.text).tasks.filter((x) => x.done).map((x) => x.nr)).toEqual([2])
    expect(() => setTaskDone(t, 9, true)).toThrow(/9/)
  })
  it('Aufgaben unter der Überschrift, eingerückte Unterpunkte zählen nicht', () => {
    const t = '---\ntyp: helios-projekt\nziel: "x"\n---\n# P\n\n## Aufgaben\n- [x] eins\n  - [ ] unterpunkt\n- [ ] zwei · fällig 2026-01-02\n\n## Danach\n- [ ] nicht\n'
    expect(parseProjectNote(t).tasks.map((x) => x.text)).toEqual(['eins', 'zwei'])
    const added = addTasks(t, [{ text: 'drei' }])
    expect(added).toContain('- [ ] zwei · fällig 2026-01-02\n- [ ] drei\n\n## Danach')
  })
  it('prüft Datumsangaben', () => {
    expect(() => addTasks('# x', [{ text: 'a', due: 'morgen' }])).toThrow(/JJJJ-MM-TT/)
    expect(() => setGoal('# x', 'z', '20.12.2026')).toThrow()
    expect(daysUntil('2026-12-19', new Date(2026, 11, 9, 23, 0))).toBe(10)
  })
})

describe('Karteikarten (Leitner)', () => {
  const today = '2026-12-09'
  it('liest Karten, auch selbst geschriebene ohne Lernstand', () => {
    const t = '# K\n\n- Ableitung von x² :: 2x <!--helios:stufe=2,faellig=2026-12-12-->\n- sin\' :: cos\nKein Eintrag\n'
    const c = parseDeck('Analysis', t, today)
    expect(c).toEqual([
      { id: cardId('Analysis', 'Ableitung von x²'), stapel: 'Analysis', frage: 'Ableitung von x²', antwort: '2x', stufe: 2, faellig: '2026-12-12' },
      { id: cardId('Analysis', "sin'"), stapel: 'Analysis', frage: "sin'", antwort: 'cos', stufe: 0, faellig: today }
    ])
  })
  it('Intervalle: gewusst steigt, nochmal fällt zurück', () => {
    expect(rateCard({ stufe: 0 }, 3, today)).toEqual({ stufe: 1, faellig: '2026-12-10' })
    expect(rateCard({ stufe: 2 }, 3, today)).toEqual({ stufe: 3, faellig: '2026-12-16' })
    expect(rateCard({ stufe: 5 }, 3, today)).toEqual({ stufe: 5, faellig: '2027-01-08' })
    expect(rateCard({ stufe: 4 }, 2, today)).toEqual({ stufe: 4, faellig: '2026-12-10' })
    expect(rateCard({ stufe: 4 }, 1, today)).toEqual({ stufe: 0, faellig: '2026-12-10' })
  })
  it('legt an ohne Doppelte und schreibt Bewertungen in die Zeile', () => {
    let { text, added } = addCards('A', '# A\n', [{ frage: 'F1', antwort: 'A1' }, { frage: 'F1', antwort: 'x' }, { frage: 'F::2', antwort: 'A2' }], today)
    expect(added).toBe(2)
    expect(text).toContain('- F:2 :: A2 <!--helios:stufe=0,faellig=2026-12-09-->')
    text = applyRatings('A', text, new Map([[cardId('A', 'F1'), 3 as const]]), today)
    expect(text).toContain('- F1 :: A1 <!--helios:stufe=1,faellig=2026-12-10-->')
    expect(addCards('A', text, [{ frage: 'F1', antwort: 'neu' }], today).added).toBe(0)
  })
})

describe('Antworten aus der Oberfläche', () => {
  it('lässt nur gültige Formen durch', () => {
    expect(sanitizeAnswer({ kind: 'confirm', ok: 'ja' })).toEqual({ kind: 'confirm', ok: false })
    expect(sanitizeAnswer({ kind: 'plan', choice: 'egal' })).toEqual({ kind: 'plan', choice: 'nein' })
    expect(sanitizeAnswer({ kind: 'quiz', choice: 7, next: 'weiter' })).toEqual({ kind: 'quiz', choice: null, next: 'weiter' })
    expect(sanitizeAnswer({ kind: 'cards', ratings: [{ id: 'a#1', rating: 3 }, { id: 'b', rating: 9 }, null] })).toEqual({ kind: 'cards', ratings: [{ id: 'a#1', rating: 3 }] })
    expect(sanitizeAnswer('x')).toBeNull()
    expect(sanitizeAnswer({ kind: 'root' })).toBeNull()
  })
})

describe('Prompt Stufe 3', () => {
  const base = { rules: '# R', projectName: 'Mathe', now: new Date(2026, 11, 9), depth: 'normal' as const, memory: [], includeMemory: false }
  it('Planung und Projekte nur mit Werkzeugen, Erklär-Modus nur wenn an', () => {
    expect(buildSystemPrompt(base)).not.toContain('## Planung')
    const p = buildSystemPrompt({ ...base, tools: true, vault: true, projectBrief: 'Ziel: Abi', learnMode: true })
    expect(p).toContain('## Planung (fest)')
    expect(p).toContain('quiz_frage')
    expect(p).toContain('## Erklär-Modus (an)')
    expect(p).toContain('<daten quelle="Obsidian: Agent/Projekte/Mathe">\nZiel: Abi')
    expect(p).toContain('(2026-12-09)')
    expect(buildSystemPrompt({ ...base, tools: true, vault: false })).toContain('brauchen einen Obsidian-Vault')
  })
})

describe('Kern mit Plan, Quiz, Projekten und Karten', () => {
  let dir: string
  let vaultDir: string
  let settings: SettingsStore
  let core: HeliosCore
  let events: { event: keyof HeliosEvents; payload: any }[]
  let script: (req: ProviderRequest) => Promise<string>
  let answers: ((i: any) => InteractionAnswer | 'cancel')[]
  let system = ''

  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'helios-s3-'))
    vaultDir = await mkdtemp(path.join(os.tmpdir(), 'helios-s3v-'))
    settings = new SettingsStore(path.join(dir, 's.json'))
    await settings.load()
    await settings.update({ vaultPath: vaultDir })
    const vault = new VaultService(() => settings.get().vaultPath)
    await vault.ensureStructure()
    events = []
    answers = []
    const provider: Provider = {
      id: 'claude-code', label: 'x',
      async send(req) {
        system = req.system
        return script(req)
      }
    }
    core = new HeliosCore(settings, new ChatStore(path.join(dir, 'chats')), vault, { 'claude-code': provider, gemini: provider },
      (event, payload) => {
        events.push({ event, payload })
        if (event === 'agent:interaction' && (payload as any).interaction) {
          const i = (payload as any).interaction
          const a = answers.shift()?.(i) ?? 'cancel'
          setTimeout(() => (a === 'cancel' ? core.cancel() : core.answerInteraction(i.id, a)), 2)
        }
      },
      () => new Date(2026, 11, 9, 14, 30),
      { home: dir, workDir: path.join(dir, 'arbeit'), blockedDirs: [] })
  })
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
    await rm(vaultDir, { recursive: true, force: true })
  })

  it('kleiner Plan startet ohne Freigabe und wird live abgehakt', async () => {
    script = async (req) => {
      const r = await req.tools!.call('plan_erstellen', { titel: 'Reise planen', schritte: [{ text: 'Zug suchen' }, { text: 'Hotel suchen' }, { text: 'Zusammenfassen' }] })
      expect(r.text).toContain('Arbeite ihn jetzt ab')
      await req.tools!.call('plan_schritt', { nummer: 1, status: 'laeuft' })
      await req.tools!.call('plan_schritt', { nummer: 1, status: 'erledigt' })
      await req.tools!.call('plan_schritt', { nummer: 2, status: 'laeuft' })
      return 'Fertig.'
    }
    const chat = await core.createChat()
    await core.send(chat.id, 'Plane meine Reise')
    expect(events.some((e) => e.event === 'agent:interaction' && e.payload.interaction)).toBe(false)
    const plans = events.filter((e) => e.event === 'agent:plan').map((e) => e.payload.plan)
    expect(plans.length).toBeGreaterThanOrEqual(4)
    const saved = (await core.getChat(chat.id))!.messages[1]
    expect(saved.plan?.state).toBe('laeuft')
    expect(saved.plan?.steps.map((s) => s.status)).toEqual(['erledigt', 'offen', 'offen'])
    expect(saved.steps).toBeUndefined()
    const note = renderChatNote((await core.getChat(chat.id))!, 'Allgemein')
    expect(note).toContain('**Plan: Reise planen** (1/3)')
    expect(note).toContain('- [x] Zug suchen')
  })

  it('großer Plan wartet auf Freigabe; abgelehnt sperrt alle Werkzeuge', async () => {
    const six = Array.from({ length: 6 }, (_, i) => ({ text: `Schritt ${i + 1}` }))
    let after = ''
    script = async (req) => {
      const r = await req.tools!.call('plan_erstellen', { titel: 'Umbau', schritte: six })
      expect(r.text).toMatch(/abgelehnt/)
      after = (await req.tools!.call('rechnen', { ausdruck: '1+1' })).text
      return 'Okay.'
    }
    answers.push((i) => {
      expect(i.kind).toBe('plan')
      expect(i.reason).toBe('6 Schritte')
      return { kind: 'plan', choice: 'nein' }
    })
    const chat = await core.createChat()
    await core.send(chat.id, 'Bau alles um')
    expect(after).toMatch(/abgelehnt/)
    expect((await core.getChat(chat.id))!.messages[1].plan?.state).toBe('abgelehnt')
  })

  it('Plan ändern: Wunsch geht zurück an Helios; Gelb-Schritt verlangt Freigabe', async () => {
    let first = ''
    script = async (req) => {
      first = (await req.tools!.call('plan_erstellen', { titel: 'Skript', schritte: [{ text: 'Code schreiben' }, { text: 'Ausführen', gelb: true }] })).text
      const r = await req.tools!.call('plan_erstellen', { titel: 'Skript', schritte: [{ text: 'Code schreiben' }, { text: 'Ausführen', gelb: true }] })
      expect(r.text).toMatch(/freigegeben/)
      return 'ok'
    }
    answers.push(() => ({ kind: 'plan', choice: 'aendern', text: 'Bitte vorher testen' }))
    answers.push(() => ({ kind: 'plan', choice: 'ja' }))
    const chat = await core.createChat()
    await core.send(chat.id, 'Schreib ein Skript')
    expect(first).toContain('Bitte vorher testen')
    expect((await core.getChat(chat.id))!.messages[1].plan?.state).toBe('laeuft')
  })

  it('Quiz: Antworten zählen, Ergebnis landet in Obsidian', async () => {
    const results: string[] = []
    script = async (req) => {
      const q = (n: number) => ({ thema: 'Brüche', frage: `Frage ${n}`, antworten: ['1/2', '1/3', '2/3'], richtig: 'a', erklaerung: 'Weil.', nummer: n, gesamt: 3 })
      results.push((await req.tools!.call('quiz_frage', q(1))).text)
      results.push((await req.tools!.call('quiz_frage', q(2))).text)
      results.push((await req.tools!.call('quiz_frage', q(3))).text)
      return '1 von 2 richtig.'
    }
    answers.push(() => ({ kind: 'quiz', choice: 0, next: 'weiter' }))
    answers.push(() => ({ kind: 'quiz', choice: 2, next: 'stopp' }))
    const chat = await core.createChat()
    await core.send(chat.id, 'Quiz mich')
    expect(results[0]).toMatch(/Richtig\. Stand: 1 von 1/)
    expect(results[1]).toMatch(/Falsch \(gewählt: c, richtig: a\)\. Stand: 1 von 2.*beendet/)
    expect(results[2]).toMatch(/beendet/)
    const msg = (await core.getChat(chat.id))!.messages[1]
    expect(msg.quiz?.map((q) => q.gewaehlt)).toEqual([0, 2])
    const file = await readFile(path.join(vaultDir, 'Agent', 'Lernen', 'Quiz-Ergebnisse.md'), 'utf8')
    expect(file).toContain('| 2026-12-09 14:30 | Brüche | 1/2 (50 %) | Frage 2 |')
    expect(renderChatNote((await core.getChat(chat.id))!, 'Allgemein')).toContain('**Quiz: Brüche** 1 von 2 richtig')
  })

  it('Projekt: Lernplan als Aufgaben, Ziel im nächsten Prompt, Abhaken über die Oberfläche', async () => {
    const changed: string[] = []
    script = async (req) => {
      await req.tools!.call('projekt_anlegen', { name: 'Mathe-Abi', ziel: '12 Punkte', termin: '2027-04-20' })
      const r = await req.tools!.call('aufgaben_hinzufuegen', { projekt: 'mathe-abi', aufgaben: [{ text: 'Analysis', faellig: '2026-12-15' }, { text: 'Stochastik', faellig: '2027-01-10' }] })
      expect(r.text).toContain('2 Aufgaben zu Mathe-Abi')
      return 'Lernplan steht.'
    }
    const chat = await core.createChat()
    await core.send(chat.id, 'Lernplan bitte')
    for (const e of events) if (e.event === 'projects:changed') changed.push(e.payload.projectId)
    const p = settings.get().projects.find((x) => x.name === 'Mathe-Abi')!
    expect(changed).toContain(p.id)
    expect(settings.get().activeProjectId).toBe('allgemein')
    const info = await core.projectInfo(p.id)
    expect(info).toMatchObject({ goal: '12 Punkte', due: '2027-04-20', notePath: 'Agent/Projekte/Mathe-Abi/Mathe-Abi.md', vaultReady: true })
    expect(info.tasks.map((t) => t.text)).toEqual(['Analysis', 'Stochastik'])
    expect((await core.toggleTask(p.id, 1, true)).tasks[0].done).toBe(true)
    await writeFile(path.join(vaultDir, 'Agent', 'Projekte', 'Mathe-Abi', 'Formeln.md'), '# F')
    expect((await core.projectInfo(p.id)).files).toEqual(['Formeln.md'])

    script = async () => 'ok'
    const c2 = await core.createChat(p.id)
    await core.setLearnMode(c2.id, true)
    await core.send(c2.id, 'Was steht an?')
    expect(system).toContain('Ziel: 12 Punkte')
    expect(system).toContain('Termin: 2027-04-20 (in 132 Tagen)')
    expect(system).toContain('2. Stochastik · fällig 2027-01-10')
    expect(system).not.toContain('1. Analysis')
    expect(system).toContain('## Erklär-Modus (an)')
  })

  it('Karteikarten: anlegen, abfragen, Leitner-Stand gespeichert', async () => {
    let out = ''
    script = async (req) => {
      await req.tools!.call('karteikarten_anlegen', { stapel: 'Englisch', karten: [{ frage: 'dog', antwort: 'Hund' }, { frage: 'cat', antwort: 'Katze' }] })
      out = (await req.tools!.call('karteikarten_abfragen', {})).text
      return 'gut'
    }
    answers.push((i) => {
      expect(i.kind).toBe('cards')
      expect(i.cards).toHaveLength(2)
      return { kind: 'cards', ratings: [{ id: i.cards[0].id, rating: 3 }, { id: i.cards[1].id, rating: 1 }, { id: 'Fremd#123', rating: 3 }] }
    })
    expect(await core.dueCards()).toBe(0)
    const chat = await core.createChat()
    await core.send(chat.id, 'Karten')
    expect(out).toContain('2 von 2 Karten abgefragt: 1 gewusst, 0 schwer, 1 nochmal')
    const file = await readFile(path.join(vaultDir, 'Agent', 'Lernen', 'Karteikarten', 'Englisch.md'), 'utf8')
    expect(file).toContain('- dog :: Hund <!--helios:stufe=1,faellig=2026-12-10-->')
    expect(file).toContain('- cat :: Katze <!--helios:stufe=0,faellig=2026-12-10-->')
    expect(await core.dueCards()).toBe(0)
    expect(events.some((e) => e.event === 'learn:changed')).toBe(true)
  })

  it('Abbruch während eines Quiz beendet sauber', async () => {
    let r = ''
    script = async (req) => {
      r = (await req.tools!.call('quiz_frage', { thema: 'T', frage: 'F', antworten: ['a', 'b'], richtig: 'b', erklaerung: 'E' })).text
      return 'x'
    }
    answers.push(() => 'cancel')
    const chat = await core.createChat()
    await core.send(chat.id, 'Quiz')
    expect(r).toMatch(/Nicht beantwortet.*beendet/)
    expect(core.pendingInteraction()).toBeNull()
  })

  it('ohne Vault gibt es keine Projekt- und Lernwerkzeuge', async () => {
    await settings.update({ vaultPath: null })
    let names: string[] = []
    script = async (req) => {
      names = req.tools!.tools.map((t) => t.name)
      return 'x'
    }
    const chat = await core.createChat()
    await core.send(chat.id, 'Hi')
    expect(names).toContain('plan_erstellen')
    expect(names).not.toContain('projekt_anzeigen')
    expect(names).not.toContain('quiz_frage')
  })
})

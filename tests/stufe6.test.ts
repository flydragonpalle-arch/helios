// Stufe 6: Befehle im Eingabefeld.

import { describe, expect, it } from 'vitest'
import { COMMANDS, isCommand, parseCommand, suggest } from '../src/renderer/src/befehle/befehle'

describe('Befehle', () => {
  it('erkennt Befehle nur mit / am Anfang und einzeilig', () => {
    expect(isCommand('/settings')).toBe(true)
    expect(isCommand('  //history')).toBe(true)
    expect(isCommand('Wie spät ist es? /help')).toBe(false)
    expect(isCommand('/help\nmehr')).toBe(false)
  })

  it('versteht Namen, deutsche Aliase, Füllwörter und doppelte Slashes', () => {
    expect(parseCommand('/settings')?.cmd.id).toBe('settings')
    expect(parseCommand('/open settings')?.cmd.id).toBe('settings')
    expect(parseCommand('//search history')?.cmd.id).toBe('history')
    expect(parseCommand('/verlauf')?.cmd.id).toBe('history')
    expect(parseCommand('/Abo')?.cmd.id).toBe('usage')
    expect(parseCommand('/running')?.cmd.id).toBe('panel')
    expect(parseCommand('/ai gemini')).toMatchObject({ cmd: { id: 'ai' }, arg: 'gemini' })
    expect(parseCommand('/gibtsnicht')).toBeNull()
    expect(parseCommand('kein befehl')).toBeNull()
  })

  it('schlägt passende Befehle vor, genaue Treffer zuerst', () => {
    expect(suggest('/')).toHaveLength(COMMANDS.length)
    expect(suggest('/se')[0].id).toBe('settings')
    expect(suggest('/hi').map((c) => c.id)).toContain('history')
    expect(suggest('/börse')[0].id).toBe('stocks')
    expect(suggest('/zzz')).toEqual([])
    expect(suggest('hallo')).toEqual([])
  })

  it('hat eindeutige Namen und Aliase', () => {
    const all = COMMANDS.flatMap((c) => [c.id, ...c.aliases])
    expect(new Set(all).size).toBe(all.length)
  })
})

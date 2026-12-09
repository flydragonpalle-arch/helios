// Rechner: wertet mathematische Ausdrücke sicher aus (kein eval).
// Erlaubt: + - * / ^ %, Klammern, Zahlen mit Dezimalpunkt, pi, e und
// die Funktionen in FUNCS (Argumente mit Komma getrennt). Beispiel: "sqrt(2) * 3^2 + max(1, 4)"

const FUNCS: Record<string, (...a: number[]) => number> = {
  sqrt: Math.sqrt, abs: Math.abs, round: (x, d = 0) => Math.round(x * 10 ** d) / 10 ** d,
  floor: Math.floor, ceil: Math.ceil, ln: Math.log, log: Math.log10, log2: Math.log2, exp: Math.exp,
  sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
  min: Math.min, max: Math.max, pow: Math.pow
}
const CONSTS: Record<string, number> = { pi: Math.PI, e: Math.E }

export function calculate(expr: string): number {
  const src = expr.replace(/[×·]/g, '*').replace(/÷/g, '/').trim()
  if (src.length > 500) throw new Error('Ausdruck zu lang')
  let i = 0
  const peek = () => src[i]
  const skip = () => { while (src[i] === ' ') i++ }
  const eat = (c: string) => { skip(); if (src[i] === c) { i++; return true } return false }

  function expression(): number {
    let v = term()
    for (;;) {
      if (eat('+')) v += term()
      else if (eat('-')) v -= term()
      else return v
    }
  }
  function term(): number {
    let v = power()
    for (;;) {
      if (eat('*')) v *= power()
      else if (eat('/')) v /= power()
      else if (eat('%')) v %= power()
      else return v
    }
  }
  function power(): number {
    const base = unary()
    return eat('^') ? base ** power() : base
  }
  function unary(): number {
    if (eat('-')) return -unary()
    if (eat('+')) return unary()
    return atom()
  }
  function atom(): number {
    skip()
    if (eat('(')) {
      const v = expression()
      if (!eat(')')) throw new Error('Klammer fehlt')
      return v
    }
    const num = /^\d+(\.\d+)?([eE][+-]?\d+)?/.exec(src.slice(i))
    if (num) { i += num[0].length; return Number(num[0]) }
    const id = /^[a-zA-Z_][a-zA-Z0-9_]*/.exec(src.slice(i))
    if (id) {
      i += id[0].length
      const name = id[0].toLowerCase()
      if (name in CONSTS && !(skip(), peek() === '(')) return CONSTS[name]
      const fn = FUNCS[name]
      if (!fn) throw new Error(`Unbekannt: ${id[0]}`)
      if (!eat('(')) throw new Error(`Klammer nach ${id[0]} fehlt`)
      const args: number[] = []
      if (!eat(')')) {
        do args.push(expression())
        while (eat(';') || eat(','))
        if (!eat(')')) throw new Error('Klammer fehlt')
      }
      return fn(...args)
    }
    throw new Error(`Unerwartetes Zeichen an Stelle ${i + 1}`)
  }

  const result = expression()
  skip()
  if (i < src.length) throw new Error(`Unerwartetes Zeichen an Stelle ${i + 1}`)
  if (!Number.isFinite(result)) throw new Error('Ergebnis ist keine endliche Zahl')
  return result
}

/** Ergebnis lesbar formatieren (deutsche Schreibweise, max. 10 Nachkommastellen). */
export function formatNumber(n: number): string {
  return n.toLocaleString('de-DE', { maximumFractionDigits: 10, useGrouping: true })
}

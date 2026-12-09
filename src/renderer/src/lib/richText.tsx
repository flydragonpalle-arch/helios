// Sparsames Markdown für den Terminal-Chat. Baut React-Elemente,
// nie HTML-Strings: Inhalte aus Antworten können so keinen Code einschleusen.

import { Fragment, type ReactNode } from 'react'

export type Block =
  | { kind: 'code'; lang: string; text: string }
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'list'; ordered: boolean; items: string[] }
  | { kind: 'para'; text: string }

export function parseBlocks(src: string): Block[] {
  const lines = src.replace(/\r\n/g, '\n').split('\n')
  const out: Block[] = []
  let para: string[] = []
  const flush = () => {
    if (para.length) out.push({ kind: 'para', text: para.join('\n') })
    para = []
  }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const fence = /^```\s*([\w+-]*)\s*$/.exec(line)
    if (fence) {
      flush()
      const body: string[] = []
      i++
      while (i < lines.length && !/^```\s*$/.test(lines[i])) body.push(lines[i++])
      out.push({ kind: 'code', lang: fence[1], text: body.join('\n') })
      continue
    }
    const h = /^(#{1,4})\s+(.*)$/.exec(line)
    if (h) {
      flush()
      out.push({ kind: 'heading', level: h[1].length, text: h[2] })
      continue
    }
    const li = /^\s*(?:([-*•])|(\d+)[.)])\s+(.*)$/.exec(line)
    if (li) {
      flush()
      const ordered = Boolean(li[2])
      const last = out[out.length - 1]
      if (last && last.kind === 'list' && last.ordered === ordered) last.items.push(li[3])
      else out.push({ kind: 'list', ordered, items: [li[3]] })
      continue
    }
    if (!line.trim()) {
      flush()
      continue
    }
    para.push(line)
  }
  flush()
  return out
}

const INLINE = /(`[^`\n]+`|\*\*[^*\n]+\*\*|\[sicher\]|\[unsicher\]|^Hinweis:)/g

export function Inline({ text }: { text: string }): ReactNode {
  const parts = text.split(INLINE)
  return (
    <>
      {parts.map((p, i) => {
        if (!p) return null
        if (p.startsWith('`') && p.endsWith('`') && p.length > 2) return <code key={i} className="ic">{p.slice(1, -1)}</code>
        if (p.startsWith('**') && p.endsWith('**') && p.length > 4) return <strong key={i}>{p.slice(2, -2)}</strong>
        if (p === '[sicher]') return <span key={i} className="tag-sure">[sicher]</span>
        if (p === '[unsicher]') return <span key={i} className="tag-unsure">[unsicher]</span>
        if (p === 'Hinweis:') return <span key={i} className="tag-hint">Hinweis:</span>
        return <Fragment key={i}>{p}</Fragment>
      })}
    </>
  )
}

export function RichText({ text }: { text: string }): ReactNode {
  return (
    <div className="rt">
      {parseBlocks(text).map((b, i) => {
        switch (b.kind) {
          case 'code':
            return (
              <pre key={i} className="rt-code" data-lang={b.lang || undefined}>
                <code>{b.text}</code>
              </pre>
            )
          case 'heading':
            return <div key={i} className={`rt-h rt-h${b.level}`}><Inline text={b.text} /></div>
          case 'list': {
            const Tag = b.ordered ? 'ol' : 'ul'
            return <Tag key={i}>{b.items.map((it, j) => <li key={j}><Inline text={it} /></li>)}</Tag>
          }
          default:
            return <p key={i}><Inline text={b.text} /></p>
        }
      })}
    </div>
  )
}

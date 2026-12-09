import { useState } from 'react'
import type { InteractionAnswer, QuizItem } from '../../../shared/types'
import { useKeys } from '../hilfen/tasten'
import { RichText } from '../chat/richText'

const L = ['a', 'b', 'c', 'd']

/** Goldene Quiz-Box: [a]–[d] wählen, dann [w] weiter, [e] genauer erklären oder [s] beenden. */
export function QuizBox({ id, item, score, onAnswer }: {
  id: string
  item: QuizItem
  /** Bisher richtig / beantwortet in diesem Quiz */
  score: { richtig: number; beantwortet: number }
  onAnswer: (id: string, a: InteractionAnswer) => void
}) {
  const [chosen, setChosen] = useState<number | null>(null)
  const send = (next: 'weiter' | 'erklaeren' | 'stopp') => onAnswer(id, { kind: 'quiz', choice: chosen, next })
  useKeys((k) => {
    const i = L.indexOf(k)
    if (chosen === null && i >= 0 && i < item.antworten.length) setChosen(i)
    else if (chosen !== null && k === 'w') send('weiter')
    else if (chosen !== null && k === 'e') send('erklaeren')
    else if (k === 's') send('stopp')
    else return
    return true
  })
  const right = chosen !== null && chosen === item.richtig
  const pos = item.nummer ? `Frage ${item.nummer}${item.gesamt ? ` von ${item.gesamt}` : ''}` : `Frage ${score.beantwortet + 1}`
  const nowScore = chosen === null ? score : { richtig: score.richtig + (right ? 1 : 0), beantwortet: score.beantwortet + 1 }
  return (
    <div className="quiz" role="group" aria-label={`Quiz: ${item.thema}`}>
      <div className="q-head">
        <span>[quiz] {item.thema}</span>
        <span>{pos}{nowScore.beantwortet ? ` · ${nowScore.richtig} richtig` : ''}</span>
      </div>
      {item.einleitung && <div className="q-intro"><RichText text={item.einleitung} /></div>}
      <div className="q-frage"><RichText text={item.frage} /></div>
      <div className="answers">
        {item.antworten.map((a, i) => {
          const cls = chosen === null ? '' : i === item.richtig ? ' right' : i === chosen ? ' wrong' : ' dim'
          return (
            <button key={i} className={`ans${cls}`} disabled={chosen !== null} onClick={() => setChosen(i)}>
              <span className="ans-key">[{L[i]}]</span> {a}
            </button>
          )
        })}
      </div>
      {chosen !== null && (
        <div className={`q-explain ${right ? 'ok' : 'bad'}`} role="status">
          <b>{right ? 'Richtig.' : `Nicht ganz: richtig ist [${L[item.richtig]}].`}</b> <RichText text={item.erklaerung} />
        </div>
      )}
      <div className="cb-actions">
        {chosen === null ? (
          <>
            <span className="muted small">Taste a{item.antworten.length > 1 ? `–${L[item.antworten.length - 1]}` : ''} oder klicken</span>
            <button className="btn-no" onClick={() => send('stopp')}>[s] quiz beenden</button>
          </>
        ) : (
          <>
            <button className="btn-yes" onClick={() => send('weiter')}>[w] weiter</button>
            <button className="btn-no" onClick={() => send('erklaeren')}>[e] genauer erklären</button>
            <button className="btn-no" onClick={() => send('stopp')}>[s] beenden</button>
          </>
        )}
      </div>
    </div>
  )
}

/** Beantwortete Fragen bleiben kompakt im Chat stehen. */
export function QuizHistory({ items }: { items: QuizItem[] }) {
  if (!items.length) return null
  const answered = items.filter((q) => q.gewaehlt !== undefined && q.gewaehlt >= 0)
  const right = answered.filter((q) => q.gewaehlt === q.richtig).length
  const themes = [...new Set(items.map((q) => q.thema))].join(', ')
  return (
    <details className="quiz-history">
      <summary>
        <span className="qh-title">[quiz] {themes}</span> <span className="qh-score">{right} von {answered.length} richtig</span>
      </summary>
      {items.map((q) => {
        const none = q.gewaehlt === undefined || q.gewaehlt < 0
        const ok = !none && q.gewaehlt === q.richtig
        return (
          <div key={q.id} className="qh-row">
            <span className={`qh-mark ${none ? 'none' : ok ? 'ok' : 'bad'}`}>{none ? '[–]' : ok ? '[richtig]' : '[falsch]'}</span>{' '}
            <span>{q.frage}</span>
            {!ok && <div className="qh-sub">richtig: [{L[q.richtig]}] {q.antworten[q.richtig]}{!none && <> · deine: [{L[q.gewaehlt!]}] {q.antworten[q.gewaehlt!]}</>}</div>}
            <div className="qh-sub muted">{q.erklaerung}</div>
          </div>
        )
      })}
    </details>
  )
}

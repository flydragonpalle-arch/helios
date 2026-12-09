import { useState } from 'react'
import type { CardRating, Flashcard, InteractionAnswer } from '../../../shared/types'
import { useKeys } from '../hilfen/tasten'

/** Karteikarten-Abfrage: [leertaste] umdrehen, dann [1] nochmal, [2] schwer, [3] gewusst. */
export function CardsBox({ id, cards, onAnswer }: { id: string; cards: Flashcard[]; onAnswer: (id: string, a: InteractionAnswer) => void }) {
  const [i, setI] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const [ratings, setRatings] = useState<{ id: string; rating: CardRating }[]>([])
  const card = cards[i]
  const finish = (r = ratings) => onAnswer(id, { kind: 'cards', ratings: r })
  const rate = (rating: CardRating) => {
    const next = [...ratings, { id: card.id, rating }]
    setRatings(next)
    if (i + 1 >= cards.length) finish(next)
    else {
      setI(i + 1)
      setFlipped(false)
    }
  }
  useKeys((k) => {
    if (k === 'space' || k === 'enter') {
      if (!flipped) setFlipped(true)
      return true
    }
    if (flipped && (k === '1' || k === '2' || k === '3')) {
      rate(Number(k) as CardRating)
      return true
    }
    if (k === 'b') {
      finish()
      return true
    }
  })
  if (!card) return null
  return (
    <div className="cards-box" role="group" aria-label="Karteikarten">
      <button className={`flashcard${flipped ? ' flipped' : ''}`} onClick={() => setFlipped(true)} aria-label={flipped ? 'Antwort' : 'Karte umdrehen'}>
        <span className="fc-front">{card.frage}</span>
        {flipped && <span className="fc-back">{card.antwort}</span>}
        <small>
          Karte {i + 1} von {cards.length} · {card.stapel} · Stufe {card.stufe}
          {!flipped && ' · [leertaste] umdrehen'}
        </small>
      </button>
      <div className="cb-actions fc-actions">
        {flipped ? (
          <>
            <button className="btn-no" onClick={() => rate(1)}>[1] nochmal</button>
            <button className="btn-no" onClick={() => rate(2)}>[2] schwer</button>
            <button className="btn-yes" onClick={() => rate(3)}>[3] gewusst</button>
          </>
        ) : (
          <button className="btn-yes" onClick={() => setFlipped(true)}>[leertaste] umdrehen</button>
        )}
        <button className="act" onClick={() => finish()}>[b] beenden</button>
      </div>
    </div>
  )
}

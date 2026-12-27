import { cardName, cardValue, powerOf, type Card as CardCode, type Power } from '../shared/protocol'
import './card.css'

export const POWER_LABEL: Record<Power, string> = { peek: 'Peek', spy: 'Spy', swap: 'Swap' }

/** The pill under a face: its power, or the value of a king (0 = red, 13 = black). Other cards: none. */
function tagOf(card: CardCode): { text: string; kind: string; spoken: string } | null {
  const power = powerOf(card)
  if (power) return { text: POWER_LABEL[power], kind: power, spoken: POWER_LABEL[power] }
  const v = cardValue(card)
  if (v === 0 || v === 13) return { text: String(v), kind: v ? 'thirteen' : 'zero', spoken: `worth ${v}` }
  return null
}

interface Props {
  /** The card if known to me, else null. */
  card: CardCode | null
  /** Show the face. Defaults to true whenever the card is known; pass false to force the back. */
  faceUp?: boolean
  selected?: boolean
  /** Brief pulse, e.g. a position just peeked/swapped. */
  highlighted?: boolean
  disabled?: boolean
  onClick?: () => void
  size?: 'sm' | 'md' | 'lg'
  /** Accessible name, e.g. "Sam's card 2". Card name and power are appended when the face is shown. */
  label?: string
}

export function Card({ card, faceUp, selected, highlighted, disabled, onClick, size = 'md', label }: Props) {
  const face = card !== null && faceUp !== false ? card : null
  const tag = face && tagOf(face)
  const what = face ? `${cardName(face)}${tag ? `, ${tag.spoken}` : ''}` : 'face down'
  const ariaLabel = label ? `${label}: ${what}` : `Card ${what}`

  const className = ['card', `card-${size}`, face ? 'card-face' : 'card-back', selected && 'is-selected', highlighted && 'is-highlighted', disabled && 'is-disabled']
    .filter(Boolean)
    .join(' ')

  const content = (
    <>
      {face ? (
        <img src={`/cards/${face}.svg`} alt={cardName(face)} loading="lazy" draggable={false} />
      ) : (
        <img src="/cards/back.svg" alt="" draggable={false} />
      )}
      {tag && (
        <span className={`card-tag card-tag-${tag.kind}`} aria-hidden>
          {tag.text}
        </span>
      )}
    </>
  )

  if (!onClick) {
    return (
      <div className={className} role="img" aria-label={ariaLabel}>
        {content}
      </div>
    )
  }
  return (
    <button type="button" className={className} onClick={onClick} disabled={disabled} aria-label={ariaLabel} aria-pressed={selected}>
      {content}
    </button>
  )
}

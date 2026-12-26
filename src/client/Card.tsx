import { powerOf, type Power } from '../shared/protocol'
import './card.css'

export const POWER_LABEL: Record<Power, string> = { peek: 'Peek', spy: 'Spy', swap: 'Swap' }

interface Props {
  /** Value if known to me, else null. */
  card: number | null
  /** Show the face. Defaults to true whenever the value is known; pass false to force the back. */
  faceUp?: boolean
  selected?: boolean
  /** Brief pulse, e.g. a position just peeked/swapped. */
  highlighted?: boolean
  disabled?: boolean
  onClick?: () => void
  size?: 'sm' | 'md' | 'lg'
  /** Accessible name, e.g. "Sam's card 2". Value/power is appended when the face is shown. */
  label?: string
}

export function Card({ card, faceUp, selected, highlighted, disabled, onClick, size = 'md', label }: Props) {
  const showFace = card !== null && faceUp !== false
  const power = showFace ? powerOf(card) : null
  const what = showFace ? `${card}${power ? `, ${POWER_LABEL[power]}` : ''}` : 'face down'
  const ariaLabel = label ? `${label}: ${what}` : `Card ${what}`

  const className = [
    'card',
    `card-${size}`,
    showFace ? `card-face card-${card}` : 'card-back',
    power && 'has-power',
    selected && 'is-selected',
    highlighted && 'is-highlighted',
    disabled && 'is-disabled',
  ]
    .filter(Boolean)
    .join(' ')

  const content = showFace && (
    <>
      <span className="card-corner" aria-hidden>
        {card}
      </span>
      <span className="card-num" aria-hidden>
        {card}
      </span>
      {power && (
        <span className={`card-power card-power-${power}`} aria-hidden>
          {POWER_LABEL[power]}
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

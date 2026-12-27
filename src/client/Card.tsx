import { cardName, type Card as CardCode } from '../shared/protocol'
import './card.css'

interface Props {
  /** The card if known to me, else null (shows the back). */
  card: CardCode | null
  selected?: boolean
  /** Last move: an outline that fades. */
  highlighted?: boolean
  /** Peeked/spied: an outline that holds while the face is shown. */
  revealed?: boolean
  /** Not a target right now: dimmed. */
  disabled?: boolean
  onClick?: () => void
  size?: 'sm' | 'md' | 'lg' | 'hand'
  /** Position for screen readers, e.g. "Sam’s card 2". The card name is appended. */
  label?: string
}

export function Card({ card, selected, highlighted, revealed, disabled, onClick, size = 'md', label }: Props) {
  const what = card ? cardName(card) : 'face down'
  const ariaLabel = label ? `${label}: ${what}` : card ? what : 'Face-down card'
  const className = ['card', `card-${size}`, selected && 'is-selected', highlighted && 'is-highlighted', revealed && 'is-revealed', disabled && 'is-disabled']
    .filter(Boolean)
    .join(' ')
  const img = <img src={card ? `/cards/${card}.svg` : '/cards/back.svg'} alt="" draggable={false} />

  if (!onClick)
    return (
      <div className={className} role="img" aria-label={ariaLabel}>
        {img}
      </div>
    )
  return (
    <button type="button" className={className} onClick={onClick} disabled={disabled} aria-label={ariaLabel} aria-pressed={selected}>
      {img}
    </button>
  )
}

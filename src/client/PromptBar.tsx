import type { ReactNode } from 'react'
import { cardName, type GameView, type Power, type RoomView } from '../shared/protocol'
import { POWER_LABEL } from './Card'

/** Local table mode while it's my turn: choosing slots to replace with the discard or my drawn card. */
export type Mode = 'idle' | 'takeDiscard' | 'exchange'

/** Is there anything the current player can use this power on? (Swap can't touch the Cabo caller.) */
export function hasTarget(g: GameView, meId: string, power: Power): boolean {
  const me = g.players.find(p => p.id === meId)
  const others = g.players.filter((p, seat) => p.id !== meId && !p.left && (power !== 'swap' || seat !== g.caboBy))
  if (power === 'peek') return !!me?.hand.some(s => !s.faceUp)
  if (power === 'spy') return others.some(p => p.hand.some(s => !s.faceUp))
  return !!me?.hand.length && others.some(p => p.hand.length > 0)
}

const list = (names: string[]) => (names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`)

/** What's happening and what I can do right now: a short title, one instruction line and an optional hint. */
export interface Prompt {
  title: string
  text: string
  hint?: string
  mine: boolean
}

export function promptFor(room: RoomView, mode: Mode, selected: number): Prompt {
  const g = room.game!
  const me = g.players.find(p => p.id === room.you)
  const cur = g.players[g.current]
  const t = g.turn
  const deckOut = g.deckOut ? 'The deck is empty — the round ends after this turn.' : undefined
  const swapIn = 'Tap the card(s) it replaces, then “Swap in”.'

  if (!me || me.left) return { title: 'You’re watching', text: 'You were removed from this game. You can still watch.', mine: false }

  if (g.phase === 'peek') {
    if (!me.peeked)
      return {
        title: 'Look at two cards',
        text: selected === 2 ? 'Tap “Peek” to look at them.' : `Tap 2 of your cards to look at (${selected}/2).`,
        hint: 'You only get to look once — remember them!',
        mine: true,
      }
    const waiting = g.players.filter(p => !p.left && !p.peeked).map(p => p.name)
    return {
      title: 'Waiting for others',
      text: waiting.length ? `${list(waiting)} ${waiting.length > 1 ? 'are' : 'is'} still peeking…` : 'Starting…',
      hint: 'Remember your cards — they’ll be hidden again.',
      mine: false,
    }
  }

  if (cur.id !== me.id) {
    const online = room.players.find(p => p.id === cur.id)?.online
    if (!online)
      return {
        title: `${cur.name} is offline`,
        text: 'Waiting for them to come back.',
        hint: room.you === room.hostId ? `You’re the host: you can remove ${cur.name} so the game goes on.` : undefined,
        mine: false,
      }
    const title = g.caboBy !== null ? `${cur.name}’s last turn` : `${cur.name}’s turn`
    if (t.step === 'drawn') return { title, text: 'Drew a card and is deciding…', hint: deckOut, mine: false }
    if (t.step === 'power') return { title, text: `Using ${POWER_LABEL[t.power]}…`, hint: deckOut, mine: false }
    return { title, text: 'Deciding… wait for your turn.', hint: deckOut, mine: false }
  }

  if (t.step === 'start') {
    const top = g.discardTop && cardName(g.discardTop)
    if (mode === 'takeDiscard') return { title: `Take the ${top}`, text: swapIn, hint: 'Tap the discard pile again to cancel.', mine: true }
    return g.caboBy === null
      ? {
          title: 'Your turn',
          text: top ? `Draw a card, take the ${top}, or call Cabo.` : 'Draw a card or call Cabo.',
          mine: true,
        }
      : { title: 'Your last turn', text: top ? `Draw a card or take the ${top}.` : 'Draw a card.', mine: true }
  }
  if (t.step === 'drawn') {
    const drawn = t.card && cardName(t.card)
    if (mode === 'exchange') return { title: `Swap in the ${drawn}`, text: swapIn, hint: deckOut, mine: true }
    return { title: `You drew the ${drawn}`, text: 'Discard it or swap it into your hand.', hint: deckOut, mine: true }
  }
  const P = POWER_LABEL[t.power]
  if (!hasTarget(g, me.id, t.power)) return { title: `Nothing to ${P.toLowerCase()}`, text: `Tap “Skip ${P}” to end your turn.`, hint: deckOut, mine: true }
  if (t.power === 'peek') return { title: 'Peek', text: 'Tap one of your face-down cards to look at it.', hint: 'Or skip.', mine: true }
  if (t.power === 'spy') return { title: 'Spy', text: 'Tap another player’s face-down card to look at it.', hint: 'Or skip.', mine: true }
  return selected
    ? { title: 'Swap', text: 'Now tap the other player’s card to trade with.', hint: 'Tap your card again to change it.', mine: true }
    : { title: 'Swap', text: 'Tap one of your cards first, then another player’s card.', hint: 'Neither card is shown. Or skip.', mine: true }
}

export function PromptBar({ title, text, hint, mine, children }: Prompt & { children?: ReactNode }) {
  return (
    <header className={`prompt-bar${mine ? ' is-mine' : ''}`}>
      <div role="status" aria-live="polite">
        <p className="prompt-title">{title}</p>
        <p className="prompt-text">{text}</p>
        {hint && <p className="prompt-hint">{hint}</p>}
      </div>
      {children}
    </header>
  )
}

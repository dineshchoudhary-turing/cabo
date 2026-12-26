import type { ReactNode } from 'react'
import type { GameView, Power, RoomView } from '../shared/protocol'
import { POWER_LABEL } from './Card'

/** Local table mode while it's my turn: choosing slots to replace with the discard or my drawn card. */
export type Mode = 'idle' | 'takeDiscard' | 'exchange'

/** "a 9" / "an 8" / "an 11". */
export const aCard = (n: number | null) => `${n === 8 || n === 11 ? 'an' : 'a'} ${n}`

/** Is there anything the current player can use this power on? (Swap can't touch the Cabo caller.) */
export function hasTarget(g: GameView, meId: string, power: Power): boolean {
  const me = g.players.find(p => p.id === meId)
  const others = g.players.filter((p, seat) => p.id !== meId && !p.left && (power !== 'swap' || seat !== g.caboBy))
  if (power === 'peek') return !!me?.hand.some(s => !s.faceUp)
  if (power === 'spy') return others.some(p => p.hand.some(s => !s.faceUp))
  return !!me?.hand.length && others.some(p => p.hand.length > 0)
}

const list = (names: string[]) => (names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`)

/** What's happening and what I can do right now, in one line (+ an optional hint). */
export function promptFor(room: RoomView, mode: Mode, selected: number): { text: string; sub?: string; mine: boolean } {
  const g = room.game!
  const me = g.players.find(p => p.id === room.you)
  const cur = g.players[g.current]
  const t = g.turn
  const lastTurns = g.caboBy !== null ? 'Last turns: ' : ''
  const deckOut = g.deckOut ? 'The deck is empty — the round ends after this turn.' : undefined

  if (!me || me.left) return { text: 'You were removed from this game. You can still watch.', mine: false }

  if (g.phase === 'peek') {
    if (!me.peeked)
      return {
        text: selected === 2 ? 'Tap “Peek” to look at your 2 cards' : `Pick 2 of your cards to look at (${selected}/2)`,
        sub: 'You only get to look once — remember them!',
        mine: true,
      }
    const waiting = g.players.filter(p => !p.left && !p.peeked).map(p => p.name)
    return { text: `Waiting for ${list(waiting) || 'others'} to peek…`, sub: 'Remember your cards — they’ll be hidden again.', mine: false }
  }

  if (cur.id !== me.id) {
    const online = room.players.find(p => p.id === cur.id)?.online
    if (!online)
      return {
        text: `${cur.name} is offline — waiting for them to come back`,
        sub: room.you === room.hostId ? `You’re the host: you can remove ${cur.name} so the game goes on.` : undefined,
        mine: false,
      }
    if (t.step === 'drawn') return { text: `${lastTurns}${cur.name} drew a card and is deciding…`, sub: deckOut, mine: false }
    if (t.step === 'power') return { text: `${cur.name} is using ${POWER_LABEL[t.power]}…`, sub: deckOut, mine: false }
    return { text: `${lastTurns}${cur.name} is deciding…`, sub: 'Wait for your turn.', mine: false }
  }

  if (t.step === 'start') {
    if (mode === 'takeDiscard')
      return { text: `Take the ${g.discardTop}: tap the card(s) it replaces, then “Swap in”`, sub: 'Tap the discard pile again to cancel.', mine: true }
    return g.caboBy === null
      ? {
          text: 'Your turn — draw from the deck, take the discard, or call Cabo',
          sub: 'Call Cabo if you think your hand is the lowest: everyone else gets one last turn, then the round ends.',
          mine: true,
        }
      : { text: 'Your last turn — draw from the deck or take the discard', mine: true }
  }
  if (t.step === 'drawn') {
    if (mode === 'exchange') return { text: `Tap the card(s) your ${t.card} replaces, then “Swap in”`, sub: deckOut, mine: true }
    return { text: `You drew ${aCard(t.card)} — discard it or swap it into your hand`, sub: deckOut, mine: true }
  }
  if (!hasTarget(g, me.id, t.power))
    return { text: `Nothing to use ${POWER_LABEL[t.power]} on — tap “Skip ${POWER_LABEL[t.power]}”`, sub: deckOut, mine: true }
  if (t.power === 'peek') return { text: 'Peek: tap one of your face-down cards to look at it', sub: 'Or skip.', mine: true }
  if (t.power === 'spy') return { text: 'Spy: tap another player’s face-down card to look at it', sub: 'Or skip.', mine: true }
  return selected
    ? { text: 'Swap: now tap the other player’s card to trade with', sub: 'Tap your card again to change it.', mine: true }
    : { text: 'Swap: tap one of your cards first, then another player’s card', sub: 'Neither card is shown. Or skip.', mine: true }
}

export function PromptBar({ text, sub, mine, children }: { text: string; sub?: string; mine: boolean; children?: ReactNode }) {
  return (
    <header className={`prompt-bar${mine ? ' is-mine' : ''}`}>
      <div role="status" aria-live="polite">
        <p className="prompt-text">{text}</p>
        {sub && <p className="prompt-sub">{sub}</p>}
      </div>
      {children}
    </header>
  )
}

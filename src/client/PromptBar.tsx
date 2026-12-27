import type { ReactNode } from 'react'
import { cardName, cardValue, powerOf, type GameView, type Power, type RoomView } from '../shared/protocol'

/** Local table mode while it's my turn: choosing slots to replace with the discard or my drawn card. */
export type Mode = 'idle' | 'takeDiscard' | 'exchange'

export const POWER_LABEL: Record<Power, string> = { peek: 'Peek', spy: 'Spy', swap: 'Swap' }

/** Is there anything the current player can use this power on? (Swap can't touch the Cabo caller.) */
export function hasTarget(g: GameView, meId: string, power: Power): boolean {
  const me = g.players.find(p => p.id === meId)
  const others = g.players.filter((p, seat) => p.id !== meId && !p.left && (power !== 'swap' || seat !== g.caboBy))
  if (power === 'peek') return !!me?.hand.some(s => !s.faceUp)
  if (power === 'spy') return others.some(p => p.hand.some(s => !s.faceUp))
  return !!me?.hand.length && others.some(p => p.hand.length > 0)
}

const list = (names: string[]) => (names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`)

const POWER_DETAIL: Record<Power, string> = {
  peek: 'Peek: look at one of your cards.',
  spy: 'Spy: look at one of another player’s cards.',
  swap: 'Swap: trade one of your cards with another player’s. Neither is shown.',
}
const ING: Record<Power, string> = { peek: 'peeking', spy: 'spying', swap: 'swapping' }
const NOTHING: Record<Power, string> = { peek: 'Nothing to peek', spy: 'Nothing to spy on', swap: 'Nothing to swap with' }

/** What's happening, in one title and at most one detail line (DESIGN.md §4). Buttons are built by Table. */
export interface Prompt {
  title: string
  text?: string
}

/** `mismatch`: 2+ selected cards are all face up and their values differ (face-down values aren't known here). */
export function promptFor(room: RoomView, mode: Mode, selected: number, mismatch = false): Prompt {
  const g = room.game!
  const me = g.players.find(p => p.id === room.you)
  if (!me || me.left) return { title: 'You were removed', text: 'You can still watch.' }

  if (g.phase === 'peek') {
    if (!me.peeked) return { title: 'Look at 2 of your cards', text: 'You only see them once.' }
    const waiting = g.players.filter(p => !p.left && !p.peeked).map(p => p.name)
    return { title: waiting.length ? `Waiting for ${list(waiting)}` : 'Starting…' }
  }

  const p = turnPrompt(room, mode, selected, mismatch)
  return { ...p, text: p.text ?? (g.deckOut ? 'Deck is empty. The round ends after this turn.' : undefined) }
}

function turnPrompt(room: RoomView, mode: Mode, selected: number, mismatch: boolean): Prompt {
  const g = room.game!
  const cur = g.players[g.current]
  const t = g.turn

  if (cur.id !== room.you) {
    if (!room.players.find(p => p.id === cur.id)?.online) return { title: `${cur.name} is offline` }
    if (t.step === 'drawn') return { title: `${cur.name} drew a card` }
    if (t.step === 'power') return { title: `${cur.name} is ${ING[t.power]}` }
    return { title: g.caboBy !== null ? `${cur.name}’s last turn` : `${cur.name}’s turn` }
  }

  if (mode !== 'idle')
    return {
      title: 'Tap the cards to replace',
      text: mismatch ? 'They don’t match: they’ll flip face up and you keep both.' : 'More than one only if they match.',
    }
  if (t.step === 'start') return { title: g.caboBy !== null ? 'Your last turn' : 'Your turn' }
  if (t.step === 'drawn') {
    const c = t.card!
    const pw = powerOf(c)
    const v = cardValue(c)
    const title = `You drew ${cardName(c)}`
    if (pw && hasTarget(g, room.you, pw)) return { title, text: POWER_DETAIL[pw] }
    if (pw) return { title, text: `Worth ${v}. Its power can’t be used now.` }
    if (v === 0) return { title, text: 'Worth 0, the best card.' }
    if (v === 13) return { title, text: 'Worth 13, the worst card.' }
    return { title, text: `Worth ${v}.` }
  }
  if (!hasTarget(g, room.you, t.power)) return { title: NOTHING[t.power] }
  if (t.power === 'peek') return { title: 'Peek: tap one of your cards' }
  if (t.power === 'spy') return { title: 'Spy: tap another player’s card' }
  return selected ? { title: 'Now tap theirs', text: 'Tap yours again to change it.' } : { title: 'Swap: tap one of your cards', text: 'Then one of theirs. Neither is shown.' }
}

/** The one place on the table that says what is happening and what I can do. `spoken`: screen-reader-only extra (reveals). */
export function PromptBar({ title, text, event, spoken, children }: Prompt & { event?: string; spoken?: string; children?: ReactNode }) {
  return (
    <section className="table-dock">
      <div role="status" aria-live="polite">
        {/* Always rendered so the title doesn't jump when the event line comes and goes. */}
        <p className="meta prompt-event">{event || '\u00a0'}</p>
        <h2 className="prompt-title">{title}</h2>
        {text && <p className="prompt-text">{text}</p>}
        {spoken && <p className="visually-hidden">{spoken}</p>}
      </div>
      {children && <div className="table-actions">{children}</div>}
    </section>
  )
}

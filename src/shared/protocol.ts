// Shared contract between the rules engine, the Durable Object server and the React client.
// Spec: docs/superpowers/specs/2026-12-26-cabo-online-design.md

export type Suit = 'S' | 'H' | 'D' | 'C'
export type Rank = 'A' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | 'J' | 'Q' | 'K'
export const SUITS: Suit[] = ['S', 'H', 'D', 'C']
export const RANKS: Rank[] = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']

/**
 * A real playing card from a standard 52-card deck, e.g. 'QH', '10S', 'KD'.
 * Cabo values: A=1, 2–10 face value, J=11, Q=12, red K (H/D)=0, black K (S/C)=13
 * → two 0s, four each of 1–12, two 13s. Compare cards by cardValue(), never by ===.
 */
export type Card = `${Rank}${Suit}`

export type PlayerId = string

export type Power = 'peek' | 'spy' | 'swap'

export const cardRank = (c: Card): Rank => c.slice(0, -1) as Rank
export const cardSuit = (c: Card): Suit => c.slice(-1) as Suit
export const isRed = (c: Card): boolean => cardSuit(c) === 'H' || cardSuit(c) === 'D'

export function cardValue(c: Card): number {
  const r = cardRank(c)
  if (r === 'A') return 1
  if (r === 'J') return 11
  if (r === 'Q') return 12
  if (r === 'K') return isRed(c) ? 0 : 13
  return Number(r)
}

// U+FE0E forces text (not emoji) glyphs on iOS.
const SUIT_SYMBOL: Record<Suit, string> = { S: '♠\uFE0E', H: '♥\uFE0E', D: '♦\uFE0E', C: '♣\uFE0E' }
/** Short display name, e.g. "Q♦", "10♠". */
export const cardName = (c: Card): string => cardRank(c) + SUIT_SYMBOL[cardSuit(c)]

/** By value: 7–8 peek, 9–10 spy, 11–12 (J, Q) swap, else null. */
export function powerOf(card: Card): Power | null {
  const v = cardValue(card)
  if (v === 7 || v === 8) return 'peek'
  if (v === 9 || v === 10) return 'spy'
  if (v === 11 || v === 12) return 'swap'
  return null
}

// ---------- Actions (client → server, inside { type: 'action' }) ----------

export type Action =
  /** Peek phase: choose exactly 2 distinct own slot indexes to look at. */
  | { t: 'initialPeek'; slots: [number, number] }
  /** Turn start: draw top of deck (only you see it). */
  | { t: 'draw' }
  /** Turn start: take top discard and exchange it for these own slots (≥1, distinct). */
  | { t: 'takeDiscard'; slots: number[] }
  /** Turn start: call Cabo. */
  | { t: 'cabo' }
  /** After draw: discard the drawn card. If it has a power, turn moves to 'power' step. */
  | { t: 'discardDrawn' }
  /** After draw: exchange drawn card for these own slots (≥1, distinct). */
  | { t: 'exchange'; slots: number[] }
  /** Power step: use the power. Shape must match the power. */
  | { t: 'usePower'; target: PowerTarget }
  /** Power step: decline to use the power. */
  | { t: 'skipPower' }

export type PowerTarget =
  | { power: 'peek'; slot: number }
  | { power: 'spy'; player: PlayerId; slot: number }
  | { power: 'swap'; mySlot: number; player: PlayerId; theirSlot: number }

// ---------- Engine state (server only — never sent to clients) ----------

export interface Slot {
  card: Card
  /** Face up = visible to everyone. */
  faceUp: boolean
}

export interface GamePlayer {
  id: PlayerId
  name: string
  hand: Slot[]
  total: number
  /** Exactly-100 → 50 reset already used this game. */
  resetUsed: boolean
  /** Removed by host; skipped in turn order, excluded from winning. */
  left: boolean
  /** Has done the initial peek this round. */
  peeked: boolean
  /** Round scores, one per finished round. */
  history: number[]
}

export type TurnStep =
  | { step: 'start' }
  | { step: 'drawn'; card: Card }
  | { step: 'power'; power: Power }

export interface Reveal {
  /** Who is allowed to see this. */
  to: PlayerId
  player: PlayerId
  slot: number
  card: Card
}

export interface GameEvent {
  seq: number
  text: string
  /** The actor, when `text` starts with their name. */
  by?: PlayerId
  /** Card positions to highlight briefly (never values). */
  highlight?: { player: PlayerId; slot: number }[]
}

export interface RoundResult {
  playerId: PlayerId
  hand: Card[]
  handTotal: number
  roundScore: number
  /** Human-readable score notes, e.g. "Called Cabo with lowest: 0", "+10 Cabo penalty", "Kamikaze!", "Hit 100 → reset to 50". */
  notes: string[]
  totalBefore: number
  totalAfter: number
}

export type GamePhase = 'peek' | 'turn' | 'roundEnd' | 'gameEnd'

export interface GameState {
  phase: GamePhase
  round: number
  /** Seat order; index = seat. */
  players: GamePlayer[]
  deck: Card[]
  /** Last element = top. */
  discard: Card[]
  /** Seat index of player to act (phase 'turn'). */
  current: number
  /** Seat index of this round's start player. */
  startSeat: number
  turn: TurnStep
  /** Seat index of Cabo caller this round, or null. */
  caboBy: number | null
  /** Set when the last deck card is drawn; round ends when this turn ends. */
  deckOut: boolean
  /** Private reveals: initial peeks (cleared when turns start) and the latest peek/spy (cleared on the next action). */
  reveals: Reveal[]
  events: GameEvent[]
  lastRound: RoundResult[] | null
  /** Set in phase 'gameEnd'. Multiple = shared win. */
  winners: PlayerId[]
}

// ---------- Views (server → client). Built by engine viewFor(); contains only what that player may see. ----------

export interface SlotView {
  /** Card value if face up, or (only for its owner during reveal windows) revealed; otherwise null. */
  card: Card | null
  faceUp: boolean
}

export interface PlayerView {
  id: PlayerId
  name: string
  hand: SlotView[]
  total: number
  resetUsed: boolean
  left: boolean
  peeked: boolean
  history: number[]
}

export interface GameView {
  phase: GamePhase
  round: number
  players: PlayerView[]
  deckCount: number
  discardTop: Card | null
  discardCount: number
  current: number
  startSeat: number
  /** For the current player: full step incl. drawn card. For others: drawn card hidden (card: null). */
  turn: { step: 'start' } | { step: 'drawn'; card: Card | null } | { step: 'power'; power: Power }
  caboBy: number | null
  deckOut: boolean
  /** Only reveals addressed to the viewer. */
  reveals: Omit<Reveal, 'to'>[]
  /** Last ~20 events. */
  events: GameEvent[]
  lastRound: RoundResult[] | null
  winners: PlayerId[]
}

// ---------- Room protocol over WebSocket at /ws/:CODE ----------

export interface RoomPlayer {
  id: PlayerId
  name: string
  online: boolean
}

export interface RoomView {
  code: string
  hostId: PlayerId
  you: PlayerId
  /** Seat order. */
  players: RoomPlayer[]
  /** null while in lobby. */
  game: GameView | null
}

export type ClientMsg =
  /** First message on every connection. create=true claims a fresh room (error 'taken' if it already has players). token resumes a seat; an unknown token (16+ chars) becomes the new seat's token, so a retried hello is safe. */
  | { type: 'hello'; name: string; token?: string; create?: boolean }
  /** Host only, lobby, 2–4 players. */
  | { type: 'start' }
  | { type: 'action'; action: Action }
  /** Host only, phase roundEnd. */
  | { type: 'nextRound' }
  /** Host only, phase gameEnd: new game, same players, scores reset. */
  | { type: 'playAgain' }
  /** Host only: remove an offline player. */
  | { type: 'kick'; playerId: PlayerId }

export type ErrorCode = 'taken' | 'notFound' | 'full' | 'started' | 'badName' | 'notHost' | 'illegal' | 'badMessage'

export type ServerMsg =
  | { type: 'welcome'; token: string; playerId: PlayerId }
  | { type: 'room'; room: RoomView }
  | { type: 'error'; code: ErrorCode; message: string }

export const MAX_PLAYERS = 4
export const MIN_PLAYERS = 2
/** Room code alphabet: no ambiguous letters (no I, L, O, 0, 1). */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ'
export const CODE_LENGTH = 4

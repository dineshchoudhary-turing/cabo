// Pure Cabo rules engine. No I/O. All randomness via the injected rng.
// Spec: docs/superpowers/specs/2026-12-26-cabo-online-design.md (section "Rules")
import { cardName, cardRank, cardValue, powerOf, RANKS, SUITS } from '../shared/protocol'
import type { Action, Card, GamePlayer, GameState, GameView, PlayerId, Power, RoundResult } from '../shared/protocol'

export type Rng = () => number
export type Result = { ok: true; state: GameState } | { ok: false; error: string }

const HAND_SIZE = 4
const MAX_EVENTS = 20
const POWER_TEXT: Record<Power, string> = {
  peek: 'look at one of their own cards',
  spy: "look at another player's card",
  swap: 'swap a card with another player',
}

/** Deterministic PRNG for tests and seeding. */
export function mulberry32(seed: number): Rng {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** The 52 real cards (every rank × suit). By cardValue: two 0s (red K), four each of 1–12, two 13s (black K). */
export function makeDeck(): Card[] {
  return RANKS.flatMap((r) => SUITS.map((s): Card => `${r}${s}`))
}

/** Fisher–Yates; returns a new array. */
export function shuffle(cards: Card[], rng: Rng): Card[] {
  const a = [...cards]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** Round 1, phase 'peek', random start seat, 4 cards each, top of deck flipped to discard. 2–4 players. */
export function newGame(players: { id: PlayerId; name: string }[], rng: Rng): GameState {
  if (players.length < 2 || players.length > 4) throw new Error('Cabo needs 2–4 players')
  const startSeat = Math.floor(rng() * players.length)
  const s: GameState = {
    phase: 'peek',
    round: 0,
    players: players.map(({ id, name }) => ({ id, name, hand: [], total: 0, resetUsed: false, left: false, peeked: false, history: [] })),
    deck: [],
    discard: [],
    current: startSeat,
    startSeat,
    turn: { step: 'start' },
    caboBy: null,
    deckOut: false,
    reveals: [],
    events: [],
    lastRound: null,
    winners: [],
  }
  deal(s, startSeat, rng)
  return s
}

/** Validate and apply one player action. Never mutates the input state. */
export function applyAction(state: GameState, playerId: PlayerId, action: Action): Result {
  const s = structuredClone(state)
  const error = apply(s, playerId, action)
  return error ? { ok: false, error } : { ok: true, state: s }
}

/** From phase 'roundEnd': deal a new round (phase 'peek'). Start seat = lowest last-round score, tie → first clockwise from previous start seat. */
export function nextRound(state: GameState, rng: Rng): GameState {
  if (state.phase !== 'roundEnd') return state
  const s = structuredClone(state)
  const n = s.players.length
  const score = (seat: number) => s.lastRound?.find((r) => r.playerId === s.players[seat].id)?.roundScore ?? Infinity
  // Walk clockwise starting just after the previous start seat (which comes last), keep the first lowest.
  let best = -1
  for (let i = 1; i <= n; i++) {
    const seat = (s.startSeat + i) % n
    if (s.players[seat].left) continue
    if (best === -1 || score(seat) < score(best)) best = seat
  }
  deal(s, best, rng)
  return s
}

/** Host removed a player: set aside their cards, mark left, skip them; if <2 active remain → phase 'gameEnd'.
 *  A finished game's result is final: in 'gameEnd' the game is left unchanged (the room still frees the seat). */
export function removePlayer(state: GameState, playerId: PlayerId): GameState {
  const seat = state.players.findIndex((p) => p.id === playerId)
  if (seat === -1 || state.players[seat].left || state.phase === 'gameEnd') return state
  const s = structuredClone(state)
  const p = s.players[seat]
  p.left = true
  p.hand = []
  s.reveals = s.reveals.filter((r) => r.to !== playerId && r.player !== playerId)
  log(s, `${p.name} left the game`)

  if (active(s).length < 2) {
    endGame(s)
    return s
  }
  if (s.phase === 'peek') {
    if (s.current === seat) s.current = nextActive(s, seat)
    if (active(s).every((x) => x.peeked)) startTurns(s)
  } else if (s.phase === 'turn' && s.current === seat) {
    s.turn = { step: 'start' } // a drawn card in hand is set aside with the rest
    endTurn(s)
  }
  return s
}

/** Personalized view: only what playerId may see. */
export function viewFor(state: GameState, playerId: PlayerId): GameView {
  const mine = state.reveals.filter((r) => r.to === playerId)
  const t = state.turn
  const isCurrent = state.players[state.current]?.id === playerId
  return {
    phase: state.phase,
    round: state.round,
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      hand: p.hand.map((slot, i) => {
        const revealed = p.id === playerId && mine.some((r) => r.player === p.id && r.slot === i)
        return { card: slot.faceUp || revealed ? slot.card : null, faceUp: slot.faceUp }
      }),
      total: p.total,
      resetUsed: p.resetUsed,
      left: p.left,
      peeked: p.peeked,
      history: [...p.history],
    })),
    deckCount: state.deck.length,
    discardTop: state.discard.at(-1) ?? null,
    discardCount: state.discard.length,
    current: state.current,
    startSeat: state.startSeat,
    turn: t.step === 'drawn' ? { step: 'drawn', card: isCurrent ? t.card : null } : { ...t },
    caboBy: state.caboBy,
    deckOut: state.deckOut,
    reveals: mine.map(({ player, slot, card }) => ({ player, slot, card })),
    events: state.events.slice(-MAX_EVENTS),
    lastRound: state.lastRound,
    winners: [...state.winners],
  }
}

// ---------- internals (all mutate the clone they are given) ----------

const active = (s: GameState) => s.players.filter((p) => !p.left)

/** Next non-left seat clockwise after `seat` (returns `seat` if none). */
function nextActive(s: GameState, seat: number): number {
  const n = s.players.length
  for (let i = 1; i <= n; i++) {
    const x = (seat + i) % n
    if (!s.players[x].left) return x
  }
  return seat
}

function log(s: GameState, text: string, highlight?: { player: PlayerId; slot: number }[]) {
  const seq = (s.events.at(-1)?.seq ?? 0) + 1
  s.events.push(highlight ? { seq, text, highlight } : { seq, text })
  if (s.events.length > MAX_EVENTS) s.events = s.events.slice(-MAX_EVENTS)
}

/** Fresh shuffled deck, 4 cards to each active player, flip one to discard, phase 'peek'. */
function deal(s: GameState, startSeat: number, rng: Rng) {
  s.deck = shuffle(makeDeck(), rng)
  for (const p of s.players) {
    p.hand = []
    p.peeked = false
  }
  for (let i = 0; i < HAND_SIZE; i++) for (const p of active(s)) p.hand.push({ card: s.deck.pop()!, faceUp: false })
  s.discard = [s.deck.pop()!]
  s.phase = 'peek'
  s.round += 1
  s.startSeat = startSeat
  s.current = startSeat
  s.turn = { step: 'start' }
  s.caboBy = null
  s.deckOut = false
  s.reveals = []
  s.lastRound = null
  s.winners = []
  log(s, `Round ${s.round}: everyone, look at 2 of your cards. ${s.players[startSeat].name} goes first.`)
}

function startTurns(s: GameState) {
  s.phase = 'turn'
  s.turn = { step: 'start' }
  log(s, `Everyone has looked. ${s.players[s.current].name}'s turn.`)
}

/** Returns an error message, or null after applying the action to s. */
function apply(s: GameState, playerId: PlayerId, a: Action): string | null {
  const seat = s.players.findIndex((p) => p.id === playerId)
  const me = s.players[seat]
  if (!me) return "You're not in this game"
  if (me.left) return "You've left this game"
  if (!a || typeof a !== 'object') return 'Unknown action'
  if (s.phase === 'roundEnd') return 'The round is over'
  if (s.phase === 'gameEnd') return 'The game is over'

  if (s.phase === 'peek') {
    if (a.t !== 'initialPeek') return 'Wait until everyone has looked at their cards'
    if (me.peeked) return 'You already looked at your cards'
    const slots = a.slots
    if (!Array.isArray(slots) || slots.length !== 2) return 'Pick two of your cards'
    const err = checkSlots(me, slots)
    if (err) return err
    me.peeked = true
    for (const slot of slots) s.reveals.push({ to: me.id, player: me.id, slot, card: me.hand[slot].card })
    log(s, `${me.name} looked at 2 of their cards`, slots.map((slot) => ({ player: me.id, slot })))
    if (active(s).every((p) => p.peeked)) startTurns(s)
    return null
  }

  if (a.t === 'initialPeek') return 'The time to look at your cards is over'
  if (seat !== s.current) return "It's not your turn"
  const t = s.turn
  const wrongStep =
    t.step === 'start' ? 'Draw a card, take the discard, or call Cabo first'
    : t.step === 'drawn' ? 'Discard the card you drew or swap it into your hand'
    : 'Use or skip your power first'

  // Every applied turn action clears earlier reveals (initial peeks and the last peek/spy).
  // On error the whole clone is thrown away, so clearing early is safe.
  s.reveals = []

  switch (a.t) {
    case 'draw': {
      if (t.step !== 'start') return wrongStep
      if (s.deck.length === 0) return 'The deck is empty'
      const card = s.deck.pop()!
      s.turn = { step: 'drawn', card }
      log(s, `${me.name} drew from the deck`)
      if (s.deck.length === 0) {
        s.deckOut = true
        log(s, 'That was the last card in the deck. The round ends after this turn.')
      }
      return null
    }
    case 'takeDiscard': {
      if (t.step !== 'start') return wrongStep
      if (s.discard.length === 0) return 'The discard pile is empty'
      const err = checkSlots(me, a.slots)
      if (err) return err
      const card = s.discard.pop()!
      const x = exchange(s, me, a.slots, card, true)
      log(s, `${me.name} took the ${cardName(card)} from the discard pile. ${x.text}`, x.highlight)
      endTurn(s)
      return null
    }
    case 'cabo': {
      if (t.step !== 'start') return wrongStep
      if (s.caboBy !== null) return 'Cabo has already been called'
      s.caboBy = seat
      log(s, `${me.name} called Cabo! Everyone else gets one more turn.`)
      endTurn(s)
      return null
    }
    case 'discardDrawn': {
      if (t.step !== 'drawn') return wrongStep
      s.discard.push(t.card)
      const power = powerOf(t.card)
      if (power) {
        s.turn = { step: 'power', power }
        log(s, `${me.name} discarded ${aCard(t.card)} and may ${POWER_TEXT[power]}`)
      } else {
        log(s, `${me.name} discarded ${aCard(t.card)}`)
        endTurn(s)
      }
      return null
    }
    case 'exchange': {
      if (t.step !== 'drawn') return wrongStep
      const err = checkSlots(me, a.slots)
      if (err) return err
      const x = exchange(s, me, a.slots, t.card, false)
      log(s, `${me.name} kept the card they drew. ${x.text}`, x.highlight)
      endTurn(s)
      return null
    }
    case 'usePower': {
      if (t.step !== 'power') return wrongStep
      const err = usePower(s, me, t.power, a.target)
      if (err) return err
      endTurn(s)
      return null
    }
    case 'skipPower': {
      if (t.step !== 'power') return wrongStep
      log(s, `${me.name} chose not to ${POWER_TEXT[t.power]}`)
      endTurn(s)
      return null
    }
    default:
      return 'Unknown action'
  }
}

/** Slots must be a non-empty list of distinct indexes into this player's hand. */
function checkSlots(p: GamePlayer, slots: unknown): string | null {
  if (!Array.isArray(slots) || slots.length === 0) return 'Pick at least one of your cards'
  if (!slots.every((i) => Number.isInteger(i) && i >= 0 && i < p.hand.length)) return 'Pick cards from your own hand'
  if (new Set(slots).size !== slots.length) return 'Pick each card only once'
  return null
}

/** "a 5♥", "an 8♣", "an A♠". */
const aCard = (c: Card) => `${cardRank(c) === '8' || cardRank(c) === 'A' ? 'an' : 'a'} ${cardName(c)}`

const isSlot = (p: GamePlayer, i: unknown): i is number => Number.isInteger(i) && (i as number) >= 0 && (i as number) < p.hand.length

/** Exchange `card` for the chosen slots per the matching rule (all chosen cards share one cardValue). Returns the public event text and positions to highlight. */
function exchange(s: GameState, p: GamePlayer, slots: number[], card: Card, faceUp: boolean) {
  const chosen = [...slots].sort((x, y) => x - y)
  const values = chosen.map((i) => p.hand[i].card)
  if (values.every((v) => cardValue(v) === cardValue(values[0]))) {
    s.discard.push(...values)
    p.hand[chosen[0]] = { card, faceUp }
    for (const i of chosen.slice(1).reverse()) p.hand.splice(i, 1)
    return {
      text: values.length === 1 ? `They discarded ${aCard(values[0])}.` : `They matched ${values.length} × ${cardRank(values[0])} and discarded them.`,
      highlight: [{ player: p.id, slot: chosen[0] }],
    }
  }
  for (const i of chosen) p.hand[i].faceUp = true
  p.hand.push({ card, faceUp })
  return {
    text: `Their cards didn't match (${values.map(cardName).join(', ')}), so those stay face up and the new card is added to their hand.`,
    highlight: [...chosen, p.hand.length - 1].map((slot) => ({ player: p.id, slot })),
  }
}

function usePower(s: GameState, me: GamePlayer, power: Power, target: unknown): string | null {
  const tg = target as Record<string, unknown> | null
  if (!tg || typeof tg !== 'object' || tg.power !== power) return `Use your ${power} power`
  const other = (id: unknown): GamePlayer | string => {
    const p = s.players.find((x) => x.id === id)
    if (!p || p.left || p === me) return "Pick another player's card"
    return p
  }

  if (tg.power === 'peek') {
    if (!isSlot(me, tg.slot)) return 'Pick a card from your own hand'
    if (me.hand[tg.slot].faceUp) return 'Pick one of your face-down cards'
    s.reveals.push({ to: me.id, player: me.id, slot: tg.slot, card: me.hand[tg.slot].card })
    log(s, `${me.name} peeked at one of their own cards`, [{ player: me.id, slot: tg.slot }])
    return null
  }
  const them = other(tg.player)
  if (typeof them === 'string') return them
  const theirSlot = tg.power === 'spy' ? tg.slot : tg.theirSlot
  if (!isSlot(them, theirSlot)) return `Pick one of ${them.name}'s cards`

  if (tg.power === 'spy') {
    if (them.hand[theirSlot].faceUp) return 'That card is already face up'
    s.reveals.push({ to: me.id, player: them.id, slot: theirSlot, card: them.hand[theirSlot].card })
    log(s, `${me.name} spied on one of ${them.name}'s cards`, [{ player: them.id, slot: theirSlot }])
    return null
  }
  // swap
  if (!isSlot(me, tg.mySlot)) return 'Pick a card from your own hand'
  if (s.caboBy !== null && s.players[s.caboBy] === them) return `${them.name} called Cabo, so their cards are locked`
  ;[me.hand[tg.mySlot], them.hand[theirSlot]] = [them.hand[theirSlot], me.hand[tg.mySlot]]
  log(s, `${me.name} swapped one of their cards with one of ${them.name}'s`, [
    { player: me.id, slot: tg.mySlot },
    { player: them.id, slot: theirSlot },
  ])
  return null
}

/** End the current turn: round ends on deck-out or when play gets back round to the Cabo caller (even if they left). */
function endTurn(s: GameState) {
  if (s.deckOut) return endRound(s)
  const n = s.players.length
  for (let i = 1; i <= n; i++) {
    const seat = (s.current + i) % n
    if (seat === s.caboBy) return endRound(s)
    if (!s.players[seat].left) {
      s.current = seat
      s.turn = { step: 'start' }
      return
    }
  }
  endRound(s)
}

function endRound(s: GameState) {
  const players = active(s)
  const sums = players.map((p) => p.hand.reduce((a, x) => a + cardValue(x.card), 0))
  // Kamikaze: exactly two Qs (12) and two black Ks (13).
  const kamikaze = players.findIndex((p) => p.hand.map((x) => cardValue(x.card)).sort((a, b) => a - b).join() === '12,12,13,13')
  const caller = s.caboBy === null ? null : s.players[s.caboBy]
  const lowest = Math.min(...sums)

  s.lastRound = players.map((p, i): RoundResult => {
    const notes: string[] = []
    let roundScore = sums[i]
    if (kamikaze !== -1) {
      if (i === kamikaze) {
        roundScore = 0
        notes.push('Kamikaze! Two queens and two black kings score 0')
      } else {
        roundScore = 50
        notes.push(`${players[kamikaze].name}'s Kamikaze: 50 points`)
      }
    } else if (p === caller) {
      if (sums[i] <= lowest) {
        roundScore = 0
        notes.push(`Called Cabo with the lowest hand: 0`)
      } else {
        roundScore = sums[i] + 10
        notes.push('+10 Cabo penalty (not the lowest hand)')
      }
    }
    const totalBefore = p.total
    let totalAfter = totalBefore + roundScore
    if (totalAfter === 100 && !p.resetUsed) {
      totalAfter = 50
      p.resetUsed = true
      notes.push('Hit exactly 100: reset to 50')
    }
    p.total = totalAfter
    p.history.push(roundScore)
    for (const slot of p.hand) slot.faceUp = true
    return { playerId: p.id, hand: p.hand.map((x) => x.card), handTotal: sums[i], roundScore, notes, totalBefore, totalAfter }
  })

  s.phase = 'roundEnd'
  s.turn = { step: 'start' }
  s.reveals = []
  log(s, `Round ${s.round} is over. All cards are revealed.`)
  if (players.some((p) => p.total > 100)) endGame(s)
}

/** Lowest total among active players wins; tie → lower last-round score; still tied → shared. */
function endGame(s: GameState) {
  const players = active(s)
  const last = (p: GamePlayer) => p.history.at(-1) ?? 0
  const best = Math.min(...players.map((p) => p.total))
  let tied = players.filter((p) => p.total === best)
  const bestLast = Math.min(...tied.map(last))
  tied = tied.filter((p) => last(p) === bestLast)
  s.phase = 'gameEnd'
  s.turn = { step: 'start' }
  s.winners = tied.map((p) => p.id)
  const names = tied.map((p) => p.name)
  log(s, tied.length === 1 ? `Game over! ${names[0]} wins.` : `Game over! ${names.join(' and ')} share the win.`)
}

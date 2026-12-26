// Pure Cabo rules engine. No I/O. All randomness via the injected rng.
// Spec: docs/superpowers/specs/2026-12-26-cabo-online-design.md (section "Rules")
import type { Action, Card, GameState, GameView, PlayerId } from '../shared/protocol'

export type Rng = () => number
export type Result = { ok: true; state: GameState } | { ok: false; error: string }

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

/** 52 cards: two 0s, four each of 1–12, two 13s. */
export function makeDeck(): Card[] {
  throw new Error('not implemented')
}

/** Fisher–Yates; returns a new array. */
export function shuffle(cards: Card[], rng: Rng): Card[] {
  throw new Error('not implemented')
}

/** Round 1, phase 'peek', random start seat, 4 cards each, top of deck flipped to discard. 2–4 players. */
export function newGame(players: { id: PlayerId; name: string }[], rng: Rng): GameState {
  throw new Error('not implemented')
}

/** Validate and apply one player action. Never mutates the input state. */
export function applyAction(state: GameState, playerId: PlayerId, action: Action): Result {
  throw new Error('not implemented')
}

/** From phase 'roundEnd': deal a new round (phase 'peek'). Start seat = lowest last-round score, tie → first clockwise from previous start seat. */
export function nextRound(state: GameState, rng: Rng): GameState {
  throw new Error('not implemented')
}

/** Host removed a player: set aside their cards, mark left, skip them; if <2 active remain → phase 'gameEnd'. */
export function removePlayer(state: GameState, playerId: PlayerId): GameState {
  throw new Error('not implemented')
}

/** Personalized view: only what playerId may see. */
export function viewFor(state: GameState, playerId: PlayerId): GameView {
  throw new Error('not implemented')
}

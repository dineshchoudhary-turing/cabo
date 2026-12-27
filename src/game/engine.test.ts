import { describe, it, expect } from 'vitest'
import { cardValue, powerOf, RANKS, SUITS } from '../shared/protocol'
import type { Action, Card, GameState, PlayerId } from '../shared/protocol'
import { applyAction, makeDeck, mulberry32, newGame, nextRound, removePlayer, shuffle, viewFor, type Rng } from './engine'

// ---------- helpers ----------

const NAMES = ['Ann', 'Ben', 'Cat', 'Dan']

/** The k-th card of Cabo value n: 0 → KH/KD, 13 → KS/KC, else A..Q in suits S, H, D, C. */
function v(n: number, k = 0): Card {
  if (n === 0) return (['KH', 'KD'] as const)[k % 2]
  if (n === 13) return (['KS', 'KC'] as const)[k % 2]
  return `${RANKS[n - 1]}${SUITS[k % 4]}`
}

/** Cards by value; repeats get the next suit, so h(4, 6, 4) → ['4S', '6S', '4H'] (equal value, different cards). */
function h(...ns: number[]): Card[] {
  const seen: Record<number, number> = {}
  return ns.map((n) => v(n, (seen[n] = (seen[n] ?? -1) + 1)))
}

/** Hand-built state in phase 'turn'. Deck top = last element. Hands are face down. */
function table(hands: Card[][], o: Partial<GameState> = {}): GameState {
  return {
    phase: 'turn',
    round: 1,
    players: hands.map((h, i) => ({
      id: `p${i}`,
      name: NAMES[i],
      hand: h.map((card) => ({ card, faceUp: false })),
      total: 0,
      resetUsed: false,
      left: false,
      peeked: true,
      history: [],
    })),
    deck: h(5, 5, 5, 5, 5, 5),
    discard: h(6),
    current: 0,
    startSeat: 0,
    turn: { step: 'start' },
    caboBy: null,
    deckOut: false,
    reveals: [],
    events: [],
    lastRound: null,
    winners: [],
    ...o,
  }
}

function act(s: GameState, pid: PlayerId, a: Action): GameState {
  const r = applyAction(s, pid, a)
  if (!r.ok) throw new Error(`unexpected reject: ${r.error}`)
  return r.state
}

/** Asserts the action is rejected and the state is unchanged; returns the error. */
function reject(s: GameState, pid: PlayerId, a: Action): string {
  const before = structuredClone(s)
  const r = applyAction(s, pid, a)
  expect(r.ok).toBe(false)
  expect(s).toEqual(before)
  return r.ok ? '' : r.error
}

/** Draw then discard (deck top must have no power). */
function pass(s: GameState, pid: PlayerId): GameState {
  return act(act(s, pid, { t: 'draw' }), pid, { t: 'discardDrawn' })
}

const cards = (s: GameState, seat: number) => s.players[seat].hand.map((x) => x.card)

function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object') {
    Object.values(o).forEach(deepFreeze)
    Object.freeze(o)
  }
  return o
}

// ---------- deck & setup ----------

describe('setup', () => {
  it('makeDeck has 52 unique real cards with value counts 0×2, 1..12×4, 13×2', () => {
    const d = makeDeck()
    expect(d).toHaveLength(52)
    expect(new Set(d).size).toBe(52)
    expect(d).toContain('10S')
    expect(d).toContain('KD')
    const count = (n: number) => d.filter((c) => cardValue(c) === n).length
    expect(count(0)).toBe(2)
    expect(count(13)).toBe(2)
    for (let n = 1; n <= 12; n++) expect(count(n)).toBe(4)
  })

  it('shuffle returns a new permutation and is deterministic per seed', () => {
    const d = makeDeck()
    const a = shuffle(d, mulberry32(1))
    expect(a).not.toBe(d)
    expect([...a].sort()).toEqual([...d].sort())
    expect(shuffle(d, mulberry32(1))).toEqual(a)
    expect(d).toEqual(makeDeck())
  })

  it('newGame deals 4 face-down cards each, 1 discard, deck 52-4n-1, phase peek', () => {
    for (const n of [2, 3, 4]) {
      const players = NAMES.slice(0, n).map((name, i) => ({ id: `p${i}`, name }))
      const s = newGame(players, mulberry32(n))
      expect(s.phase).toBe('peek')
      expect(s.round).toBe(1)
      expect(s.players.map((p) => p.id)).toEqual(players.map((p) => p.id))
      for (const p of s.players) {
        expect(p.hand).toHaveLength(4)
        expect(p.hand.every((x) => !x.faceUp)).toBe(true)
        expect(p.peeked).toBe(false)
        expect(p.total).toBe(0)
      }
      expect(s.discard).toHaveLength(1)
      expect(s.deck).toHaveLength(52 - 4 * n - 1)
      expect(s.current).toBe(s.startSeat)
      expect(s.startSeat).toBeGreaterThanOrEqual(0)
      expect(s.startSeat).toBeLessThan(n)
      const all = [...s.deck, ...s.discard, ...s.players.flatMap((p) => p.hand.map((x) => x.card))]
      expect(all.sort()).toEqual(makeDeck().sort())
    }
  })
})

// ---------- peek phase ----------

describe('initial peek', () => {
  const start = () => newGame([{ id: 'p0', name: 'Ann' }, { id: 'p1', name: 'Ben' }], mulberry32(7))

  it('initialPeek reveals exactly 2 own cards to that player only; turns start when all peeked', () => {
    let s = act(start(), 'p0', { t: 'initialPeek', slots: [0, 2] })
    expect(s.phase).toBe('peek')
    expect(s.reveals).toHaveLength(2)
    const mine = viewFor(s, 'p0')
    expect(mine.players[0].hand.map((x) => x.card)).toEqual([s.players[0].hand[0].card, null, s.players[0].hand[2].card, null])
    expect(mine.reveals.map((r) => r.slot)).toEqual([0, 2])
    const theirs = viewFor(s, 'p1')
    expect(theirs.players[0].hand.every((x) => x.card === null)).toBe(true)
    expect(theirs.reveals).toEqual([])

    reject(s, 'p0', { t: 'initialPeek', slots: [1, 3] })
    reject(s, 'p0', { t: 'draw' })
    s = act(s, 'p1', { t: 'initialPeek', slots: [1, 3] })
    expect(s.phase).toBe('turn')
    expect(s.turn).toEqual({ step: 'start' })
  })

  it('last initial peeker still sees their reveals after phase becomes turn', () => {
    let s = act(start(), 'p0', { t: 'initialPeek', slots: [0, 1] })
    s = act(s, 'p1', { t: 'initialPeek', slots: [2, 3] })
    expect(s.phase).toBe('turn')
    expect(viewFor(s, 'p1').reveals.map((r) => r.slot)).toEqual([2, 3])
    expect(viewFor(s, 'p0').reveals.map((r) => r.slot)).toEqual([0, 1])
    // first turn action clears initial reveals
    s = act(s, s.players[s.current].id, { t: 'draw' })
    expect(s.reveals).toEqual([])
  })

  it('initialPeek needs two different valid slots', () => {
    const s = start()
    reject(s, 'p0', { t: 'initialPeek', slots: [1, 1] })
    reject(s, 'p0', { t: 'initialPeek', slots: [0, 4] })
    reject(s, 'p0', { t: 'initialPeek', slots: [0] as unknown as [number, number] })
    reject(s, 'nobody', { t: 'initialPeek', slots: [0, 1] })
  })
})

// ---------- turns ----------

describe('turns', () => {
  it('draw then discardDrawn non-power ends turn', () => {
    let s = table([h(1, 2, 3, 4), h(1, 2, 3, 4)], { deck: h(5, 3) })
    s = act(s, 'p0', { t: 'draw' })
    expect(s.turn).toEqual({ step: 'drawn', card: v(3) })
    expect(viewFor(s, 'p0').turn).toEqual({ step: 'drawn', card: v(3) })
    expect(viewFor(s, 'p1').turn).toEqual({ step: 'drawn', card: null })
    s = act(s, 'p0', { t: 'discardDrawn' })
    expect(s.discard.at(-1)).toBe(v(3))
    expect(s.current).toBe(1)
    expect(s.turn).toEqual({ step: 'start' })
    expect(s.events.at(-1)!.text).toContain('Ann')
  })

  it('draw power card → power step; usePower peek', () => {
    let s = table([h(1, 2, 3, 4), h(1, 2, 3, 4)], { deck: h(5, 7) })
    s = act(act(s, 'p0', { t: 'draw' }), 'p0', { t: 'discardDrawn' })
    expect(s.turn).toEqual({ step: 'power', power: 'peek' })
    expect(s.current).toBe(0)
    reject(s, 'p0', { t: 'usePower', target: { power: 'spy', player: 'p1', slot: 0 } })
    s = act(s, 'p0', { t: 'usePower', target: { power: 'peek', slot: 2 } })
    expect(s.reveals).toEqual([{ to: 'p0', player: 'p0', slot: 2, card: v(3) }])
    expect(viewFor(s, 'p0').players[0].hand[2].card).toBe(v(3))
    expect(viewFor(s, 'p1').players[0].hand[2].card).toBeNull()
    expect(s.current).toBe(1)
    // cleared on next applied action
    s = act(s, 'p1', { t: 'draw' })
    expect(s.reveals).toEqual([])
  })

  it('usePower spy', () => {
    let s = table([h(1, 2, 3, 4), h(6, 7, 8, 9)], { deck: h(5, 10) })
    s = act(act(s, 'p0', { t: 'draw' }), 'p0', { t: 'discardDrawn' })
    expect(s.turn).toEqual({ step: 'power', power: 'spy' })
    reject(s, 'p0', { t: 'usePower', target: { power: 'spy', player: 'p0', slot: 0 } })
    s = act(s, 'p0', { t: 'usePower', target: { power: 'spy', player: 'p1', slot: 1 } })
    expect(s.reveals).toEqual([{ to: 'p0', player: 'p1', slot: 1, card: v(7) }])
    expect(viewFor(s, 'p0').reveals).toEqual([{ player: 'p1', slot: 1, card: v(7) }])
    expect(viewFor(s, 'p1').reveals).toEqual([])
    expect(viewFor(s, 'p1').players[1].hand[1].card).toBeNull()
    expect(s.events.at(-1)!.text).toMatch(/Ann.*Ben/)
    expect(s.events.at(-1)!.highlight).toEqual([{ player: 'p1', slot: 1 }])
  })

  it('usePower swap moves cards with their faceUp flags', () => {
    let s = table([h(1, 2, 3, 4), h(6, 7, 8, 9)], { deck: h(5, 12) })
    s.players[1].hand[3].faceUp = true
    s = act(act(s, 'p0', { t: 'draw' }), 'p0', { t: 'discardDrawn' })
    expect(s.turn).toEqual({ step: 'power', power: 'swap' })
    s = act(s, 'p0', { t: 'usePower', target: { power: 'swap', mySlot: 0, player: 'p1', theirSlot: 3 } })
    expect(s.players[0].hand[0]).toEqual({ card: v(9), faceUp: true })
    expect(s.players[1].hand[3]).toEqual({ card: v(1), faceUp: false })
    expect(s.reveals).toEqual([])
    expect(s.current).toBe(1)
  })

  it('skipPower ends turn with no reveal', () => {
    let s = table([h(1, 2, 3, 4), h(1, 2, 3, 4)], { deck: h(5, 8) })
    s = act(act(s, 'p0', { t: 'draw' }), 'p0', { t: 'discardDrawn' })
    s = act(s, 'p0', { t: 'skipPower' })
    expect(s.current).toBe(1)
    expect(s.reveals).toEqual([])
  })

  it('peek and spy need a face-down card', () => {
    let s = table([h(1, 2, 3, 4), h(6, 7, 8, 9)], { deck: h(5, 7) })
    s.players[0].hand[0].faceUp = true
    s = act(act(s, 'p0', { t: 'draw' }), 'p0', { t: 'discardDrawn' })
    reject(s, 'p0', { t: 'usePower', target: { power: 'peek', slot: 0 } })
    reject(s, 'p0', { t: 'usePower', target: { power: 'peek', slot: 4 } })
    let t = table([h(1, 2, 3, 4), h(6, 7, 8, 9)], { deck: h(5, 9) })
    t.players[1].hand[0].faceUp = true
    t = act(act(t, 'p0', { t: 'draw' }), 'p0', { t: 'discardDrawn' })
    reject(t, 'p0', { t: 'usePower', target: { power: 'spy', player: 'p1', slot: 0 } })
  })

  it('power only from deck draw (takeDiscard of a 9 gives no power step)', () => {
    let s = table([h(1, 2, 3, 4), h(1, 2, 3, 4)], { discard: h(9) })
    s = act(s, 'p0', { t: 'takeDiscard', slots: [0] })
    expect(s.turn).toEqual({ step: 'start' })
    expect(s.current).toBe(1)
  })

  it('exchange single slot', () => {
    let s = table([h(5, 6, 7, 8), h(1, 1, 1, 1)], { deck: h(5, 2) })
    s = act(act(s, 'p0', { t: 'draw' }), 'p0', { t: 'exchange', slots: [1] })
    expect(s.players[0].hand).toEqual([
      { card: v(5), faceUp: false },
      { card: v(2), faceUp: false },
      { card: v(7), faceUp: false },
      { card: v(8), faceUp: false },
    ])
    expect(s.discard).toEqual([v(6), v(6)])
    expect(s.current).toBe(1)
  })

  it('exchange matching pair shrinks hand by one', () => {
    let s = table([h(4, 6, 4, 8), h(1, 1, 1, 1)], { deck: h(5, 1) })
    s = act(act(s, 'p0', { t: 'draw' }), 'p0', { t: 'exchange', slots: [2, 0] })
    expect(s.players[0].hand).toEqual([
      { card: v(1), faceUp: false },
      { card: v(6), faceUp: false },
      { card: v(8), faceUp: false },
    ])
    expect(s.discard).toEqual([v(6), '4S', '4H'])
    expect(s.events.at(-1)!.text).toContain('They matched 2 × 4')
  })

  it('exchange mismatch flips chosen cards and appends drawn', () => {
    let s = table([h(4, 6, 5, 8), h(1, 1, 1, 1)], { deck: h(5, 1) })
    s = act(act(s, 'p0', { t: 'draw' }), 'p0', { t: 'exchange', slots: [0, 2] })
    expect(s.players[0].hand).toEqual([
      { card: v(4), faceUp: true },
      { card: v(6), faceUp: false },
      { card: v(5), faceUp: true },
      { card: v(8), faceUp: false },
      { card: v(1), faceUp: false },
    ])
    expect(s.discard).toEqual([v(6)])
    expect(viewFor(s, 'p1').players[0].hand.map((x) => x.card)).toEqual([v(4), null, v(5), null, null])
  })

  it('takeDiscard card stays face up in hand', () => {
    let s = table([h(5, 6, 7, 8), h(1, 1, 1, 1)], { discard: h(2, 3) })
    s = act(s, 'p0', { t: 'takeDiscard', slots: [2] })
    expect(s.players[0].hand[2]).toEqual({ card: v(3), faceUp: true })
    expect(s.discard).toEqual([v(2), v(7)])
    // matching pair via discard
    let t = table([h(4, 6, 4, 8), h(1, 1, 1, 1)], { discard: h(0) })
    t = act(t, 'p0', { t: 'takeDiscard', slots: [0, 2] })
    expect(t.players[0].hand).toEqual([{ card: v(0), faceUp: true }, { card: v(6), faceUp: false }, { card: v(8), faceUp: false }])
    expect(t.discard).toEqual(['4S', '4H'])
    // mismatch via discard can empty the pile
    let u = table([h(4, 6, 5, 8), h(1, 1, 1, 1)], { discard: h(0) })
    u = act(u, 'p0', { t: 'takeDiscard', slots: [0, 2] })
    expect(u.players[0].hand.at(-1)).toEqual({ card: v(0), faceUp: true })
    expect(u.discard).toEqual([])
    expect(viewFor(u, 'p0').discardTop).toBeNull()
  })

  it('takeDiscard on empty discard rejected', () => {
    reject(table([h(1, 2, 3, 4), h(1, 2, 3, 4)], { discard: [] }), 'p0', { t: 'takeDiscard', slots: [0] })
  })

  it('rejects actions out of turn / wrong step', () => {
    const s = table([h(1, 2, 3, 4), h(1, 2, 3, 4)])
    expect(reject(s, 'p1', { t: 'draw' })).toBe("It's not your turn")
    reject(s, 'nobody', { t: 'draw' })
    reject(s, 'p0', { t: 'discardDrawn' })
    reject(s, 'p0', { t: 'exchange', slots: [0] })
    reject(s, 'p0', { t: 'skipPower' })
    reject(s, 'p0', { t: 'usePower', target: { power: 'peek', slot: 0 } })
    reject(s, 'p0', { t: 'initialPeek', slots: [0, 1] })
    reject(s, 'p0', { t: 'bogus' } as unknown as Action)
    const d = act(s, 'p0', { t: 'draw' })
    reject(d, 'p0', { t: 'draw' })
    reject(d, 'p0', { t: 'cabo' })
    reject(d, 'p0', { t: 'takeDiscard', slots: [0] })
    reject(d, 'p0', { t: 'skipPower' })
    reject({ ...s, phase: 'roundEnd' }, 'p0', { t: 'draw' })
  })

  it('rejects invalid slots', () => {
    const s = act(table([h(4, 6, 4, 8), h(1, 1, 1, 1)], { deck: h(5, 5, 5, 1) }), 'p0', { t: 'draw' })
    const bad: unknown[] = [[], [4], [-1], [0, 0], [1.5], ['0'], [null], 'x', undefined]
    for (const slots of bad) {
      expect(reject(s, 'p0', { t: 'exchange', slots } as unknown as Action)).toBeTruthy()
    }
    expect(reject(s, 'p0', { t: 'exchange', slots: [7] })).toBe('Pick cards from your own hand')
    // shrunk hand: after a matching pair, slot 3 no longer exists
    let t = act(s, 'p0', { t: 'exchange', slots: [0, 2] })
    t = pass(t, 'p1')
    t = act(t, 'p0', { t: 'draw' })
    expect(t.players[0].hand).toHaveLength(3)
    reject(t, 'p0', { t: 'exchange', slots: [3] })
    reject(t, 'p0', { t: 'takeDiscard', slots: [3] })
  })

  it('unknown target player id / left player as target rejected', () => {
    let s = table([h(1, 2, 3, 4), h(1, 2, 3, 4), h(1, 2, 3, 4)], { deck: h(5, 9) })
    s.players[2].left = true
    s.players[2].hand = []
    s = act(act(s, 'p0', { t: 'draw' }), 'p0', { t: 'discardDrawn' })
    reject(s, 'p0', { t: 'usePower', target: { power: 'spy', player: 'ghost', slot: 0 } })
    reject(s, 'p0', { t: 'usePower', target: { power: 'spy', player: 'p2', slot: 0 } })
    let t = table([h(1, 2, 3, 4), h(1, 2, 3, 4), h(1, 2, 3, 4)], { deck: h(5, 11) })
    t.players[2].left = true
    t = act(act(t, 'p0', { t: 'draw' }), 'p0', { t: 'discardDrawn' })
    reject(t, 'p0', { t: 'usePower', target: { power: 'swap', mySlot: 0, player: 'ghost', theirSlot: 0 } })
    reject(t, 'p0', { t: 'usePower', target: { power: 'swap', mySlot: 0, player: 'p2', theirSlot: 0 } })
    reject(t, 'p0', { t: 'usePower', target: { power: 'swap', mySlot: 0, player: 'p0', theirSlot: 1 } })
    reject(t, 'p0', { t: 'usePower', target: { power: 'swap', mySlot: 4, player: 'p1', theirSlot: 0 } })
  })

  it('applyAction never mutates input state', () => {
    let s = table([h(4, 6, 4, 8), h(1, 2, 3, 4)], { deck: h(5, 5, 11, 9, 1) })
    const steps: [PlayerId, Action][] = [
      ['p0', { t: 'draw' }],
      ['p0', { t: 'exchange', slots: [0, 2] }],
      ['p1', { t: 'draw' }],
      ['p1', { t: 'discardDrawn' }],
      ['p1', { t: 'usePower', target: { power: 'spy', player: 'p0', slot: 0 } }],
      ['p0', { t: 'draw' }],
      ['p0', { t: 'discardDrawn' }],
      ['p0', { t: 'usePower', target: { power: 'swap', mySlot: 0, player: 'p1', theirSlot: 0 } }],
      ['p1', { t: 'takeDiscard', slots: [1] }],
      ['p0', { t: 'cabo' }],
      ['p1', { t: 'draw' }],
      ['p1', { t: 'discardDrawn' }],
    ]
    for (const [pid, a] of steps) {
      const frozen = deepFreeze(structuredClone(s))
      s = act(frozen, pid, a)
    }
    expect(s.phase).toBe('roundEnd')
    const frozen = deepFreeze(structuredClone(s))
    expect(() => nextRound(frozen, mulberry32(1))).not.toThrow()
    expect(() => removePlayer(frozen, 'p1')).not.toThrow()
  })
})

// ---------- real cards: matching by value, powers, event text ----------

describe('real cards', () => {
  /** p0 draws `drawn` and exchanges it for slots 0 and 2. */
  const exchange02 = (hand: Card[], drawn: Card = '5S') =>
    act(act(table([hand, h(1, 1, 1, 1)], { deck: ['2C', drawn] }), 'p0', { t: 'draw' }), 'p0', { t: 'exchange', slots: [0, 2] })

  it('two red kings match (both 0)', () => {
    const s = exchange02(['KH', '5H', 'KD', '8S'])
    expect(cards(s, 0)).toEqual(['5S', '5H', '8S'])
    expect(s.discard.slice(-2)).toEqual(['KH', 'KD'])
    expect(s.events.at(-1)!.text).toContain('They matched 2 × K')
  })

  it('a red king and a black king do not match (0 vs 13)', () => {
    const s = exchange02(['KH', '5H', 'KS', '8S'])
    expect(s.players[0].hand.map((x) => [x.card, x.faceUp])).toEqual([
      ['KH', true],
      ['5H', false],
      ['KS', true],
      ['8S', false],
      ['5S', false],
    ])
    expect(s.events.at(-1)!.text).toContain("didn't match (K♥\uFE0E, K♠\uFE0E)")
  })

  it('queens of different suits match', () => {
    const s = exchange02(['QH', '5H', 'QS', '8S'])
    expect(cards(s, 0)).toEqual(['5S', '5H', '8S'])
    expect(s.discard.slice(-2)).toEqual(['QH', 'QS'])
  })

  it('kamikaze needs two queens and two BLACK kings', () => {
    const round = (hand: Card[]) => {
      let s = act(table([hand, h(1, 1, 1, 1), h(5, 5, 5, 5)], { current: 1 }), 'p1', { t: 'cabo' })
      while (s.phase === 'turn') s = pass(s, s.players[s.current].id)
      return s.lastRound!.map((r) => r.roundScore)
    }
    expect(round(['QH', 'QS', 'KS', 'KC'])).toEqual([0, 50, 50])
    expect(round(['QH', 'QS', 'KH', 'KC'])).toEqual([37, 0, 20]) // 12 + 12 + 0 + 13; Ben's Cabo stands
  })

  it('powers go by value: 7/8 peek, 9/10 spy, J/Q swap, K and others none', () => {
    const want: [Card, string | null][] = [
      ['7C', 'peek'], ['8D', 'peek'], ['9H', 'spy'], ['10S', 'spy'], ['JC', 'swap'], ['QD', 'swap'],
      ['KS', null], ['KH', null], ['AS', null], ['6D', null],
    ]
    for (const [c, power] of want) {
      expect(powerOf(c)).toBe(power)
      const s = act(act(table([h(1, 2, 3, 4), h(1, 2, 3, 4)], { deck: ['5S', c] }), 'p0', { t: 'draw' }), 'p0', { t: 'discardDrawn' })
      expect(s.turn).toEqual(power ? { step: 'power', power } : { step: 'start' })
    }
  })

  it('event texts name cards with a/an', () => {
    const discarded = (c: Card) =>
      act(act(table([h(1, 2, 3, 4), h(1, 2, 3, 4)], { deck: ['5S', c] }), 'p0', { t: 'draw' }), 'p0', { t: 'discardDrawn' }).events.at(-1)!.text
    expect(discarded('8C')).toBe('Ann discarded an 8♣\uFE0E and may look at one of their own cards')
    expect(discarded('AS')).toBe('Ann discarded an A♠\uFE0E')
    expect(discarded('5H')).toBe('Ann discarded a 5♥\uFE0E')
    const took = act(table([h(1, 2, 3, 4), h(1, 2, 3, 4)], { discard: ['QD'] }), 'p0', { t: 'takeDiscard', slots: [1] })
    expect(took.events.at(-1)!.text).toBe('Ann took the Q♦\uFE0E from the discard pile. They discarded a 2♠\uFE0E.')
  })
})

// ---------- cabo & round end ----------

describe('cabo and round end', () => {
  it('cabo gives each other player one turn then ends round', () => {
    let s = table([h(1, 1, 1, 1), h(2, 2, 2, 2), h(3, 3, 3, 3)])
    s = act(s, 'p0', { t: 'cabo' })
    expect(s.caboBy).toBe(0)
    expect(s.current).toBe(1)
    expect(s.events.at(-1)!.text).toContain('Ann called Cabo')
    s = pass(s, 'p1')
    expect(s.phase).toBe('turn')
    s = pass(s, 'p2')
    expect(s.phase).toBe('roundEnd')
    expect(s.players.every((p) => p.hand.every((x) => x.faceUp))).toBe(true)
  })

  it('cabo not allowed twice', () => {
    const s = act(table([h(1, 1, 1, 1), h(2, 2, 2, 2), h(3, 3, 3, 3)]), 'p0', { t: 'cabo' })
    reject(s, 'p1', { t: 'cabo' })
  })

  it('swap cannot target caller after cabo', () => {
    let s = table([h(1, 1, 1, 1), h(2, 2, 2, 2), h(3, 3, 3, 3)], { deck: h(5, 11) })
    s = act(s, 'p0', { t: 'cabo' })
    s = act(act(s, 'p1', { t: 'draw' }), 'p1', { t: 'discardDrawn' })
    reject(s, 'p1', { t: 'usePower', target: { power: 'swap', mySlot: 0, player: 'p0', theirSlot: 0 } })
    s = act(s, 'p1', { t: 'usePower', target: { power: 'swap', mySlot: 0, player: 'p2', theirSlot: 0 } })
    expect(cards(s, 1)[0]).toBe(v(3))
  })

  it('deck out ends round at end of turn', () => {
    let s = table([h(1, 1, 1, 1), h(2, 2, 2, 2), h(3, 3, 3, 3)], { deck: h(5) })
    s = act(s, 'p0', { t: 'draw' })
    expect(s.deckOut).toBe(true)
    expect(s.phase).toBe('turn')
    s = act(s, 'p0', { t: 'exchange', slots: [0] })
    expect(s.phase).toBe('roundEnd')
    expect(s.lastRound!.map((r) => r.roundScore)).toEqual([8, 8, 12])
  })

  it('deck out after cabo still applies caller rule', () => {
    let s = table([h(1, 1, 1, 1), h(2, 2, 2, 2), h(3, 3, 3, 3)], { deck: h(5) })
    s = act(s, 'p0', { t: 'cabo' })
    s = pass(s, 'p1')
    expect(s.phase).toBe('roundEnd') // Cat never got her turn
    expect(s.lastRound!.map((r) => r.roundScore)).toEqual([0, 8, 12])

    let t = table([h(9, 9, 9, 9), h(2, 2, 2, 2), h(3, 3, 3, 3)], { deck: h(5) })
    t = act(t, 'p0', { t: 'cabo' })
    t = pass(t, 'p1')
    expect(t.lastRound!.map((r) => r.roundScore)).toEqual([46, 8, 12])
  })
})

describe('scoring', () => {
  /** p0 calls Cabo; everyone else passes; returns the round-end state. */
  function caboRound(hands: Card[][], o: Partial<GameState> = {}): GameState {
    let s = act(table(hands, o), 'p0', { t: 'cabo' })
    while (s.phase === 'turn') s = pass(s, s.players[s.current].id)
    return s
  }
  const scores = (s: GameState) => s.lastRound!.map((r) => r.roundScore)

  it('caller lowest → 0', () => {
    const s = caboRound([h(1, 1, 1, 1), h(5, 5, 5, 5)])
    expect(scores(s)).toEqual([0, 20])
    expect(s.players.map((p) => p.total)).toEqual([0, 20])
    expect(s.players.map((p) => p.history)).toEqual([[0], [20]])
  })

  it('caller tied → 0', () => {
    expect(scores(caboRound([h(2, 2, 2, 2), h(2, 2, 2, 2)]))).toEqual([0, 8])
  })

  it('caller not lowest → sum+10', () => {
    const s = caboRound([h(5, 5, 5, 5), h(1, 1, 1, 1)])
    expect(scores(s)).toEqual([30, 4])
    expect(s.lastRound![0].notes.join(' ')).toMatch(/10/)
  })

  it('kamikaze: 0 for the holder, 50 for everyone else, overriding Cabo', () => {
    // Ben calls Cabo with the lowest hand, but Ann holds the Kamikaze.
    let s = table([h(12, 13, 12, 13), h(0, 0, 1, 1), h(5, 5, 5, 5)], { current: 1 })
    s = act(s, 'p1', { t: 'cabo' })
    while (s.phase === 'turn') s = pass(s, s.players[s.current].id)
    expect(scores(s)).toEqual([0, 50, 50])
    expect(s.lastRound![0].notes.join(' ')).toMatch(/Kamikaze/)
  })

  it('Q, Q, black K, black K plus another card is not kamikaze', () => {
    const s = caboRound([h(0, 0, 0, 0), h(12, 12, 13, 13, 0)])
    expect(scores(s)).toEqual([0, 50])
  })

  it('exactly 100 → 50 once; second 100 stays 100', () => {
    let s = table([h(5, 5, 5, 5), h(1, 1, 1, 1)], { deck: h(5) })
    s.players[0].total = 80
    s = pass(s, 'p0') // deck out
    expect(s.phase).toBe('roundEnd')
    expect(s.players[0].total).toBe(50)
    expect(s.players[0].resetUsed).toBe(true)
    expect(s.lastRound![0]).toMatchObject({ totalBefore: 80, totalAfter: 50, roundScore: 20 })

    let t = table([h(5, 5, 5, 5), h(1, 1, 1, 1)], { deck: h(5) })
    t.players[0].total = 80
    t.players[0].resetUsed = true
    t = pass(t, 'p0')
    expect(t.players[0].total).toBe(100)
    expect(t.phase).toBe('roundEnd')
  })

  it('game ends when a total > 100; winners lowest', () => {
    let s = table([h(5, 5, 5, 5), h(1, 1, 1, 1), h(2, 2, 2, 2)], { deck: h(5) })
    s.players[0].total = 90
    s = pass(s, 'p0')
    expect(s.phase).toBe('gameEnd')
    expect(s.winners).toEqual(['p1'])
  })

  it('tie → lower last round; still tied → shared', () => {
    let s = table([h(5, 5, 5, 5), h(3, 3, 3, 3), h(1, 1, 1, 1)], { deck: h(5) })
    s.players[0].total = 90
    s.players[1].total = 40 // 40 + 12 = 52
    s.players[2].total = 48 // 48 + 4 = 52
    s = pass(s, 'p0')
    expect(s.winners).toEqual(['p2'])

    let t = table([h(5, 5, 5, 5), h(2, 2, 2, 2), h(2, 2, 2, 2)], { deck: h(5) })
    t.players[0].total = 90
    t.players[1].total = 40
    t.players[2].total = 40
    t = pass(t, 'p0')
    expect(t.winners).toEqual(['p1', 'p2'])
  })
})

// ---------- next round ----------

describe('nextRound', () => {
  function ended(scores: number[], startSeat: number): GameState {
    return table(
      scores.map(() => h(1, 1, 1, 1)),
      {
        phase: 'roundEnd',
        startSeat,
        lastRound: scores.map((roundScore, i) => ({
          playerId: `p${i}`,
          hand: [],
          handTotal: roundScore,
          roundScore,
          notes: [],
          totalBefore: 0,
          totalAfter: roundScore,
        })),
      },
    )
  }

  it('nextRound start seat = lowest last-round score, tie → first clockwise from previous start', () => {
    expect(nextRound(ended([10, 3, 7], 0), mulberry32(1)).startSeat).toBe(1)
    expect(nextRound(ended([10, 3, 3, 9], 0), mulberry32(1)).startSeat).toBe(1)
    expect(nextRound(ended([10, 3, 3, 9], 1), mulberry32(1)).startSeat).toBe(2)
    expect(nextRound(ended([3, 9, 3, 9], 2), mulberry32(1)).startSeat).toBe(0)
  })

  it('deals a fresh round in peek phase, skipping left players', () => {
    const e = ended([10, 3, 7], 0)
    e.players[1].left = true
    e.players[1].hand = []
    e.lastRound = e.lastRound!.filter((r) => r.playerId !== 'p1')
    const s = nextRound(e, mulberry32(3))
    expect(s.phase).toBe('peek')
    expect(s.round).toBe(2)
    expect(s.startSeat).toBe(2)
    expect(s.current).toBe(2)
    expect(s.players.map((p) => p.hand.length)).toEqual([4, 0, 4])
    expect([s.players[0].peeked, s.players[2].peeked]).toEqual([false, false])
    expect(s.deck).toHaveLength(52 - 8 - 1)
    expect(s.discard).toHaveLength(1)
    expect(s.caboBy).toBeNull()
    expect(s.deckOut).toBe(false)
    expect(s.reveals).toEqual([])
  })
})

// ---------- removing players ----------

describe('removePlayer', () => {
  it('removePlayer of current seat advances turn', () => {
    let s = table([h(1, 1, 1, 1), h(2, 2, 2, 2), h(3, 3, 3, 3)], { current: 1 })
    s = act(s, 'p1', { t: 'draw' })
    s = removePlayer(s, 'p1')
    expect(s.players[1].left).toBe(true)
    expect(s.players[1].hand).toEqual([])
    expect(s.current).toBe(2)
    expect(s.turn).toEqual({ step: 'start' })
    expect(s.events.at(-1)!.text).toContain('Ben')
    // left player is skipped from now on
    s = pass(s, 'p2')
    expect(s.current).toBe(0)
    s = pass(s, 'p0')
    expect(s.current).toBe(2)
  })

  it('removePlayer leaving <2 active ends game', () => {
    const s = removePlayer(table([h(1, 1, 1, 1), h(2, 2, 2, 2)]), 'p0')
    expect(s.phase).toBe('gameEnd')
    expect(s.winners).toEqual(['p1'])
  })

  it('removePlayer after gameEnd leaves the final result alone', () => {
    const s = table([h(1, 1, 1, 1), h(2, 2, 2, 2), h(3, 3, 3, 3)], { phase: 'gameEnd', winners: ['p0'] })
    expect(removePlayer(s, 'p0')).toBe(s)
  })

  it('removePlayer of cabo caller mid-countdown still ends round', () => {
    let s = act(table([h(1, 1, 1, 1), h(2, 2, 2, 2), h(3, 3, 3, 3)]), 'p0', { t: 'cabo' })
    s = removePlayer(s, 'p0')
    s = pass(s, 'p1')
    expect(s.phase).toBe('turn')
    s = pass(s, 'p2')
    expect(s.phase).toBe('roundEnd')
    expect(s.lastRound!.map((r) => r.playerId)).toEqual(['p1', 'p2'])
  })

  it('removePlayer of last un-peeked player starts turns', () => {
    const s = table([h(1, 1, 1, 1), h(2, 2, 2, 2), h(3, 3, 3, 3)], { phase: 'peek' })
    s.players[2].peeked = false
    const r = removePlayer(s, 'p2')
    expect(r.phase).toBe('turn')
    expect(r.current).toBe(0)
  })

  it('removePlayer of startSeat player', () => {
    let s = newGame(NAMES.slice(0, 3).map((name, i) => ({ id: `p${i}`, name })), mulberry32(1))
    s = { ...s, startSeat: 1, current: 1 }
    s = removePlayer(s, 'p1')
    expect(s.phase).toBe('peek')
    expect(s.current).toBe(2)
    s = act(s, 'p0', { t: 'initialPeek', slots: [0, 1] })
    s = act(s, 'p2', { t: 'initialPeek', slots: [0, 1] })
    expect(s.phase).toBe('turn')
    expect(s.current).toBe(2)
    reject(s, 'p1', { t: 'draw' })
  })

  it('removePlayer of a non-current player drops their reveals and keeps the turn', () => {
    let s = table([h(1, 2, 3, 4), h(6, 7, 8, 9), h(1, 1, 1, 1)], { deck: h(5, 9) })
    s = act(act(s, 'p0', { t: 'draw' }), 'p0', { t: 'discardDrawn' })
    s = act(s, 'p0', { t: 'usePower', target: { power: 'spy', player: 'p2', slot: 0 } })
    expect(s.reveals).toHaveLength(1)
    s = removePlayer(s, 'p2')
    expect(s.reveals).toEqual([])
    expect(s.current).toBe(1)
    expect(s.turn).toEqual({ step: 'start' })
    expect(removePlayer(s, 'ghost')).toEqual(s)
  })
})

// ---------- hidden information ----------

/** Random candidate action for whoever may act; may be illegal. */
function candidate(s: GameState, rng: Rng): [PlayerId, Action] {
  const pick = <T,>(xs: T[]) => xs[Math.floor(rng() * xs.length)]
  const active = s.players.filter((p) => !p.left)
  if (s.phase === 'peek') {
    const p = pick(active)
    const a = Math.floor(rng() * 4)
    return [p.id, { t: 'initialPeek', slots: [a, (a + 1 + Math.floor(rng() * 3)) % 4] }]
  }
  const me = s.players[s.current]
  const slot = () => Math.floor(rng() * me.hand.length)
  const r = rng()
  if (s.turn.step === 'start') {
    if (r < 0.65) return [me.id, { t: 'draw' }]
    if (r < 0.95) return [me.id, { t: 'takeDiscard', slots: r < 0.85 ? [slot()] : [slot(), slot()] }]
    return [me.id, { t: 'cabo' }]
  }
  if (s.turn.step === 'drawn') {
    if (r < 0.5) return [me.id, { t: 'discardDrawn' }]
    return [me.id, { t: 'exchange', slots: r < 0.85 ? [slot()] : [slot(), slot()] }]
  }
  if (r < 0.15) return [me.id, { t: 'skipPower' }]
  const other = pick(s.players)
  const theirSlot = Math.floor(rng() * Math.max(1, other.hand.length))
  const power = s.turn.power
  if (power === 'peek') return [me.id, { t: 'usePower', target: { power, slot: slot() } }]
  if (power === 'spy') return [me.id, { t: 'usePower', target: { power, player: other.id, slot: theirSlot } }]
  return [me.id, { t: 'usePower', target: { power, mySlot: slot(), player: other.id, theirSlot } }]
}

function assertNoLeak(s: GameState) {
  for (const viewer of s.players) {
    const v = viewFor(s, viewer.id)
    expect(JSON.stringify(v)).not.toContain('"deck"')
    expect(JSON.stringify(v)).not.toContain('"to"')
    expect(v.events.length).toBeLessThanOrEqual(20)
    s.players.forEach((p, pi) => {
      p.hand.forEach((slot, si) => {
        const seen = v.players[pi].hand[si]
        const ownReveal = p.id === viewer.id && s.reveals.some((r) => r.to === viewer.id && r.player === p.id && r.slot === si)
        if (seen.card !== null) {
          expect(slot.faceUp || ownReveal).toBe(true)
          expect(seen.card).toBe(slot.card)
        }
      })
    })
    expect(v.reveals).toEqual(s.reveals.filter((r) => r.to === viewer.id).map(({ to: _to, ...r }) => r))
    if (v.turn.step === 'drawn' && v.turn.card !== null) expect(s.current).toBe(s.players.indexOf(viewer))
  }
}

describe('hidden information', () => {
  it('viewFor never leaks hidden cards', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const rng = mulberry32(seed)
      const n = 2 + (seed % 3)
      let s = newGame(NAMES.slice(0, n).map((name, i) => ({ id: `p${i}`, name })), rng)
      let rounds = 0
      for (let step = 0; step < 200; step++) {
        if (s.phase === 'gameEnd') break
        if (s.phase === 'roundEnd') {
          s = nextRound(s, rng)
          rounds++
        } else if (n === 4 && step === 120) {
          s = removePlayer(s, s.players[s.current].id)
        } else {
          let applied = false
          for (let tries = 0; tries < 100 && !applied; tries++) {
            const [pid, a] = candidate(s, rng)
            const r = applyAction(s, pid, a)
            if (r.ok) {
              s = r.state
              applied = true
            }
          }
          if (!applied && s.turn.step === 'power') s = act(s, s.players[s.current].id, { t: 'skipPower' })
          else expect(applied).toBe(true)
        }
        expect(s.events.length).toBeLessThanOrEqual(20)
        assertNoLeak(s)
      }
      expect(rounds).toBeGreaterThan(0)
    }
  })
})

// Sample RoomViews for the dev gallery at /dev?f=<name>. Viewer is always Maya (p1) unless noted.
// Face-down slots are { card: null }; privately known values live only in `reveals` (or turn.card for my drawn card).
import type { Card, GameEvent, GameView, PlayerView, RoomPlayer, RoomView, RoundResult } from '../shared/protocol'

const NAMES = ['Maya', 'Sam', 'Alex', 'Priya']
const ids = ['p1', 'p2', 'p3', 'p4']

const roomPlayers = (n = 4, offline: string[] = []): RoomPlayer[] =>
  ids.slice(0, n).map((id, i) => ({ id, name: NAMES[i], online: !offline.includes(id) }))

/** Hand shorthand: null = face down, number = face up. */
const hand = (...cards: (Card | null)[]) => cards.map(c => ({ card: c, faceUp: c !== null }))
const down4 = () => hand(null, null, null, null)

function player(i: number, extra: Partial<PlayerView> = {}): PlayerView {
  return { id: ids[i], name: NAMES[i], hand: down4(), total: 0, resetUsed: false, left: false, peeked: true, history: [], ...extra }
}

let seq = 0
const ev = (text: string, highlight?: GameEvent['highlight']): GameEvent => ({ seq: ++seq, text, highlight })

function game(extra: Partial<GameView>): GameView {
  return {
    phase: 'turn',
    round: 1,
    players: [0, 1, 2, 3].map(i => player(i)),
    deckCount: 34,
    discardTop: 6,
    discardCount: 2,
    current: 0,
    startSeat: 0,
    turn: { step: 'start' },
    caboBy: null,
    deckOut: false,
    reveals: [],
    events: [],
    lastRound: null,
    winners: [],
    ...extra,
  }
}

const room = (g: GameView | null, extra: Partial<RoomView> = {}): RoomView => ({
  code: 'KXQB',
  hostId: 'p1',
  you: 'p1',
  players: roomPlayers(),
  game: g,
  ...extra,
})

/** Round 2, after one finished round. */
const midRound = () => [14, 22, 9, 31].map((total, i) => player(i, { total, history: [total], hand: i === 2 ? hand(6, null, null, null) : down4() }))
const midEvents = () => [
  ev('Round 2 begins — Sam starts'),
  ev('Sam drew from the deck', [{ player: 'p2', slot: 2 }]),
  ev('Sam swapped a card into slot 3', [{ player: 'p2', slot: 2 }]),
  ev('Alex took the 6 from the discard', [{ player: 'p3', slot: 0 }]),
  ev('Priya drew and discarded a 3'),
]

/** Drawn step for me: discard shows what's under the drawn card. */
const drawnForMe = (card: Card) =>
  room(game({ round: 2, startSeat: 1, players: midRound(), turn: { step: 'drawn', card }, discardTop: 3, events: [...midEvents(), ev('Maya drew from the deck')] }))

/** Power step for me: the power card I just discarded is on top. */
const powerForMe = (card: Card, power: 'peek' | 'spy' | 'swap') =>
  room(game({ round: 2, startSeat: 1, players: midRound(), turn: { step: 'power', power }, discardTop: card, events: [...midEvents(), ev(`Maya discarded a ${card}`)] }))

// ---------- round results ----------

function result(playerId: string, h: Card[], totalBefore: number, roundScore: number, notes: string[] = [], totalAfter = totalBefore + roundScore): RoundResult {
  return { playerId, hand: h, handTotal: h.reduce((a, b) => a + b, 0), roundScore, notes, totalBefore, totalAfter }
}

// Round 3: Sam called Cabo with 10 but Maya had 7 → Sam +10. Alex lands on exactly 100 → 50.
const caboPenaltyRound: RoundResult[] = [
  result('p1', [1, 0, 4, 2], 30, 7, ['Lowest hand']),
  result('p2', [2, 3, 5], 41, 20, ['Called Cabo with 10 — not lowest', '+10 Cabo penalty']),
  result('p3', [9, 8, 12, 6], 65, 35, ['Hit 100 → reset to 50'], 50),
  result('p4', [3, 4, 13], 48, 20),
]

// Round 2: Priya's Kamikaze (two 12s + two 13s) → she scores 0, everyone else 50.
const kamikazeRound: RoundResult[] = [
  result('p1', [1, 0, 4, 2], 12, 50, ['+50 from Priya’s Kamikaze']),
  result('p2', [5, 5, 2], 18, 50, ['+50 from Priya’s Kamikaze']),
  result('p3', [9, 1, 3, 6, 0], 25, 50, ['+50 from Priya’s Kamikaze']),
  result('p4', [12, 12, 13, 13], 30, 0, ['Kamikaze!']),
]

// Round 5, Sam wins alone; Alex goes over 100.
const finalSingle: RoundResult[] = [
  result('p1', [4, 6, 3], 63, 13),
  result('p2', [0, 1, 2], 58, 0, ['Called Cabo with lowest: 0']),
  result('p3', [11, 9, 10, 4], 76, 34),
  result('p4', [5, 7, 2, 8], 72, 22),
]

// Round 6, Maya and Alex tie on total and on last round → shared win.
const finalShared: RoundResult[] = [
  result('p1', [2, 3, 1], 75, 6),
  result('p2', [13, 9, 8, 5], 79, 35),
  result('p3', [0, 4, 2], 75, 6),
  result('p4', [7, 6, 3, 1], 76, 17),
]

/** Players + revealed hands for roundEnd/gameEnd views (all cards face up). */
const fromResults = (rs: RoundResult[], extra: (i: number) => Partial<PlayerView> = () => ({})) =>
  rs.map((r, i) => player(i, { hand: r.hand.map(card => ({ card, faceUp: true })), total: r.totalAfter, ...extra(i) }))

export const fixtures: Record<string, RoomView> = {
  // ---------- lobby ----------
  'lobby-host': room(null),
  'lobby-host-alone': room(null, { players: roomPlayers(1) }),
  'lobby-guest': room(null, { you: 'p3', players: roomPlayers(3) }),
  'lobby-offline': room(null, { players: roomPlayers(4, ['p4']) }),

  // ---------- peek phase ----------
  'peek-before': room(
    game({ phase: 'peek', deckCount: 35, discardCount: 1, players: [0, 1, 2, 3].map(i => player(i, { peeked: i === 1 })), events: [ev('Round 1 begins — everyone peeks at 2 cards')] }),
  ),
  'peek-after': room(
    game({
      phase: 'peek',
      deckCount: 35,
      discardCount: 1,
      players: [0, 1, 2, 3].map(i => player(i, { peeked: i <= 1 })),
      reveals: [
        { player: 'p1', slot: 0, card: 3 },
        { player: 'p1', slot: 3, card: 10 },
      ],
      events: [ev('Round 1 begins — everyone peeks at 2 cards'), ev('Sam peeked', [{ player: 'p2', slot: 1 }, { player: 'p2', slot: 2 }]), ev('Maya peeked', [{ player: 'p1', slot: 0 }, { player: 'p1', slot: 3 }])],
    }),
  ),

  // ---------- turn start ----------
  'turn-mine': room(game({ deckCount: 35, discardCount: 1, events: [ev('Everyone has peeked — Maya starts')] })),
  'turn-theirs': room(game({ current: 1, events: [ev('Everyone has peeked — Maya starts'), ev('Maya drew and discarded a 6')] })),
  'drawn-theirs': room(game({ current: 1, deckCount: 33, turn: { step: 'drawn', card: null }, events: [ev('Sam drew from the deck')] })),

  // ---------- drawn step (me) ----------
  'drawn-plain': drawnForMe(4),
  'drawn-peek': drawnForMe(7),
  'drawn-spy': drawnForMe(9),
  'drawn-swap': drawnForMe(11),

  // ---------- power step (me) ----------
  'power-peek': powerForMe(8, 'peek'),
  'power-spy': powerForMe(10, 'spy'),
  'power-swap': powerForMe(12, 'swap'),
  // After using Spy on Sam's slot 2: turn has passed, my reveal is still there until the next action.
  'spy-revealed': room(
    game({
      round: 2,
      startSeat: 1,
      players: midRound(),
      current: 1,
      discardTop: 10,
      reveals: [{ player: 'p2', slot: 2, card: 5 }],
      events: [...midEvents(), ev('Maya spied on Sam’s card', [{ player: 'p2', slot: 2 }])],
    }),
  ),

  // ---------- mid-game: face-up cards, uneven hands, Cabo called ----------
  'midgame-cabo': room(
    game({
      round: 3,
      players: [
        player(0, { hand: hand(null, 2, null, null), total: 30, history: [12, 18] }),
        player(1, { hand: hand(null, null, null), total: 41, history: [20, 21] }),
        player(2, { hand: hand(5, null, 8, null, null, null), total: 65, history: [30, 35] }),
        player(3, { hand: hand(null, null, 13, null), total: 48, history: [24, 24] }),
      ],
      deckCount: 12,
      discardTop: 9,
      discardCount: 23,
      current: 2,
      startSeat: 1,
      caboBy: 1,
      turn: { step: 'drawn', card: null },
      events: [
        ev('Priya took the 13 from the discard', [{ player: 'p4', slot: 2 }]),
        ev('Maya took the 2 from the discard', [{ player: 'p1', slot: 1 }]),
        ev('Sam called Cabo!'),
        ev('Alex drew from the deck'),
      ],
    }),
  ),

  // ---------- someone offline (I'm host, so I can remove them) ----------
  'offline-current': room(game({ round: 2, startSeat: 1, players: midRound(), current: 2, events: midEvents() }), { players: roomPlayers(4, ['p3']) }),

  // ---------- round end ----------
  'roundEnd-cabo': room(
    game({
      phase: 'roundEnd',
      round: 3,
      players: fromResults(caboPenaltyRound, i => ({ history: [[12, 18, 7], [20, 21, 20], [30, 35, 35], [24, 24, 20]][i], resetUsed: i === 2 })),
      deckCount: 9,
      discardTop: 4,
      discardCount: 26,
      current: 1,
      startSeat: 1,
      caboBy: 1,
      lastRound: caboPenaltyRound,
      events: [ev('Sam called Cabo!'), ev('Round 3 over')],
    }),
  ),
  'roundEnd-kamikaze': room(
    game({
      phase: 'roundEnd',
      round: 2,
      players: fromResults(kamikazeRound, i => ({ history: [[12, 50], [18, 50], [25, 50], [30, 0]][i] })),
      deckCount: 0,
      discardTop: 7,
      discardCount: 30,
      deckOut: true,
      lastRound: kamikazeRound,
      events: [ev('The deck ran out'), ev('Round 2 over — Kamikaze!')],
    }),
    { you: 'p2' },
  ),

  // ---------- game end ----------
  'gameEnd-single': room(
    game({
      phase: 'gameEnd',
      round: 5,
      players: fromResults(finalSingle, i => ({ history: [[12, 18, 7, 26, 13], [20, 21, 17, 0, 0], [10, 20, 25, 21, 34], [24, 24, 20, 4, 22]][i] })),
      caboBy: 1,
      lastRound: finalSingle,
      winners: ['p2'],
      events: [ev('Sam called Cabo!'), ev('Alex went over 100 — game over')],
    }),
  ),
  'gameEnd-shared': room(
    game({
      phase: 'gameEnd',
      round: 6,
      players: fromResults(finalShared, i => ({ history: [[10, 20, 15, 25, 5, 6], [20, 21, 17, 0, 21, 35], [9, 30, 12, 14, 10, 6], [24, 24, 20, 4, 4, 17]][i] })),
      lastRound: finalShared,
      winners: ['p1', 'p3'],
      events: [ev('Sam went over 100 — game over'), ev('Maya and Alex tie — shared win!')],
    }),
  ),
}

// ---------- appended by the results/how-to-play agent ----------

// Guest view (Sam). Priya left after round 2; Maya goes over 100 in round 4.
const finalWithLeft: RoundResult[] = [
  result('p1', [13, 9, 8, 11, 6], 60, 47),
  result('p2', [1, 2], 44, 0, ['Called Cabo with the lowest hand: 0']),
  result('p3', [4, 5, 3], 52, 12),
]
fixtures['gameEnd-left-guest'] = room(
  game({
    phase: 'gameEnd',
    round: 4,
    players: [
      ...fromResults(finalWithLeft, i => ({ history: [[20, 25, 15, 47], [24, 10, 10, 0], [30, 12, 10, 12]][i] })),
      player(3, { hand: [], total: 33, left: true, history: [18, 15] }),
    ],
    caboBy: 1,
    lastRound: finalWithLeft,
    winners: ['p2'],
    events: [ev('Priya left the game'), ev('Game over! Sam wins.')],
  }),
  { you: 'p2', players: roomPlayers(4, ['p4']) },
)

// Host removed Sam mid-round 3, leaving one player: game ends with no final round (lastRound null).
fixtures['gameEnd-abandoned'] = room(
  game({
    phase: 'gameEnd',
    round: 3,
    players: [player(0, { total: 30, history: [12, 18] }), player(1, { hand: [], total: 41, left: true, history: [20, 21] })],
    lastRound: null,
    winners: ['p1'],
    events: [ev('Sam left the game'), ev('Game over! Maya wins.')],
  }),
  { players: roomPlayers(2, ['p2']) },
)

// ---------- appended by the table agent ----------

// My Swap power after Sam called Cabo: Sam's cards are locked.
fixtures['power-swap-cabo'] = room(
  game({
    round: 3,
    players: [
      player(0, { hand: hand(null, 2, null, null), total: 30, history: [12, 18] }),
      player(1, { hand: hand(null, null, null), total: 41, history: [20, 21] }),
      player(2, { hand: hand(5, null, null, null, null), total: 65, history: [30, 35] }),
      player(3, { hand: hand(null, null, 13, null), total: 48, history: [24, 24] }),
    ],
    deckCount: 10,
    discardTop: 11,
    discardCount: 25,
    startSeat: 1,
    caboBy: 1,
    turn: { step: 'power', power: 'swap' },
    events: [ev('Sam called Cabo!'), ev('Alex drew and discarded a 4'), ev('Priya drew and discarded a 1'), ev('Maya discarded an 11')],
  }),
)

// Two players; my hand grew to 7 after mismatches (one taken discard face up). I'm holding a drawn 0.
fixtures['two-player-long-hand'] = room(
  game({
    round: 2,
    players: [
      player(0, { hand: hand(null, null, 2, null, null, null, null), total: 18, history: [18] }),
      player(1, { hand: hand(null, 6, 6, null, null), total: 9, history: [9] }),
    ],
    deckCount: 20,
    discardTop: 8,
    discardCount: 18,
    startSeat: 1,
    turn: { step: 'drawn', card: 0 },
    events: [ev('Sam swapped 2 cards — they didn’t match', [{ player: 'p2', slot: 1 }, { player: 'p2', slot: 2 }, { player: 'p2', slot: 4 }]), ev('Maya drew from the deck')],
  }),
  { players: roomPlayers(2) },
)

// Priya was removed by the host; Sam is using Spy on the last deck card's turn.
fixtures['left-power-theirs'] = room(
  game({
    round: 2,
    startSeat: 1,
    players: [...midRound().slice(0, 3), player(3, { hand: [], total: 31, left: true, history: [31] })],
    current: 1,
    deckCount: 0,
    discardTop: 10,
    discardCount: 30,
    deckOut: true,
    turn: { step: 'power', power: 'spy' },
    events: [...midEvents(), ev('Priya was removed by the host'), ev('Sam discarded a 10')],
  }),
  { players: roomPlayers(4, ['p4']) },
)

// Initial peek done; everyone else is still peeking (and Alex is offline).
fixtures['peek-waiting'] = room(
  game({
    phase: 'peek',
    deckCount: 35,
    discardCount: 1,
    players: [0, 1, 2, 3].map(i => player(i, { peeked: i === 0 })),
    events: [ev('Round 1 begins — everyone peeks at 2 cards'), ev('Maya peeked', [{ player: 'p1', slot: 1 }, { player: 'p1', slot: 2 }])],
  }),
  { players: roomPlayers(4, ['p3']) },
)

// Two players, Sam called Cabo, I discarded a 12: nobody I'm allowed to swap with → only Skip.
fixtures['power-swap-nobody'] = room(
  game({
    round: 2,
    players: [player(0, { total: 18, history: [18] }), player(1, { hand: hand(null, null, null), total: 9, history: [9] })],
    deckCount: 15,
    discardTop: 12,
    discardCount: 22,
    startSeat: 1,
    caboBy: 1,
    turn: { step: 'power', power: 'swap' },
    events: [ev('Sam called Cabo!'), ev('Maya discarded a 12')],
  }),
  { players: roomPlayers(2) },
)

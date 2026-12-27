// Sample RoomViews for the dev gallery at /dev?f=<name>. Viewer is always Maya (p1) unless noted.
// Face-down slots are { card: null }; privately known values live only in `reveals` (or turn.card for my drawn card).
import { cardName, cardValue, type Card, type GameEvent, type GameView, type PlayerView, type RoomPlayer, type RoomView, type RoundResult } from '../shared/protocol'

const NAMES = ['Maya', 'Sam', 'Alex', 'Priya']
const ids = ['p1', 'p2', 'p3', 'p4']

const roomPlayers = (n = 4, offline: string[] = []): RoomPlayer[] =>
  ids.slice(0, n).map((id, i) => ({ id, name: NAMES[i], online: !offline.includes(id) }))

/** Hand shorthand: null = face down, a card = face up. */
const hand = (...cards: (Card | null)[]) => cards.map(c => ({ card: c, faceUp: c !== null }))
const down4 = () => hand(null, null, null, null)

function player(i: number, extra: Partial<PlayerView> = {}): PlayerView {
  return { id: ids[i], name: NAMES[i], hand: down4(), total: 0, resetUsed: false, left: false, peeked: true, history: [], ...extra }
}

let seq = 0
const ev = (text: string, highlight?: GameEvent['highlight'], by?: string): GameEvent => ({ seq: ++seq, text, highlight, by })
/** An event by me (Maya), which the table shows as "You …". */
const mine = (text: string, highlight?: GameEvent['highlight']) => ev(text, highlight, 'p1')
const C = cardName

function game(extra: Partial<GameView>): GameView {
  return {
    phase: 'turn',
    round: 1,
    players: [0, 1, 2, 3].map(i => player(i)),
    deckCount: 34,
    discardTop: '6D',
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
const midRound = () => [14, 22, 9, 31].map((total, i) => player(i, { total, history: [total], hand: i === 2 ? hand('6C', null, null, null) : down4() }))
const midEvents = () => [
  ev('Sam goes first'),
  ev('Sam drew a card'),
  ev(`Sam kept the drawn card and discarded ${C('8S')}`, [{ player: 'p2', slot: 2 }]),
  ev(`Alex took ${C('6C')} and discarded ${C('9D')}`, [{ player: 'p3', slot: 0 }]),
  ev('Priya drew a card'),
  ev(`Priya discarded ${C('3H')}`),
]

/** Drawn step for me: discard shows what's under the drawn card. */
const drawnForMe = (card: Card) =>
  room(game({ round: 2, startSeat: 1, players: midRound(), turn: { step: 'drawn', card }, discardTop: '3H', events: [...midEvents(), mine('Maya drew a card')] }))

/** Power step for me: the power card I just discarded is on top. */
const powerForMe = (card: Card, power: 'peek' | 'spy' | 'swap') =>
  room(game({ round: 2, startSeat: 1, players: midRound(), turn: { step: 'power', power }, discardTop: card, events: [...midEvents(), mine(`Maya discarded ${C(card)}`)] }))

// ---------- round results ----------

function result(playerId: string, h: Card[], totalBefore: number, roundScore: number, notes: string[] = [], totalAfter = totalBefore + roundScore): RoundResult {
  return { playerId, hand: h, handTotal: h.reduce((a, c) => a + cardValue(c), 0), roundScore, notes, totalBefore, totalAfter }
}

// Round 3: Sam called Cabo with 10 but Maya had 7 → Sam +10. Alex lands on exactly 100 → 50.
const caboPenaltyRound: RoundResult[] = [
  result('p1', ['AS', 'KD', '4C', '2H'], 30, 7),
  result('p2', ['2D', '3S', '5C'], 41, 20, ['+10, not the lowest']),
  result('p3', ['9C', '8H', 'QS', '6D'], 65, 35, ['Exactly 100: back to 50'], 50),
  result('p4', ['3D', '4H', 'KC'], 48, 20),
]

// Round 2: Priya's Kamikaze (two Queens + two black Kings) → she scores 0, everyone else 50.
const kamikazeRound: RoundResult[] = [
  result('p1', ['AH', 'KH', '4S', '2C'], 12, 50, ['+50 from Priya’s Kamikaze']),
  result('p2', ['5H', '5S', '2S'], 18, 50, ['+50 from Priya’s Kamikaze']),
  result('p3', ['9S', 'AC', '3C', '6H', 'KD'], 25, 50, ['+50 from Priya’s Kamikaze']),
  result('p4', ['QH', 'QC', 'KS', 'KC'], 30, 0, ['Kamikaze: 0']),
]

// Round 5, Sam wins alone; Alex goes over 100.
const finalSingle: RoundResult[] = [
  result('p1', ['4D', '6C', '3H'], 63, 13),
  result('p2', ['KH', 'AD', '2S'], 58, 0, ['Lowest hand: 0']),
  result('p3', ['JD', '9C', '10H', '4S'], 76, 34),
  result('p4', ['5D', '7S', '2H', '8D'], 72, 22),
]

// Round 6, Maya and Alex tie on total and on last round → shared win.
const finalShared: RoundResult[] = [
  result('p1', ['2C', '3D', 'AS'], 75, 6),
  result('p2', ['KS', '9H', '8C', '5S'], 79, 35),
  result('p3', ['KD', '4H', '2D'], 75, 6),
  result('p4', ['7H', '6S', '3C', 'AH'], 76, 17),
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
    game({ phase: 'peek', deckCount: 35, discardCount: 1, players: [0, 1, 2, 3].map(i => player(i, { peeked: i === 1 })), events: [ev('Sam goes first')] }),
  ),
  'peek-after': room(
    game({
      phase: 'peek',
      deckCount: 35,
      discardCount: 1,
      players: [0, 1, 2, 3].map(i => player(i, { peeked: i <= 1 })),
      reveals: [
        { player: 'p1', slot: 0, card: '3C' },
        { player: 'p1', slot: 3, card: '10D' },
      ],
      events: [ev('Sam goes first'), ev('Sam looked at 2 cards', [{ player: 'p2', slot: 1 }, { player: 'p2', slot: 2 }]), mine('Maya looked at 2 cards', [{ player: 'p1', slot: 0 }, { player: 'p1', slot: 3 }])],
    }),
  ),

  // ---------- turn start ----------
  'turn-mine': room(game({ deckCount: 35, discardCount: 1, events: [ev('Maya goes first'), ev('Everyone has looked')] })),
  'turn-theirs': room(game({ current: 1, events: [ev('Everyone has looked'), mine('Maya drew a card'), mine(`Maya discarded ${C('6D')}`)] })),
  'drawn-theirs': room(game({ current: 1, deckCount: 33, turn: { step: 'drawn', card: null }, events: [ev('Sam drew a card')] })),

  // ---------- drawn step (me) ----------
  'drawn-plain': drawnForMe('4S'),
  'drawn-peek': drawnForMe('7D'),
  'drawn-spy': drawnForMe('9H'),
  'drawn-swap': drawnForMe('JC'),
  'drawn-blackking': drawnForMe('KS'),

  // ---------- power step (me) ----------
  'power-peek': powerForMe('8C', 'peek'),
  'power-spy': powerForMe('10S', 'spy'),
  'power-swap': powerForMe('QD', 'swap'),
  // After using Spy on Sam's slot 2: turn has passed, my reveal is still there until the next action.
  'spy-revealed': room(
    game({
      round: 2,
      startSeat: 1,
      players: midRound(),
      current: 1,
      discardTop: '10S',
      reveals: [{ player: 'p2', slot: 2, card: '5D' }],
      events: [...midEvents(), mine('Maya spied on Sam’s card', [{ player: 'p2', slot: 2 }])],
    }),
  ),

  // ---------- mid-game: face-up cards, uneven hands, Cabo called ----------
  'midgame-cabo': room(
    game({
      round: 3,
      players: [
        player(0, { hand: hand(null, 'KH', null, null), total: 30, history: [12, 18] }),
        player(1, { hand: hand(null, null, null), total: 41, history: [20, 21] }),
        player(2, { hand: hand('5C', null, '8H', null, null, null), total: 65, history: [30, 35] }),
        player(3, { hand: hand(null, null, 'KS', null), total: 48, history: [24, 24] }),
      ],
      deckCount: 12,
      discardTop: '9D',
      discardCount: 23,
      current: 2,
      startSeat: 1,
      caboBy: 1,
      turn: { step: 'drawn', card: null },
      events: [
        ev(`Priya took ${C('KS')} and discarded ${C('7H')}`, [{ player: 'p4', slot: 2 }]),
        mine(`Maya took ${C('KH')} and discarded ${C('9C')}`, [{ player: 'p1', slot: 1 }]),
        ev('Sam called Cabo'),
        ev('Alex drew a card'),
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
      discardTop: '4D',
      discardCount: 26,
      current: 1,
      startSeat: 1,
      caboBy: 1,
      lastRound: caboPenaltyRound,
      events: [ev('Sam called Cabo'), ev('Round 3 is over')],
    }),
  ),
  'roundEnd-kamikaze': room(
    game({
      phase: 'roundEnd',
      round: 2,
      players: fromResults(kamikazeRound, i => ({ history: [[12, 50], [18, 50], [25, 50], [30, 0]][i] })),
      deckCount: 0,
      discardTop: '7C',
      discardCount: 30,
      deckOut: true,
      lastRound: kamikazeRound,
      events: [ev('The deck is empty'), ev('Round 2 is over')],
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
      events: [ev('Sam called Cabo'), ev('Round 5 is over'), ev('Sam wins')],
    }),
  ),
  'gameEnd-shared': room(
    game({
      phase: 'gameEnd',
      round: 6,
      players: fromResults(finalShared, i => ({ history: [[10, 20, 15, 25, 5, 6], [20, 21, 17, 0, 21, 35], [9, 30, 12, 14, 10, 6], [24, 24, 20, 4, 4, 17]][i] })),
      lastRound: finalShared,
      winners: ['p1', 'p3'],
      events: [ev('Round 6 is over'), ev('Maya and Alex share the win')],
    }),
  ),
}

// ---------- appended by the results/how-to-play agent ----------

// Guest view (Sam). Priya left after round 2; Maya goes over 100 in round 4.
const finalWithLeft: RoundResult[] = [
  result('p1', ['KC', '9D', '8S', 'JH', '6H'], 60, 47),
  result('p2', ['AC', '2H'], 44, 0, ['Lowest hand: 0']),
  result('p3', ['4C', '5H', '3S'], 52, 12),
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
    events: [ev('Priya left'), ev('Round 4 is over'), ev('Sam wins')],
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
    events: [ev('Sam left'), ev('Maya wins')],
  }),
  { players: roomPlayers(2, ['p2']) },
)

// ---------- appended by the table agent ----------

// My Swap power after Sam called Cabo: Sam's cards are locked.
fixtures['power-swap-cabo'] = room(
  game({
    round: 3,
    players: [
      player(0, { hand: hand(null, 'KH', null, null), total: 30, history: [12, 18] }),
      player(1, { hand: hand(null, null, null), total: 41, history: [20, 21] }),
      player(2, { hand: hand('5C', null, null, null, null), total: 65, history: [30, 35] }),
      player(3, { hand: hand(null, null, 'KS', null), total: 48, history: [24, 24] }),
    ],
    deckCount: 10,
    discardTop: 'JS',
    discardCount: 25,
    startSeat: 1,
    caboBy: 1,
    turn: { step: 'power', power: 'swap' },
    events: [ev('Sam called Cabo'), ev(`Alex discarded ${C('4C')}`), ev(`Priya discarded ${C('AD')}`), mine(`Maya discarded ${C('JS')}`)],
  }),
)

// Two players; my hand grew to 7 after mismatches (one taken discard face up). I'm holding a drawn red King (0).
fixtures['two-player-long-hand'] = room(
  game({
    round: 2,
    players: [
      player(0, { hand: hand(null, null, '2C', null, null, null, null), total: 18, history: [18] }),
      player(1, { hand: hand(null, '6H', '9S', null, null), total: 9, history: [9] }),
    ],
    deckCount: 20,
    discardTop: '8H',
    discardCount: 18,
    startSeat: 1,
    turn: { step: 'drawn', card: 'KD' },
    events: [ev(`Sam kept the drawn card. No match: ${C('6H')}, ${C('9S')} stay face up`, [{ player: 'p2', slot: 1 }, { player: 'p2', slot: 2 }, { player: 'p2', slot: 4 }]), mine('Maya drew a card')],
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
    discardTop: '10D',
    discardCount: 30,
    deckOut: true,
    turn: { step: 'power', power: 'spy' },
    events: [...midEvents(), ev('Priya left'), ev('The deck is empty'), ev(`Sam discarded ${C('10D')}`)],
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
    events: [ev('Maya goes first'), mine('Maya looked at 2 cards', [{ player: 'p1', slot: 1 }, { player: 'p1', slot: 2 }])],
  }),
  { players: roomPlayers(4, ['p3']) },
)

// Two players, Sam called Cabo, I discarded a Queen: nobody I'm allowed to swap with → only Skip.
fixtures['power-swap-nobody'] = room(
  game({
    round: 2,
    players: [player(0, { total: 18, history: [18] }), player(1, { hand: hand(null, null, null), total: 9, history: [9] })],
    deckCount: 15,
    discardTop: 'QS',
    discardCount: 22,
    startSeat: 1,
    caboBy: 1,
    turn: { step: 'power', power: 'swap' },
    events: [ev('Sam called Cabo'), mine(`Maya discarded ${C('QS')}`)],
  }),
  { players: roomPlayers(2) },
)

// ---------- appended by the table builder (Paper redesign) ----------

// Layout worst case (DESIGN.md proof shots): Sam called Cabo, Alex and I hold 6 cards, Priya offline, I drew J♣.
fixtures['drawn-worst'] = room(
  game({
    round: 4,
    players: [
      player(0, { hand: hand(null, null, 'KH', null, null, null), total: 30, history: [12, 8, 10] }),
      player(1, { hand: hand(null, null, null), total: 41, history: [20, 11, 10] }),
      player(2, { hand: hand(null, null, null, null, null, null), total: 65, history: [30, 25, 10] }),
      player(3, { hand: hand(null, null, 'KS', null), total: 48, history: [24, 14, 10] }),
    ],
    deckCount: 4,
    discardTop: '9D',
    discardCount: 30,
    startSeat: 1,
    caboBy: 1,
    turn: { step: 'drawn', card: 'JC' },
    events: [ev('Sam called Cabo'), ev(`Alex discarded ${C('9D')}`), mine('Maya drew a card')],
  }),
  { players: roomPlayers(4, ['p4']) },
)

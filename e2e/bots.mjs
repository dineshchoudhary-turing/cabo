// Bot soak test: plays full Cabo games over the real WebSocket protocol with random legal moves
// (legality derived only from the RoomView each bot receives) and checks invariants on every view.
// No dependencies (Node 24 global WebSocket). Start the app first (npx vite --port 5185), then:
//   node e2e/bots.mjs http://localhost:5185 [games=20]
// Games cycle through 2, 3 and 4 players. In every game one non-host bot disconnects while holding a
// drawn card and reconnects with its token. The host and one guest also retry their first hello on a
// fresh socket (as after a lost welcome) and must resume the same seat. Exit code 1 if any check failed.

const BASE = process.argv[2] ?? 'http://localhost:5185'
const GAMES = Number(process.argv[3] ?? 20)
const WS_BASE = BASE.replace(/^http/, 'ws')
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ'
const NAMES = ['Ann', 'Ben', 'Cat', 'Dan']
const GAME_TIMEOUT_MS = 120_000

/** Copy of cardValue in src/shared/protocol.ts: 'QH' → 12, '10S' → 10, red K → 0, black K → 13. */
const cardValue = (c) => {
  const r = c.slice(0, -1)
  return r === 'A' ? 1 : r === 'J' ? 11 : r === 'Q' ? 12 : r === 'K' ? ('HD'.includes(c.at(-1)) ? 0 : 13) : Number(r)
}
const powerOf = (c) => {
  const v = cardValue(c)
  return v === 7 || v === 8 ? 'peek' : v === 9 || v === 10 ? 'spy' : v === 11 || v === 12 ? 'swap' : null
}
const pick = (a) => a[Math.floor(Math.random() * a.length)]
const sum = (a) => a.reduce((x, y) => x + y, 0)
const handSum = (cards) => sum(cards.map(cardValue))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const randomCode = () => Array.from({ length: 4 }, () => pick([...ALPHABET])).join('')

const failures = []

async function waitFor(pred, ms, what) {
  const until = Date.now() + ms
  while (!pred()) {
    if (Date.now() > until) throw new Error(`timed out waiting for ${what}`)
    await sleep(5)
  }
}

class Bot {
  constructor(game, name) {
    this.game = game
    this.name = name
    this.view = null
    this.token = crypto.randomUUID() // client-chosen, sent on the first hello like the real client
    this.playerId = null
    this.actedSeq = null // one turn action per event seq
    this.peekRound = 0
    this.peekSlots = []
    this.lastAction = null
  }

  /** Open a socket and say hello; resolves with the welcome message, rejects on an error reply. */
  connect(hello) {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(`${WS_BASE}/ws/${this.game.code}`)
      this.ws = ws
      ws.onopen = () => ws.send(JSON.stringify(hello))
      ws.onerror = () => reject(new Error(`${this.name}: socket error`))
      ws.onmessage = (e) => {
        if (ws !== this.ws) return
        const msg = JSON.parse(e.data)
        if (msg.type === 'welcome') {
          if (this.playerId && msg.playerId !== this.playerId) this.game.fail(`${this.name} resumed as a different player`)
          if (hello.token && msg.token !== hello.token) this.game.fail(`${this.name} was given a different token than it sent`)
          this.token = msg.token
          this.playerId = msg.playerId
          resolve(msg)
        } else if (msg.type === 'room') {
          this.view = msg.room
          this.game.onView(this, msg.room, e.data)
        } else if (msg.type === 'error') {
          if (!this.playerId) return reject(new Error(`${this.name}: ${msg.code} ${msg.message}`))
          this.game.onError(this, msg)
        }
      }
    })
  }

  send(msg) {
    this.lastAction = msg
    this.ws.send(JSON.stringify(msg))
  }
}

class Game {
  constructor(num, n, caboChance) {
    this.num = num
    this.n = n
    this.caboChance = caboChance // lower → more rounds end by the deck running out
    this.code = randomCode()
    this.bots = NAMES.slice(0, n).map((name) => new Bot(this, name))
    this.host = this.bots[0]
    this.leaver = this.bots[n - 1] // disconnects mid-turn once
    this.reconnect = 'pending' // pending → away → back
    this.illegal = 0
    this.endings = [] // how each round ended: 'cabo' | 'deck'
    this.actions = 0
    this.roundsChecked = 0
    this.totals = {} // playerId → total at the start of the current round
    this.resetUsed = {}
    this.turnStarts = [] // seats whose turn started after Cabo this round
    this.lastCurrent = null
    this.done = null
  }

  fail(msg) {
    failures.push(`game ${this.num} (${this.n}p, ${this.code}): ${msg}`)
    console.error(`  FAIL ${msg}`)
  }

  async play() {
    for (let tries = 0; ; tries++) {
      try {
        await this.host.connect({ type: 'hello', name: this.host.name, token: this.host.token, create: true })
        break
      } catch (e) {
        if (tries > 3 || !String(e.message).includes('taken')) throw e
        this.code = randomCode()
      }
    }
    // Retry the create and the first join on fresh sockets, as after a lost welcome: each must resume the
    // same seat (not 'taken', not a duplicate). connect() checks the id; the lobby-size wait catches duplicates.
    const retry = (b, extra) => {
      b.ws.close()
      return b.connect({ type: 'hello', name: b.name, token: b.token, ...extra })
    }
    await retry(this.host, { create: true })
    for (const b of this.bots.slice(1)) await b.connect({ type: 'hello', name: b.name, token: b.token })
    await retry(this.bots[1], {})
    await waitFor(() => this.bots.every((b) => b.view?.players.length === this.n), 3000, 'everyone in the lobby')

    const finished = new Promise((resolve, reject) => {
      this.done = resolve
      this.abort = reject
    })
    this.host.send({ type: 'start' })
    const timer = setTimeout(() => this.abort(new Error('game did not reach gameEnd in time')), GAME_TIMEOUT_MS)
    try {
      await finished
    } finally {
      clearTimeout(timer)
      for (const b of this.bots) b.ws.close()
    }
  }

  onError(bot, msg) {
    this.illegal++
    const g = bot.view?.game
    this.fail(`${bot.name} got ${msg.code} "${msg.message}" for ${JSON.stringify(bot.lastAction)} (phase ${g?.phase}, turn ${JSON.stringify(g?.turn)})`)
    if (this.illegal > 5) return this.abort(new Error('too many illegal moves'))
    bot.actedSeq = null // try something else
    setTimeout(() => this.decide(bot), 0)
  }

  onView(bot, room, raw) {
    this.checkPrivacy(bot, room, raw)
    if (bot === this.host) this.observe(room)
    if (bot === this.leaver && this.reconnect === 'away') {
      const g = room.game
      const me = g.players.findIndex((p) => p.id === room.you)
      if (g.current !== me || g.turn.step !== 'drawn' || g.turn.card !== this.leaverCard) this.fail(`after reconnect ${bot.name} lost the drawn card: ${JSON.stringify(g.turn)}`)
      this.reconnect = 'back'
    }
    setTimeout(() => this.decide(bot), Math.random() * 3)
  }

  /** Views must hold only what this bot may see. */
  checkPrivacy(bot, room, raw) {
    if (room.you !== bot.playerId) this.fail(`${bot.name} got a view for ${room.you}`)
    if (raw.includes('"deck"') || raw.includes('"token"')) this.fail(`${bot.name}'s view contains deck or token fields`)
    for (const b of this.bots) if (b.token && raw.includes(b.token)) this.fail(`${bot.name}'s view contains ${b.name}'s token`)
    const g = room.game
    if (!g || g.phase === 'roundEnd' || g.phase === 'gameEnd') return
    if (g.lastRound !== null) this.fail(`lastRound visible during ${g.phase}`)

    const meSeat = g.players.findIndex((p) => p.id === room.you)
    const me = g.players[meSeat]
    const last = g.events.at(-1)?.text ?? ''
    const sent = bot.lastAction?.action
    const allowed = (r) => {
      if (r.player === me.id) {
        const initial = (g.phase === 'peek' || last.startsWith('Everyone has looked')) && bot.peekSlots.includes(r.slot)
        const peek = last.startsWith(`${me.name} peeked`) && sent?.target?.power === 'peek' && sent.target.slot === r.slot
        return initial || peek
      }
      return last.startsWith(`${me.name} spied`) && sent?.target?.power === 'spy' && sent.target.player === r.player && sent.target.slot === r.slot
    }
    for (const r of g.reveals) if (!allowed(r)) this.fail(`${bot.name} sees a reveal it shouldn't: ${JSON.stringify(r)} after "${last}"`)
    g.players.forEach((p) =>
      p.hand.forEach((s, j) => {
        if (s.card === null || s.faceUp) return
        if (p.id !== me.id || !g.reveals.some((r) => r.player === p.id && r.slot === j)) this.fail(`${bot.name} sees ${p.name}'s hidden card ${j}`)
      }),
    )
    if (g.turn.step === 'drawn' && g.current !== meSeat && g.turn.card !== null) this.fail(`${bot.name} sees another player's drawn card`)
    if (g.turn.step === 'drawn' && g.current === meSeat && g.turn.card === null) this.fail(`${bot.name} can't see its own drawn card`)
  }

  /** Host's views: track turn order after Cabo, check every round's scores and the game end. */
  observe(room) {
    const g = room.game
    if (!g) return
    if (g.phase === 'peek') {
      this.turnStarts = []
      this.lastCurrent = null
      for (const p of g.players) {
        this.totals[p.id] = p.total
        this.resetUsed[p.id] = p.resetUsed
      }
    }
    if (g.phase === 'turn' && g.current !== this.lastCurrent) {
      this.lastCurrent = g.current
      if (g.caboBy !== null) this.turnStarts.push(g.current)
    }
    if ((g.phase === 'roundEnd' || g.phase === 'gameEnd') && this.roundsChecked < g.round && g.lastRound) {
      this.roundsChecked = g.round
      this.checkRound(g)
    }
    if (g.phase === 'gameEnd' && !this.winner) this.checkGameEnd(g)
  }

  checkRound(g) {
    const lr = g.lastRound
    const tag = `round ${g.round}`
    if (g.caboBy === null && !g.deckOut) this.fail(`${tag} ended without Cabo or deck-out`)
    this.endings.push(g.deckOut ? 'deck' : 'cabo')
    if (g.caboBy !== null && !g.deckOut) {
      // Each other active player gets exactly one more turn, clockwise from the caller.
      const expected = []
      for (let i = 1; i < g.players.length; i++) {
        const seat = (g.caboBy + i) % g.players.length
        if (!g.players[seat].left) expected.push(seat)
      }
      if (expected.join() !== this.turnStarts.join()) this.fail(`${tag}: turns after Cabo were [${this.turnStarts}], expected [${expected}]`)
    }
    const lowest = Math.min(...lr.map((r) => r.handTotal))
    const kami = lr.findIndex((r) => r.hand.map(cardValue).sort((a, b) => a - b).join() === '12,12,13,13')
    const callerId = g.caboBy === null ? null : g.players[g.caboBy].id
    for (const [i, r] of lr.entries()) {
      const p = g.players.find((x) => x.id === r.playerId)
      const who = `${tag} ${p.name}`
      if (handSum(r.hand) !== r.handTotal) this.fail(`${who}: hand ${r.hand} doesn't add up to ${r.handTotal}`)
      if (p.hand.map((s) => s.card).join() !== r.hand.join() || !p.hand.every((s) => s.faceUp)) this.fail(`${who}: revealed hand differs from lastRound`)
      const want = kami !== -1 ? (i === kami ? 0 : 50) : r.playerId === callerId ? (r.handTotal <= lowest ? 0 : r.handTotal + 10) : r.handTotal
      if (r.roundScore !== want) this.fail(`${who}: round score ${r.roundScore}, expected ${want}`)
      if (r.totalBefore !== this.totals[r.playerId]) this.fail(`${who}: totalBefore ${r.totalBefore}, expected ${this.totals[r.playerId]}`)
      const raw = r.totalBefore + r.roundScore
      const after = raw === 100 && !this.resetUsed[r.playerId] ? 50 : raw
      if (r.totalAfter !== after) this.fail(`${who}: totalAfter ${r.totalAfter}, expected ${after}`)
      if (p.total !== r.totalAfter) this.fail(`${who}: shown total ${p.total} != totalAfter ${r.totalAfter}`)
      if (p.history.at(-1) !== r.roundScore || p.history.length !== g.round) this.fail(`${who}: history ${p.history} doesn't end with ${r.roundScore}`)
      if (sum(p.history) !== p.total && !p.resetUsed) this.fail(`${who}: history sums to ${sum(p.history)}, total ${p.total}`)
    }
  }

  checkGameEnd(g) {
    const active = g.players.filter((p) => !p.left)
    if (!active.some((p) => p.total > 100)) this.fail('game ended with nobody over 100')
    const best = Math.min(...active.map((p) => p.total))
    let tied = active.filter((p) => p.total === best)
    const bestLast = Math.min(...tied.map((p) => p.history.at(-1)))
    tied = tied.filter((p) => p.history.at(-1) === bestLast)
    if (tied.map((p) => p.id).join() !== g.winners.join()) this.fail(`winners ${g.winners}, expected ${tied.map((p) => p.id)}`)
    this.winner = tied.map((p) => p.name).join(' & ')
    this.done()
  }

  decide(bot) {
    const room = bot.view
    const g = room?.game
    if (!g || bot.ws.readyState !== WebSocket.OPEN) return
    const meSeat = g.players.findIndex((p) => p.id === room.you)
    const me = g.players[meSeat]
    if (g.phase === 'peek') {
      if (me.peeked || bot.peekRound === g.round) return
      bot.peekRound = g.round
      bot.peekSlots = shuffled(me.hand.map((_, i) => i)).slice(0, 2)
      return this.act(bot, { t: 'initialPeek', slots: bot.peekSlots })
    }
    if (g.phase === 'roundEnd') {
      if (bot === this.host && this.nextRoundFor !== g.round) {
        this.nextRoundFor = g.round
        bot.send({ type: 'nextRound' })
      }
      return
    }
    if (g.phase !== 'turn' || g.current !== meSeat) return
    const seq = g.events.at(-1).seq
    if (bot.actedSeq === seq) return
    bot.actedSeq = seq

    if (bot === this.leaver && this.reconnect === 'pending' && g.turn.step === 'drawn') return this.dropAndResume(bot, g.turn.card)
    this.act(bot, chooseAction(g, me, meSeat, this.caboChance))
  }

  act(bot, action) {
    this.actions++
    bot.send({ type: 'action', action })
  }

  /** Close the socket while holding a drawn card, wait until others see us offline, come back with the token. */
  async dropAndResume(bot, card) {
    this.reconnect = 'dropping'
    this.leaverCard = card
    bot.ws.close()
    try {
      await waitFor(() => this.host.view.players.find((p) => p.id === bot.playerId)?.online === false, 3000, 'others to see the leaver offline')
      bot.actedSeq = null
      this.reconnect = 'away'
      await bot.connect({ type: 'hello', name: bot.name, token: bot.token })
    } catch (e) {
      this.abort(e)
    }
  }
}

function shuffled(a) {
  const b = [...a]
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[b[i], b[j]] = [b[j], b[i]]
  }
  return b
}

/** Slots to exchange: sometimes a pair we know matches, else 1–3 random distinct slots. */
function chooseSlots(g, me) {
  const known = me.hand.map((s, i) => s.card ?? g.reveals.find((r) => r.player === me.id && r.slot === i)?.card ?? null)
  for (let i = 0; i < known.length; i++)
    for (let j = i + 1; j < known.length; j++) if (known[i] !== null && known[j] !== null && cardValue(known[i]) === cardValue(known[j]) && Math.random() < 0.7) return [i, j]
  const k = Math.random() < 0.75 ? 1 : Math.random() < 0.8 ? 2 : 3
  return shuffled(me.hand.map((_, i) => i)).slice(0, Math.min(k, me.hand.length))
}

/** A random legal action, judged only from this player's view. */
function chooseAction(g, me, meSeat, caboChance) {
  const t = g.turn
  const others = g.players.filter((p, seat) => seat !== meSeat && !p.left)
  if (t.step === 'start') {
    if (g.caboBy === null && Math.random() < caboChance) return { t: 'cabo' }
    if (g.discardTop !== null && (g.deckCount === 0 || Math.random() < 0.25)) return { t: 'takeDiscard', slots: chooseSlots(g, me) }
    return { t: 'draw' }
  }
  if (t.step === 'drawn') {
    if (powerOf(t.card) || Math.random() < 0.4) return { t: 'discardDrawn' }
    return { t: 'exchange', slots: chooseSlots(g, me) }
  }
  const targets = []
  if (t.power === 'peek') me.hand.forEach((s, slot) => !s.faceUp && targets.push({ power: 'peek', slot }))
  if (t.power === 'spy') for (const p of others) p.hand.forEach((s, slot) => !s.faceUp && targets.push({ power: 'spy', player: p.id, slot }))
  if (t.power === 'swap')
    for (const p of others.filter((p) => g.players.indexOf(p) !== g.caboBy))
      p.hand.forEach((_, theirSlot) => me.hand.forEach((_, mySlot) => targets.push({ power: 'swap', mySlot, player: p.id, theirSlot })))
  if (!targets.length || Math.random() < 0.15) return { t: 'skipPower' }
  return { t: 'usePower', target: pick(targets) }
}

console.log(`Playing ${GAMES} games against ${BASE}`)
let ok = 0
for (let i = 1; i <= GAMES; i++) {
  const game = new Game(i, [2, 3, 4][(i - 1) % 3], [0.08, 0.02, 0][Math.floor((i - 1) / 3) % 3])
  const before = failures.length
  try {
    await game.play()
    if (game.reconnect !== 'back') game.fail(`reconnect test did not run (state ${game.reconnect})`)
  } catch (e) {
    game.fail(e.message)
  }
  const clean = failures.length === before
  if (clean) ok++
  console.log(
    `game ${i}: ${game.n} players, rounds ended by [${game.endings}], ${game.actions} actions, winner ${game.winner ?? '-'}, reconnect ${game.reconnect}${clean ? '' : ' — FAILED'}`,
  )
}
console.log(`\n${ok}/${GAMES} games clean, ${failures.length} failures`)
for (const f of failures) console.log(' - ' + f)
process.exit(failures.length ? 1 : 0)

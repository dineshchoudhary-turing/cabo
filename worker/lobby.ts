// Pure room logic (lobby, seats, host, routing to the engine). No I/O, so it's testable without workerd.
import { MAX_PLAYERS, MIN_PLAYERS } from '../src/shared/protocol'
import type { ClientMsg, ErrorCode, GameState, PlayerId, RoomView, ServerMsg } from '../src/shared/protocol'
import { applyAction, newGame, nextRound, removePlayer, viewFor, type Rng } from '../src/game/engine'

export interface RoomPlayerState {
  id: PlayerId
  name: string
  /** Secret: lets this browser resume the seat. Never sent to other players. */
  token: string
  online: boolean
}

export interface RoomState {
  code: string
  hostId: PlayerId
  /** Seat order. */
  players: RoomPlayerState[]
  game: GameState | null
  lastActive: number
}

export type Outcome = { room: RoomState; reply?: ServerMsg; broadcast: boolean }

const MAX_MSG_LENGTH = 2000
const MAX_NAME = 16
const MIN_TOKEN = 16

export function emptyRoom(code: string, now: number): RoomState {
  return { code, hostId: '', players: [], game: null, lastActive: now }
}

/** JSON-parse and shape-check a client message. Returns null for anything malformed. Field contents of
 *  an action (slots, targets) are validated by the engine. */
export function parseClientMsg(raw: string): ClientMsg | null {
  if (raw.length > MAX_MSG_LENGTH) return null
  let m: any
  try {
    m = JSON.parse(raw)
  } catch {
    return null
  }
  if (!m || typeof m !== 'object' || Array.isArray(m)) return null
  const optional = (v: unknown, type: string) => v === undefined || typeof v === type
  switch (m.type) {
    case 'hello':
      return typeof m.name === 'string' && optional(m.token, 'string') && optional(m.create, 'boolean') ? m : null
    case 'start':
    case 'nextRound':
    case 'playAgain':
      return m
    case 'action':
      return m.action && typeof m.action === 'object' && typeof m.action.t === 'string' ? m : null
    case 'kick':
      return typeof m.playerId === 'string' ? m : null
    default:
      return null
  }
}

/** Apply one client message from the connection owned by `connPlayerId` (null before hello). */
export function handleMessage(room: RoomState, connPlayerId: PlayerId | null, msg: ClientMsg, rng: Rng): Outcome {
  const fail = (code: ErrorCode, message: string): Outcome => ({ room, reply: { type: 'error', code, message }, broadcast: false })

  if (msg.type === 'hello') {
    if (connPlayerId) return fail('badMessage', "You're already in this room")
    return hello(room, msg, fail)
  }
  const me = room.players.find((p) => p.id === connPlayerId)
  if (!me) return fail('badMessage', 'Say hello first')

  const r = structuredClone(room)
  const done = (): Outcome => ({ room: r, broadcast: true })

  if (msg.type === 'action') {
    if (!r.game) return fail('illegal', "The game hasn't started")
    const res = applyAction(r.game, me.id, msg.action)
    if (!res.ok) return fail('illegal', res.error)
    r.game = res.state
    return done()
  }

  if (room.hostId !== me.id) return fail('notHost', 'Only the host can do that')
  switch (msg.type) {
    case 'start':
      if (r.game) return fail('illegal', 'The game has already started')
      if (r.players.length < MIN_PLAYERS || r.players.length > MAX_PLAYERS) return fail('illegal', `You need ${MIN_PLAYERS}–${MAX_PLAYERS} players to start`)
      r.game = newGame(r.players, rng)
      return done()
    case 'nextRound':
      if (r.game?.phase !== 'roundEnd') return fail('illegal', "The round isn't over")
      r.game = nextRound(r.game, rng)
      return done()
    case 'playAgain':
      if (r.game?.phase !== 'gameEnd') return fail('illegal', "The game isn't over")
      if (r.players.length < MIN_PLAYERS) return fail('illegal', `You need at least ${MIN_PLAYERS} players to play again`)
      r.game = newGame(r.players, rng)
      return done()
    case 'kick': {
      const target = r.players.find((p) => p.id === msg.playerId)
      if (!target) return fail('illegal', "That player isn't in this room")
      if (target.online) return fail('illegal', 'You can only remove players who are offline')
      r.players = r.players.filter((p) => p !== target)
      if (r.game) r.game = removePlayer(r.game, target.id)
      return done()
    }
  }
}

function hello(room: RoomState, msg: Extract<ClientMsg, { type: 'hello' }>, fail: (code: ErrorCode, message: string) => Outcome): Outcome {
  const name = msg.name.trim()
  if (name.length < 1 || name.length > MAX_NAME) return fail('badName', `Pick a name of 1–${MAX_NAME} characters`)

  const r = structuredClone(room)
  let me = msg.token ? r.players.find((p) => p.token === msg.token) : undefined
  if (me) {
    me.online = true // resume the seat, even mid-game
  } else {
    if (msg.create && r.players.length > 0) return fail('taken', 'That room code is already in use')
    if (!msg.create && r.players.length === 0) return fail('notFound', 'No room with that code')
    // A finished game doesn't lock the room: new players can join for "Play again".
    if (r.game && r.game.phase !== 'gameEnd') return fail('started', 'This game has already started')
    if (r.players.length >= MAX_PLAYERS) return fail('full', 'This room is full')
    // The client may pick its own token (stored before hello) so a hello retried after a lost welcome
    // resumes this seat instead of failing 'taken' or adding a duplicate. Too-short tokens are guessable.
    const token = msg.token && msg.token.length >= MIN_TOKEN ? msg.token : crypto.randomUUID()
    me = { id: crypto.randomUUID(), name, token, online: true }
    r.players.push(me)
    if (r.players.length === 1) r.hostId = me.id
  }
  fixHost(r)
  return { room: r, reply: { type: 'welcome', token: me.token, playerId: me.id }, broadcast: true }
}

/** Player's last connection closed: mark offline and hand host on if needed. */
export function disconnect(room: RoomState, playerId: PlayerId): RoomState {
  const r = structuredClone(room)
  const p = r.players.find((x) => x.id === playerId)
  if (p) p.online = false
  fixHost(r)
  return r
}

/** If the host is offline (or gone), the next online player in seat order after them becomes host. */
function fixHost(r: RoomState) {
  const n = r.players.length
  const seat = r.players.findIndex((p) => p.id === r.hostId)
  if (seat !== -1 && r.players[seat].online) return
  for (let i = 1; i <= n; i++) {
    const p = r.players[(seat + i + n) % n]
    if (p.online) {
      r.hostId = p.id
      return
    }
  }
}

export function roomViewFor(room: RoomState, playerId: PlayerId): RoomView {
  return {
    code: room.code,
    hostId: room.hostId,
    you: playerId,
    players: room.players.map(({ id, name, online }) => ({ id, name, online })),
    game: room.game ? viewFor(room.game, playerId) : null,
  }
}

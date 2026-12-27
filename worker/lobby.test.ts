import { describe, it, expect } from 'vitest'
import type { ClientMsg, PlayerId, ServerMsg } from '../src/shared/protocol'
import { mulberry32 } from '../src/game/engine'
import { disconnect, emptyRoom, handleMessage, parseClientMsg, roomViewFor, type RoomState } from './lobby'

const rng = mulberry32(7)
const send = (room: RoomState, id: PlayerId | null, msg: ClientMsg) => handleMessage(room, id, msg, rng)

/** Say hello and expect a welcome; returns the new room plus the issued id/token. */
function join(room: RoomState, name: string, extra: Partial<Extract<ClientMsg, { type: 'hello' }>> = {}) {
  const out = send(room, null, { type: 'hello', name, ...extra })
  if (out.reply?.type !== 'welcome') throw new Error('expected welcome, got ' + JSON.stringify(out.reply))
  expect(out.broadcast).toBe(true)
  return { room: out.room, id: out.reply.playerId, token: out.reply.token }
}

const errorCode = (reply?: ServerMsg) => (reply?.type === 'error' ? reply.code : undefined)

/** Room with `names.length` players; first is the creator/host. */
function lobbyWith(...names: string[]) {
  let room = emptyRoom('ABCD', 0)
  const ids: PlayerId[] = []
  const tokens: string[] = []
  names.forEach((name, i) => {
    const j = join(room, name, i === 0 ? { create: true } : {})
    room = j.room
    ids.push(j.id)
    tokens.push(j.token)
  })
  return { room, ids, tokens }
}

/** Started game with everyone past the initial peek. */
function playing(...names: string[]) {
  const l = lobbyWith(...names)
  let room = send(l.room, l.ids[0], { type: 'start' }).room
  for (const id of l.ids) room = send(room, id, { type: 'action', action: { t: 'initialPeek', slots: [0, 1] } }).room
  expect(room.game!.phase).toBe('turn')
  return { ...l, room }
}

describe('hello', () => {
  it('create claims empty room', () => {
    const { room, id, token } = join(emptyRoom('ABCD', 0), '  Ann  ', { create: true })
    expect(room.hostId).toBe(id)
    expect(room.players).toEqual([{ id, name: 'Ann', token, online: true }])
    expect(token).not.toBe(id)
  })

  it('create on taken room errors', () => {
    const { room } = lobbyWith('Ann')
    const out = send(room, null, { type: 'hello', name: 'Ben', create: true })
    expect(errorCode(out.reply)).toBe('taken')
    expect(out.broadcast).toBe(false)
    expect(out.room).toBe(room)
  })

  it('join unknown room → notFound', () => {
    const out = send(emptyRoom('ABCD', 0), null, { type: 'hello', name: 'Ann' })
    expect(errorCode(out.reply)).toBe('notFound')
    expect(out.room.players).toEqual([])
  })

  it('bad names rejected', () => {
    const { room } = lobbyWith('Ann')
    for (const name of ['', '   ', 'x'.repeat(17)]) {
      expect(errorCode(send(room, null, { type: 'hello', name }).reply)).toBe('badName')
    }
    expect(join(room, 'y'.repeat(16)).room.players).toHaveLength(2)
  })

  it('5th player → full', () => {
    const { room } = lobbyWith('Ann', 'Ben', 'Cat', 'Dan')
    expect(errorCode(send(room, null, { type: 'hello', name: 'Eve' }).reply)).toBe('full')
  })

  it('join after start → started', () => {
    const { room } = playing('Ann', 'Ben')
    expect(errorCode(send(room, null, { type: 'hello', name: 'Cat' }).reply)).toBe('started')
  })

  it('unknown token is treated as a fresh join', () => {
    const { room } = lobbyWith('Ann')
    const j = join(room, 'Ben', { token: 'nope' })
    expect(j.room.players.map((p) => p.name)).toEqual(['Ann', 'Ben'])
  })

  it('a client-chosen token on the first hello becomes the seat token', () => {
    const t = 'client-token-0123456789'
    const j = join(emptyRoom('ABCD', 0), 'Ann', { create: true, token: t })
    expect(j.token).toBe(t)
    expect(j.room.players[0].token).toBe(t)
  })

  it('a short client token is ignored (server picks a strong one)', () => {
    const j = join(emptyRoom('ABCD', 0), 'Ann', { create: true, token: 'short' })
    expect(j.token).not.toBe('short')
  })

  it('creator retrying create after a lost welcome resumes their seat instead of "taken"', () => {
    const t = 'creator-token-0123456789'
    const first = join(emptyRoom('ABCD', 0), 'Ann', { create: true, token: t })
    const retry = join(first.room, 'Ann', { create: true, token: t })
    expect(retry.id).toBe(first.id)
    expect(retry.room.players).toHaveLength(1)
    expect(retry.room.hostId).toBe(first.id)
  })

  it('guest retrying a join after a lost welcome resumes their seat instead of adding a duplicate', () => {
    const { room } = lobbyWith('Ann')
    const t = 'guest-token-0123456789'
    const first = join(room, 'Ben', { token: t })
    const retry = join(disconnect(first.room, first.id), 'Ben', { token: t })
    expect(retry.id).toBe(first.id)
    expect(retry.room.players.map((p) => p.name)).toEqual(['Ann', 'Ben'])
  })

  it('hello twice on one connection → badMessage', () => {
    const { room, ids } = lobbyWith('Ann')
    expect(errorCode(send(room, ids[0], { type: 'hello', name: 'Ann' }).reply)).toBe('badMessage')
  })

  it('messages before hello → badMessage', () => {
    const { room } = lobbyWith('Ann', 'Ben')
    expect(errorCode(send(room, null, { type: 'start' }).reply)).toBe('badMessage')
  })
})

describe('reconnect', () => {
  it('reconnect restores seat and view', () => {
    let { room, ids, tokens } = playing('Ann', 'Ben', 'Cat')
    const cur = room.game!.current
    const me = ids[cur]
    room = send(room, me, { type: 'action', action: { t: 'draw' } }).room
    const drawn = room.game!.turn.step === 'drawn' ? room.game!.turn.card : null
    room = disconnect(room, me)
    expect(room.players[cur].online).toBe(false)

    // A reconnect may still carry create:true; the token wins.
    const j = join(room, 'Whatever', { token: tokens[cur], create: true })
    expect(j.id).toBe(me)
    expect(j.token).toBe(tokens[cur])
    expect(j.room.players).toHaveLength(3)
    expect(j.room.players[cur].online).toBe(true)
    expect(j.room.players[cur].name).toBe(room.players[cur].name)
    const view = roomViewFor(j.room, me)
    expect(view.you).toBe(me)
    expect(view.game!.current).toBe(cur)
    expect(view.game!.turn).toEqual({ step: 'drawn', card: drawn })
    // Turn continues.
    expect(send(j.room, me, { type: 'action', action: { t: 'discardDrawn' } }).reply).toBeUndefined()
  })
})

describe('host', () => {
  it('non-host start → notHost', () => {
    const { room, ids } = lobbyWith('Ann', 'Ben')
    for (const msg of [{ type: 'start' }, { type: 'nextRound' }, { type: 'playAgain' }, { type: 'kick', playerId: ids[0] }] as ClientMsg[]) {
      expect(errorCode(send(room, ids[1], msg).reply)).toBe('notHost')
    }
  })

  it('start needs 2–4', () => {
    const one = lobbyWith('Ann')
    expect(errorCode(send(one.room, one.ids[0], { type: 'start' }).reply)).toBe('illegal')
    const two = lobbyWith('Ann', 'Ben')
    const out = send(two.room, two.ids[0], { type: 'start' })
    expect(out.reply).toBeUndefined()
    expect(out.broadcast).toBe(true)
    expect(out.room.game!.phase).toBe('peek')
    expect(errorCode(send(out.room, two.ids[0], { type: 'start' }).reply)).toBe('illegal')
  })

  it('host migrates when host disconnects', () => {
    let { room, ids } = lobbyWith('Ann', 'Ben', 'Cat')
    room = disconnect(room, ids[1])
    room = disconnect(room, ids[0])
    expect(room.hostId).toBe(ids[2]) // next *online* seat
    expect(room.players.map((p) => p.online)).toEqual([false, false, true])
    room = disconnect(room, ids[2])
    expect(room.hostId).toBe(ids[2]) // nobody online: stays
  })

  it('first player back takes host if host is offline', () => {
    let { room, ids, tokens } = lobbyWith('Ann', 'Ben')
    room = disconnect(disconnect(room, ids[0]), ids[1])
    const j = join(room, 'Ben', { token: tokens[1] })
    expect(j.room.hostId).toBe(ids[1])
  })

  it('kick online player rejected', () => {
    const { room, ids } = lobbyWith('Ann', 'Ben')
    expect(errorCode(send(room, ids[0], { type: 'kick', playerId: ids[1] }).reply)).toBe('illegal')
    expect(errorCode(send(room, ids[0], { type: 'kick', playerId: 'nobody' }).reply)).toBe('illegal')
  })

  it('kick offline player in lobby removes the seat', () => {
    let { room, ids } = lobbyWith('Ann', 'Ben')
    room = disconnect(room, ids[1])
    const out = send(room, ids[0], { type: 'kick', playerId: ids[1] })
    expect(out.broadcast).toBe(true)
    expect(out.room.players.map((p) => p.id)).toEqual([ids[0]])
  })

  it('kick offline player in game marks them left', () => {
    let { room, ids } = playing('Ann', 'Ben', 'Cat')
    room = disconnect(room, ids[2])
    room = send(room, ids[0], { type: 'kick', playerId: ids[2] }).room
    expect(room.game!.players[2].left).toBe(true)
    expect(room.players.map((p) => p.id)).toEqual([ids[0], ids[1]])
    expect(room.game!.phase).toBe('turn')
  })

  it('playAgain after game ends by kicks needs 2 players', () => {
    let { room, ids } = playing('Ann', 'Ben')
    room = send(disconnect(room, ids[1]), ids[0], { type: 'kick', playerId: ids[1] }).room
    expect(room.game!.phase).toBe('gameEnd')
    expect(errorCode(send(room, ids[0], { type: 'playAgain' }).reply)).toBe('illegal')
    // ...but the room isn't stuck: a new player can join the finished game and the host can play again.
    const j = join(room, 'Cat')
    expect(j.room.players.map((p) => p.name)).toEqual(['Ann', 'Cat'])
    const again = send(j.room, ids[0], { type: 'playAgain' })
    expect(again.room.game!.phase).toBe('peek')
    expect(again.room.game!.players.map((p) => p.name)).toEqual(['Ann', 'Cat'])
  })

  it('nextRound / playAgain only in the right phase', () => {
    const { room, ids } = playing('Ann', 'Ben')
    expect(errorCode(send(room, ids[0], { type: 'nextRound' }).reply)).toBe('illegal')
    expect(errorCode(send(room, ids[0], { type: 'playAgain' }).reply)).toBe('illegal')
  })

  it('nextRound and playAgain deal new games', () => {
    let { room, ids } = playing('Ann', 'Ben')
    const g = room.game!
    room = { ...room, game: { ...g, phase: 'roundEnd', lastRound: [] } }
    room = send(room, ids[0], { type: 'nextRound' }).room
    expect(room.game!.phase).toBe('peek')
    expect(room.game!.round).toBe(g.round + 1)
    room = { ...room, game: { ...room.game!, phase: 'gameEnd', players: room.game!.players.map((p) => ({ ...p, total: 77 })) } }
    room = send(room, ids[0], { type: 'playAgain' }).room
    expect(room.game!.phase).toBe('peek')
    expect(room.game!.players.map((p) => p.total)).toEqual([0, 0])
  })
})

describe('actions', () => {
  it('illegal action → error illegal', () => {
    const { room, ids } = playing('Ann', 'Ben')
    const notMe = ids[1 - room.game!.current]
    const out = send(room, notMe, { type: 'action', action: { t: 'draw' } })
    expect(out.reply).toEqual({ type: 'error', code: 'illegal', message: "It's not your turn" })
    expect(out.broadcast).toBe(false)
    expect(out.room).toBe(room)
  })

  it('action in lobby → illegal', () => {
    const { room, ids } = lobbyWith('Ann', 'Ben')
    expect(errorCode(send(room, ids[0], { type: 'action', action: { t: 'draw' } }).reply)).toBe('illegal')
  })

  it('legal action broadcasts', () => {
    const { room, ids } = playing('Ann', 'Ben')
    const out = send(room, ids[room.game!.current], { type: 'action', action: { t: 'draw' } })
    expect(out.reply).toBeUndefined()
    expect(out.broadcast).toBe(true)
    expect(out.room.game!.turn.step).toBe('drawn')
  })
})

describe('views', () => {
  it('roomViewFor hides others\' tokens', () => {
    let { room, ids, tokens } = playing('Ann', 'Ben', 'Cat')
    room = send(room, ids[room.game!.current], { type: 'action', action: { t: 'draw' } }).room
    for (const id of ids) {
      const json = JSON.stringify(roomViewFor(room, id))
      for (const t of tokens) expect(json).not.toContain(t)
      expect(json).not.toContain('"deck"')
    }
    const v = roomViewFor(room, ids[0])
    expect(v.players).toEqual(room.players.map(({ id, name, online }) => ({ id, name, online })))
    expect(v.hostId).toBe(ids[0])
    expect(v.code).toBe('ABCD')
  })
})

describe('parseClientMsg', () => {
  it('malformed input → badMessage, never throws', () => {
    const bad = [
      'not json',
      '',
      'null',
      '42',
      '"hello"',
      '[]',
      '{}',
      '{"type":"nope"}',
      '{"type":"hello"}',
      '{"type":"hello","name":5}',
      '{"type":"hello","name":"A","token":5}',
      '{"type":"hello","name":"A","create":"yes"}',
      '{"type":"action"}',
      '{"type":"action","action":null}',
      '{"type":"action","action":{}}',
      '{"type":"action","action":{"t":5}}',
      '{"type":"kick"}',
      '{"type":"kick","playerId":{}}',
      '{"type":"hello","name":"' + 'x'.repeat(5000) + '"}',
    ]
    for (const raw of bad) expect(parseClientMsg(raw), raw.slice(0, 40)).toBeNull()

    expect(parseClientMsg('{"type":"hello","name":"Ann","create":true}')).toEqual({ type: 'hello', name: 'Ann', create: true })
    expect(parseClientMsg('{"type":"start"}')).toEqual({ type: 'start' })
    expect(parseClientMsg('{"type":"action","action":{"t":"exchange","slots":[0]}}')).toEqual({ type: 'action', action: { t: 'exchange', slots: [0] } })
    expect(parseClientMsg('{"type":"kick","playerId":"p"}')).toEqual({ type: 'kick', playerId: 'p' })
  })

  it('engine rejects garbage inside a well-formed action without throwing', () => {
    const { room, ids } = playing('Ann', 'Ben')
    const me = ids[room.game!.current]
    for (const raw of [
      '{"type":"action","action":{"t":"takeDiscard","slots":"x"}}',
      '{"type":"action","action":{"t":"takeDiscard","slots":[1.5]}}',
      '{"type":"action","action":{"t":"usePower","target":null}}',
      '{"type":"action","action":{"t":"bogus"}}',
    ]) {
      const msg = parseClientMsg(raw)!
      expect(errorCode(send(room, me, msg).reply)).toBe('illegal')
    }
  })
})

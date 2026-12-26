// One Durable Object per room code. Thin shell around lobby.ts: sockets, storage, cleanup alarm.
import { DurableObject } from 'cloudflare:workers'
import type { ErrorCode, PlayerId, ServerMsg } from '../src/shared/protocol'
import { disconnect, emptyRoom, handleMessage, parseClientMsg, roomViewFor, type RoomState } from './lobby'
import type { Env } from './index'

const IDLE_MS = 24 * 60 * 60 * 1000

/** Crypto-backed rng for shuffles: Math.random's state can be inferred from the cards players see. */
const rng = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32

type Attachment = { playerId: PlayerId } | null

/** Join refusals; the client gives up on the room after these (see useRoom FATAL). */
const FATAL: ErrorCode[] = ['taken', 'notFound', 'full', 'started', 'badName']

export class Room extends DurableObject<Env> {
  room: RoomState | null = null

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    ctx.blockConcurrencyWhile(async () => {
      const room = (await ctx.storage.get<RoomState>('room')) ?? null
      if (room) {
        // Stored online flags are stale after a restart; the live sockets are the truth.
        const live = new Set(ctx.getWebSockets().map((ws) => playerOf(ws)))
        for (const p of room.players) p.online = live.has(p.id)
      }
      this.room = room
    })
  }

  async fetch(request: Request): Promise<Response> {
    // Tag the socket with the code so an unsaved (empty) room can be rebuilt after a hibernation wake.
    const code = new URL(request.url).pathname.split('/').pop()!
    const pair = new WebSocketPair()
    this.ctx.acceptWebSocket(pair[1], [code])
    return new Response(null, { status: 101, webSocket: pair[0] })
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    const msg = typeof raw === 'string' ? parseClientMsg(raw) : null
    if (!msg) return send(ws, { type: 'error', code: 'badMessage', message: "Couldn't read that message" })
    this.room ??= emptyRoom(this.ctx.getTags(ws)[0], Date.now())
    const out = handleMessage(this.room, playerOf(ws), msg, rng)
    if (out.reply?.type === 'welcome') ws.serializeAttachment({ playerId: out.reply.playerId } satisfies Attachment)
    if (out.reply) send(ws, out.reply)
    // Refused join: the client stops here, so don't keep its socket around (it would also block cleanup).
    if (out.reply?.type === 'error' && FATAL.includes(out.reply.code)) ws.close(1008, out.reply.code)
    if (out.broadcast) await this.save(out.room)
  }

  async webSocketClose(ws: WebSocket) {
    try {
      ws.close()
    } catch {} // already closed
    await this.dropSocket(ws)
  }

  async webSocketError(ws: WebSocket) {
    await this.dropSocket(ws)
  }

  async alarm() {
    const room = this.room
    if (!room) return
    const idleUntil = room.lastActive + IDLE_MS
    // Only sockets of seated players keep the room alive; a stray socket that never joined doesn't.
    const seated = this.ctx.getWebSockets().some((ws) => room.players.some((p) => p.id === playerOf(ws)))
    if (seated || Date.now() < idleUntil) {
      await this.ctx.storage.setAlarm(Math.max(idleUntil, Date.now() + IDLE_MS / 24))
      return
    }
    await this.ctx.storage.deleteAll()
    this.room = null
  }

  /** Mark the player offline unless another socket (e.g. a newer tab/reconnect) still carries their id. */
  private async dropSocket(ws: WebSocket) {
    const id = playerOf(ws)
    if (!id || !this.room) return
    if (this.ctx.getWebSockets().some((w) => w !== ws && playerOf(w) === id)) return
    if (!this.room.players.some((p) => p.id === id && p.online)) return
    await this.save(disconnect(this.room, id))
  }

  /** Persist, arm cleanup, then send every connected player their own view. */
  private async save(room: RoomState) {
    room.lastActive = Date.now()
    this.room = room
    await this.ctx.storage.put('room', room)
    await this.ctx.storage.setAlarm(room.lastActive + IDLE_MS)
    for (const ws of this.ctx.getWebSockets()) {
      const id = playerOf(ws)
      if (id && room.players.some((p) => p.id === id)) send(ws, { type: 'room', room: roomViewFor(room, id) })
    }
  }
}

function playerOf(ws: WebSocket): PlayerId | null {
  return (ws.deserializeAttachment() as Attachment)?.playerId ?? null
}

function send(ws: WebSocket, msg: ServerMsg) {
  try {
    ws.send(JSON.stringify(msg))
  } catch {} // socket already closing; its close handler will clean up
}

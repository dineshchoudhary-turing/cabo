import { DurableObject } from 'cloudflare:workers'

export interface Env {
  ROOM: DurableObjectNamespace<Room>
}

export class Room extends DurableObject<Env> {
  async fetch(request: Request): Promise<Response> {
    const pair = new WebSocketPair()
    this.ctx.acceptWebSocket(pair[1])
    return new Response(null, { status: 101, webSocket: pair[0] })
  }
  async webSocketMessage(ws: WebSocket, msg: string | ArrayBuffer) {
    ws.send('echo:' + msg)
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const m = new URL(request.url).pathname.match(/^\/ws\/([A-Z]{4})$/)
    if (m && request.headers.get('Upgrade') === 'websocket') return env.ROOM.getByName(m[1]).fetch(request)
    return new Response('Not found', { status: 404 })
  },
} satisfies ExportedHandler<Env>

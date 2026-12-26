import { CODE_ALPHABET, CODE_LENGTH } from '../src/shared/protocol'
import { Room } from './room'

export { Room }

export interface Env {
  ROOM: DurableObjectNamespace<Room>
}

const WS_PATH = new RegExp(`^/ws/([${CODE_ALPHABET}]{${CODE_LENGTH}})$`)

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const m = new URL(request.url).pathname.match(WS_PATH)
    if (m && request.headers.get('Upgrade') === 'websocket') return env.ROOM.getByName(m[1]).fetch(request)
    return new Response('Not found', { status: 404 })
  },
} satisfies ExportedHandler<Env>

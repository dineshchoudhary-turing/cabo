import { useCallback, useEffect, useRef, useState } from 'react'
import type { ClientMsg, ErrorCode, RoomView, ServerMsg } from '../shared/protocol'

export type RoomStatus = 'connecting' | 'open' | 'closed'
export type RoomError = { code: ErrorCode; message: string }

/** Errors that mean "you can't be in this room": stop reconnecting. */
const FATAL: ErrorCode[] = ['taken', 'notFound', 'full', 'started', 'badName']

export const tokenKey = (code: string) => 'cabo:token:' + code

export function useRoom(code: string, opts: { name: string; create: boolean }) {
  const [room, setRoom] = useState<RoomView | null>(null)
  const [error, setError] = useState<RoomError | null>(null)
  const [status, setStatus] = useState<RoomStatus>('connecting')
  const wsRef = useRef<WebSocket | null>(null)
  const { name, create } = opts

  useEffect(() => {
    let ws: WebSocket
    let timer: ReturnType<typeof setTimeout> | undefined
    let stopped = false
    let attempt = 0
    // Only the very first hello claims the room; after welcome we resume with the token.
    let creating = create

    function connect() {
      setStatus('connecting')
      const sock = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/${code}`)
      ws = wsRef.current = sock

      sock.onopen = () => {
        if (stopped) return
        const token = localStorage.getItem(tokenKey(code)) ?? undefined
        const hello: ClientMsg = creating ? { type: 'hello', name, create: true } : { type: 'hello', name, token }
        sock.send(JSON.stringify(hello))
      }

      sock.onmessage = e => {
        if (stopped) return
        let msg: ServerMsg
        try {
          msg = JSON.parse(e.data)
        } catch {
          return
        }
        if (msg.type === 'welcome') {
          localStorage.setItem(tokenKey(code), msg.token)
          attempt = 0
          setStatus('open')
          if (creating) {
            creating = false
            const url = new URL(location.href)
            url.searchParams.delete('create')
            history.replaceState(null, '', url)
          }
        } else if (msg.type === 'room') {
          setRoom(msg.room)
          setError(null)
        } else if (msg.type === 'error') {
          setError({ code: msg.code, message: msg.message })
          if (FATAL.includes(msg.code)) {
            stopped = true
            setStatus('closed')
            sock.close()
          }
        }
      }

      sock.onclose = () => {
        if (stopped || wsRef.current !== sock) return
        setStatus('connecting')
        // Backoff: 0.5s, 1s, 2s, 4s … capped at 10s.
        timer = setTimeout(connect, Math.min(10_000, 500 * 2 ** attempt++))
      }
    }

    connect()
    return () => {
      stopped = true
      clearTimeout(timer)
      ws.close()
    }
  }, [code, name, create])

  const send = useCallback((m: ClientMsg) => {
    const ws = wsRef.current
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m))
  }, [])

  return { room, error, send, status }
}

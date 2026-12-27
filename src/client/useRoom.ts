import { useCallback, useEffect, useRef, useState } from 'react'
import type { ClientMsg, ErrorCode, RoomView, ServerMsg } from '../shared/protocol'

export type RoomStatus = 'connecting' | 'open' | 'closed'
export type RoomError = { code: ErrorCode; message: string }

/** Errors that mean "you can't be in this room": stop reconnecting. */
const FATAL: ErrorCode[] = ['taken', 'notFound', 'full', 'started', 'badName']

export const tokenKey = (code: string) => 'cabo:token:' + code
// getRandomValues, not randomUUID: the latter is missing on plain-http LAN dev (insecure context).
const newToken = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')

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
    // This tab's seat token, fixed for the effect's lifetime: another tab's welcome may overwrite
    // localStorage, and re-reading it on reconnect would take over that tab's seat.
    let myToken: string | undefined

    function connect() {
      setStatus('connecting')
      const sock = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/${code}`)
      ws = wsRef.current = sock

      sock.onopen = () => {
        if (stopped) return
        // No token yet: mint one and save it *before* hello, so a retry after a lost welcome resumes the
        // same seat (the server adopts an unknown token for the new seat) instead of 'taken' or a duplicate.
        if (!myToken) {
          myToken = localStorage.getItem(tokenKey(code)) ?? newToken()
          localStorage.setItem(tokenKey(code), myToken)
        }
        const hello: ClientMsg = { type: 'hello', name, token: myToken, ...(creating && { create: true }) }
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
          myToken = msg.token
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
            // Refused: our token names no seat, so don't let it count as "has a seat" (main.tsx gate).
            if (localStorage.getItem(tokenKey(code)) === myToken) localStorage.removeItem(tokenKey(code))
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

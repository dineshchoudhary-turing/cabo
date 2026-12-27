import { useEffect, useLayoutEffect, useState } from 'react'
import type { ClientMsg, ErrorCode, RoomView } from '../shared/protocol'
import type { RoomStatus } from './useRoom'
import { GameEnd } from './GameEnd'
import { Lobby } from './Lobby'
import { RoundEnd } from './RoundEnd'
import { Table } from './Table'

interface Props {
  room: RoomView | null
  send: (m: ClientMsg) => void
  error: { code: ErrorCode; message: string } | null
  status: RoomStatus
}

const FATAL_TEXT: Partial<Record<ErrorCode, string>> = {
  notFound: 'This room doesn’t exist or has expired.',
  full: 'This room already has 4 players.',
  started: 'This game has already started.',
  badName: 'Use a name of 1 to 16 characters.',
}

/** Pure view: picks the screen for the room's phase. Owns the error toast and the one-message-in-flight guard. */
export function RoomScreen({ room, send, error, status }: Props) {
  const [dismissed, setDismissed] = useState<Props['error']>(null)
  // A sent message is in flight until the server answers with a new room view or an error (each is a new object):
  // drop repeat sends until then, so a double tap can't send the same message twice on any screen.
  const [sentAt, setSentAt] = useState<unknown[]>([])
  const busy = sentAt[0] === room && sentAt[1] === error
  const sendOnce = (m: ClientMsg) => {
    if (busy) return
    setSentAt([room, error])
    send(m)
  }
  // "Not now" errors are hints, not blockers.
  useEffect(() => {
    if (error?.code !== 'illegal') return
    const t = setTimeout(() => setDismissed(error), 4000)
    return () => clearTimeout(t)
  }, [error])
  // A new screen (lobby → table → round end …) starts at the top, not at the previous screen's scroll position.
  const phase = room?.game?.phase ?? 'lobby'
  const screenKind = phase === 'peek' || phase === 'turn' ? 'table' : phase
  useLayoutEffect(() => {
    window.scrollTo(0, 0)
  }, [screenKind])

  // A fatal error stops reconnecting, even if a room was already showing (e.g. I was removed while my phone slept).
  const fatal = status === 'closed' && error ? FATAL_TEXT[error.code] : undefined
  if (!room || fatal) {
    return (
      <main className="center-screen">
        {fatal ? (
          <>
            <h1>Can’t join</h1>
            <p className="muted">{room && (error!.code === 'started' || error!.code === 'full') ? 'You were removed from this game.' : fatal}</p>
            <a className="btn btn-secondary" href="/">
              Back to start
            </a>
          </>
        ) : (
          <>
            <div className="spinner" aria-hidden />
            <p className="muted" role="status">
              {status === 'closed' ? 'Reconnecting…' : 'Joining room…'}
            </p>
          </>
        )}
      </main>
    )
  }

  const g = room.game
  return (
    <>
      {!g ? (
        <Lobby room={room} send={sendOnce} />
      ) : g.phase === 'roundEnd' ? (
        <RoundEnd room={room} send={sendOnce} />
      ) : g.phase === 'gameEnd' ? (
        <GameEnd room={room} send={sendOnce} />
      ) : (
        <Table room={room} send={sendOnce} reconnecting={status !== 'open'} />
      )}
      {/* The table shows this in its own top bar; elsewhere it sits in the empty left half of the Rules bar. */}
      {screenKind !== 'table' && status !== 'open' && (
        <p className="banner room-status" role="status">
          Reconnecting…
        </p>
      )}
      {error && error !== dismissed && (
        <div className="toast" role="alert">
          <p>{error.message}</p>
          <button className="btn btn-text" onClick={() => setDismissed(error)} aria-label="Dismiss">
            ✕
          </button>
        </div>
      )}
    </>
  )
}

import { useEffect, useLayoutEffect, useState } from 'react'
import type { ClientMsg, ErrorCode, RoomView } from '../shared/protocol'
import type { RoomStatus } from './useRoom'
import { GameEnd } from './GameEnd'
import { HowToPlay } from './HowToPlay'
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
  notFound: 'This room doesn’t exist (or has expired). Check the code, or start a new room.',
  full: 'This room already has 4 players.',
  started: 'This game has already started — ask for a new room next time.',
  badName: 'That name didn’t work. Use 1–16 characters.',
}

/** Pure view: picks the screen for the room's phase. Owns the "How to play" button + modal and the error toast. */
export function RoomScreen({ room, send, error, status }: Props) {
  const [help, setHelp] = useState(false)
  const [dismissed, setDismissed] = useState<Props['error']>(null)
  // A sent message is in flight until the server answers with a new room view or an error (each is a new object),
  // so a double tap can't send the same action twice.
  const [sentAt, setSentAt] = useState<unknown[]>([])
  const busy = sentAt[0] === room && sentAt[1] === error
  const sendOnce = (m: ClientMsg) => {
    setSentAt([room, error])
    send(m)
  }
  // "Not now" errors are hints, not blockers: don't leave them covering the action buttons.
  useEffect(() => {
    if (error?.code !== 'illegal') return
    const t = setTimeout(() => setDismissed(error), 4000)
    return () => clearTimeout(t)
  }, [error])
  // A new screen (lobby → table → round end …) starts at the top, not at the previous screen's scroll position.
  const phase = room?.game?.phase ?? 'lobby'
  const screenKind = phase === 'peek' || phase === 'turn' ? 'table' : phase
  // Layout effect: runs before the Table's passive effect that scrolls my row into view, so that one wins.
  useLayoutEffect(() => {
    window.scrollTo(0, 0)
  }, [screenKind])

  if (!room) {
    const text = error && FATAL_TEXT[error.code]
    return (
      <main className="center-screen">
        {text ? (
          <>
            <h2>Can’t join</h2>
            <p className="muted">{text}</p>
            <a className="btn btn-primary" href="/">
              Back to start
            </a>
          </>
        ) : (
          <>
            <div className="spinner" aria-hidden />
            <p className="muted" role="status">
              {status === 'closed' ? 'Disconnected.' : 'Joining room…'}
            </p>
          </>
        )}
      </main>
    )
  }

  const g = room.game
  const screen = !g ? (
    <Lobby room={room} send={send} />
  ) : g.phase === 'roundEnd' ? (
    <RoundEnd room={room} send={send} />
  ) : g.phase === 'gameEnd' ? (
    <GameEnd room={room} send={send} />
  ) : (
    <Table room={room} send={sendOnce} busy={busy} />
  )

  return (
    <>
      {status !== 'open' && (
        <div className="banner" role="status">
          Reconnecting…
        </div>
      )}
      {screen}
      <button className="btn btn-ghost help-fab" onClick={() => setHelp(true)} aria-label="How to play">
        ?
      </button>
      {help && <HowToPlay onClose={() => setHelp(false)} />}
      {error && error !== dismissed && (
        <div className="toast" role="alert">
          <p>{error.message}</p>
          <button className="btn btn-sm" onClick={() => setDismissed(error)} aria-label="Dismiss">
            ✕
          </button>
        </div>
      )}
    </>
  )
}

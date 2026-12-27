import { useState } from 'react'
import { MIN_PLAYERS, type ClientMsg, type RoomView } from '../shared/protocol'
import { RulesBar } from './HowToPlay'
import './lobby.css'

interface Props {
  room: RoomView
  send: (m: ClientMsg) => void
}

export function Lobby({ room, send }: Props) {
  const isHost = room.you === room.hostId
  const host = room.players.find(p => p.id === room.hostId)
  const canStart = room.players.length >= MIN_PLAYERS

  return (
    <main className="screen stack-lg lobby">
      <RulesBar />
      <div className="stack">
        <p className="lobby-code" aria-label={`Room code ${room.code.split('').join(' ')}`}>
          {room.code}
        </p>
        <InviteLink code={room.code} />
      </div>

      <ul className="lobby-players" aria-label="Players">
        {room.players.map(p => (
          <li key={p.id} className="lobby-player">
            <span>
              {p.name}
              {p.id === room.you && <span className="muted"> (you)</span>}
            </span>
            {!p.online && <span className="muted">offline</span>}
            {isHost && !p.online && p.id !== room.you && (
              <button className="btn btn-text lobby-remove" onClick={() => send({ type: 'kick', playerId: p.id })}>
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>

      {isHost ? (
        <button className="btn btn-primary btn-block" disabled={!canStart} onClick={() => send({ type: 'start' })}>
          {canStart ? 'Start game' : 'Waiting for players'}
        </button>
      ) : (
        <p className="muted">Waiting for {host?.name ?? 'the host'}</p>
      )}
    </main>
  )
}

/** `Copy invite link` → `Copied` for 2s. If the clipboard is blocked, the link itself is shown to copy by hand. */
export function InviteLink({ code }: { code: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const link = `${location.origin}/r/${code}`

  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      setState('copied')
      setTimeout(() => setState('idle'), 2000)
    } catch {
      setState('failed')
    }
  }

  if (state === 'failed') return <p className="meta lobby-link">{link}</p>
  return (
    <button className="btn btn-secondary lobby-invite" onClick={copy}>
      {state === 'copied' ? 'Copied' : 'Copy invite link'}
    </button>
  )
}

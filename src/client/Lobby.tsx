import { useState } from 'react'
import { MAX_PLAYERS, MIN_PLAYERS, type ClientMsg, type RoomView } from '../shared/protocol'
import './lobby.css'

export function Lobby({ room, send }: { room: RoomView; send: (m: ClientMsg) => void }) {
  const [copied, setCopied] = useState(false)
  const link = `${location.origin}/r/${room.code}`
  const isHost = room.you === room.hostId
  const host = room.players.find(p => p.id === room.hostId)
  const n = room.players.length
  const canStart = n >= MIN_PLAYERS && n <= MAX_PLAYERS

  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Clipboard blocked (e.g. insecure context): the link is selectable text below.
    }
  }

  return (
    <main className="screen stack-lg lobby">
      <header className="lobby-head">
        <p className="muted lobby-label">Room code</p>
        <p className="lobby-code" aria-label={`Room code ${room.code.split('').join(' ')}`}>
          {room.code}
        </p>
        <div className="lobby-share">
          <span className="lobby-link">{link}</span>
          <button className="btn btn-secondary btn-sm" onClick={copy}>
            {copied ? 'Copied' : 'Copy link'}
          </button>
        </div>
        <p className="muted lobby-tip">Send the link to friends — they join with just a name.</p>
      </header>

      <section className="lobby-players-box" aria-labelledby="players-title">
        <div className="row lobby-players-head">
          <h3 id="players-title">Players</h3>
          <span className="muted">
            {n} / {MAX_PLAYERS}
          </span>
        </div>
        <ul className="lobby-players">
          {room.players.map(p => (
            <li key={p.id} className="lobby-player">
              <span className={`dot ${p.online ? 'dot-online' : 'dot-offline'}`} aria-label={p.online ? 'online' : 'offline'} role="img" />
              <span className="lobby-name">{p.name}</span>
              {p.id === room.you && <span className="badge badge-you">You</span>}
              {p.id === room.hostId && <span className="badge badge-host">Host</span>}
              {isHost && !p.online && p.id !== room.you && (
                <button className="btn btn-sm lobby-remove" onClick={() => send({ type: 'kick', playerId: p.id })}>
                  Remove
                </button>
              )}
            </li>
          ))}
          {Array.from({ length: MAX_PLAYERS - n }, (_, i) => (
            <li key={'empty' + i} className="lobby-player lobby-empty">
              Waiting for a player…
            </li>
          ))}
        </ul>
      </section>

      {isHost ? (
        <div className="stack-sm">
          <button className="btn btn-primary btn-block" disabled={!canStart} onClick={() => send({ type: 'start' })}>
            Start game
          </button>
          {!canStart && <p className="muted lobby-tip">You need at least {MIN_PLAYERS} players to start.</p>}
        </div>
      ) : (
        <p className="lobby-wait">Waiting for {host?.name ?? 'the host'} to start the game…</p>
      )}
    </main>
  )
}

import type { ClientMsg, GameView, RoomView } from '../shared/protocol'
import { Card } from './Card'
import './results.css'

const nameOf = (room: RoomView, id: string) => room.players.find(p => p.id === id)?.name ?? room.game?.players.find(p => p.id === id)?.name ?? '?'

/** Every hand from game.lastRound with its score lines. Also used by GameEnd for the final round. */
export function RoundResults({ room, game }: { room: RoomView; game: GameView }) {
  const callerId = game.caboBy === null ? null : game.players[game.caboBy]?.id
  return (
    <ul className="results-list">
      {(game.lastRound ?? []).map(r => (
        <li key={r.playerId} className="panel results-row">
          <div className="results-who">
            <span className="results-name">{nameOf(room, r.playerId)}</span>
            {r.playerId === room.you && <span className="badge badge-you">You</span>}
            {r.playerId === callerId && <span className="badge badge-cabo">Called Cabo</span>}
          </div>
          <div className="results-score" aria-label={`Round score ${r.roundScore}`}>
            +{r.roundScore}
            <span aria-hidden> points</span>
          </div>
          <div className="results-hand row-wrap">
            {r.hand.map((c, i) => (
              <Card key={i} card={c} size="sm" />
            ))}
          </div>
          <div className="results-total">
            <span className="muted">Total</span>{' '}
            <span className={r.totalAfter > 100 ? 'results-over' : undefined}>
              {r.totalBefore} → <b>{r.totalAfter}</b>
            </span>
          </div>
          <ul className="results-notes">
            <li>Cards add up to {r.handTotal}</li>
            {r.notes.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  )
}

export function RoundEnd({ room, send }: { room: RoomView; send: (m: ClientMsg) => void }) {
  const g = room.game!
  const caller = g.caboBy === null ? null : g.players[g.caboBy]
  const isHost = room.you === room.hostId
  const why = caller ? `${caller.id === room.you ? 'You' : caller.name} called Cabo.` : g.deckOut ? 'The deck ran out.' : null

  return (
    <main className="screen stack results">
      <header className="results-head">
        <p className="muted">Round {g.round} is over</p>
        <h2>All cards revealed</h2>
        {why && <p className="muted">{why}</p>}
      </header>

      <RoundResults room={room} game={g} />

      {isHost ? (
        <button className="btn btn-primary btn-block" onClick={() => send({ type: 'nextRound' })}>
          Next round
        </button>
      ) : (
        <p className="results-wait">Waiting for {nameOf(room, room.hostId)} to start the next round…</p>
      )}
    </main>
  )
}

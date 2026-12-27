import type { ClientMsg, GameView, RoomView } from '../shared/protocol'
import { Card } from './Card'
import { RulesBar } from './HowToPlay'
import './results.css'

export const nameOf = (room: RoomView, id: string) => room.players.find(p => p.id === id)?.name ?? room.game?.players.find(p => p.id === id)?.name ?? '?'

/** Every hand from game.lastRound, one table. Also used by GameEnd for the final round. */
export function RoundResults({ room, game }: { room: RoomView; game: GameView }) {
  const callerId = game.caboBy === null ? null : game.players[game.caboBy]?.id
  return (
    <table className="data-table results-round">
      <thead>
        <tr>
          <th scope="col">Player</th>
          <th scope="col" className="num">
            Round
          </th>
          <th scope="col" className="num">
            Total
          </th>
        </tr>
      </thead>
      {(game.lastRound ?? []).map(r => (
        <tbody key={r.playerId}>
          <tr>
            <th scope="row">
              {r.playerId === room.you ? 'You' : nameOf(room, r.playerId)}
              {r.playerId === callerId && <span className="meta"> called Cabo</span>}
            </th>
            <td className="muted">+{r.roundScore}</td>
            <td className="results-total">{r.totalAfter}</td>
          </tr>
          <tr>
            <td colSpan={3} className="results-hand">
              <div className="results-cards">
                {r.hand.map((c, i) => (
                  <Card key={i} card={c} size="sm" />
                ))}
              </div>
              {r.notes.length > 0 && <p className="meta">{r.notes.join(' · ')}</p>}
            </td>
          </tr>
        </tbody>
      ))}
    </table>
  )
}

interface Props {
  room: RoomView
  send: (m: ClientMsg) => void
}

export function RoundEnd({ room, send }: Props) {
  const g = room.game!
  return (
    <main className="screen stack-lg results">
      <RulesBar />
      <header className="stack-sm">
        <h1>Round {g.round}</h1>
        {g.deckOut && <p className="muted">The deck ran out</p>}
      </header>

      <RoundResults room={room} game={g} />

      <div className="results-next">
        {room.you === room.hostId ? (
          <button className="btn btn-primary btn-block" onClick={() => send({ type: 'nextRound' })}>
            Next round
          </button>
        ) : (
          <p className="muted">Waiting for {nameOf(room, room.hostId)}</p>
        )}
      </div>
    </main>
  )
}

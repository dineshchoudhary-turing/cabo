import { MIN_PLAYERS, type ClientMsg, type RoomView } from '../shared/protocol'
import { RulesBar } from './HowToPlay'
import { InviteLink } from './Lobby'
import { nameOf, RoundResults } from './RoundEnd'
import './results.css'

interface Props {
  room: RoomView
  send: (m: ClientMsg) => void
}

export function GameEnd({ room, send }: Props) {
  const g = room.game!
  const canPlayAgain = room.players.length >= MIN_PLAYERS
  const winners = g.players.filter(p => g.winners.includes(p.id)).map(p => (p.id === room.you ? 'You' : p.name))
  const title = winners.length > 1 ? `${winners.join(' and ')} share the win` : winners[0] === 'You' ? 'You win' : `${winners[0]} wins`
  const bust = g.players.filter(p => !p.left && p.total > 100).map(p => p.name)
  // Lowest total first; players who left go last.
  const standings = [...g.players].sort((a, b) => Number(a.left) - Number(b.left) || a.total - b.total)
  const rounds = Math.max(0, ...g.players.map(p => p.history.length))

  return (
    <main className="screen stack-lg results">
      <RulesBar />
      <header className="stack-sm">
        <h1>{title}</h1>
        <p className="muted">{bust.length ? `${bust.join(' and ')} went over 100` : 'Not enough players left'}</p>
      </header>

      <div className="stack-sm">
        <div className="results-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Player</th>
                {Array.from({ length: rounds }, (_, r) => (
                  <th key={r} scope="col" className="num">
                    R{r + 1}
                  </th>
                ))}
                <th scope="col" className="num">
                  Total
                </th>
              </tr>
            </thead>
            <tbody>
              {standings.map(p => (
                <tr key={p.id} className={g.winners.includes(p.id) ? 'results-winner' : undefined}>
                  <th scope="row">
                    {p.name}
                    {p.id === room.you && <span className="muted"> (you)</span>}
                    {p.left && <span className="muted"> left</span>}
                  </th>
                  {Array.from({ length: rounds }, (_, r) => (
                    <td key={r} className="muted">
                      {p.history[r] ?? '–'}
                    </td>
                  ))}
                  <td className="results-total">{p.total}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {g.players.some(p => p.resetUsed) && <p className="meta">Includes the one-time 100 → 50 reset.</p>}
      </div>

      <div className="stack-sm">
        {room.you === room.hostId ? (
          <>
            <button className="btn btn-primary btn-block" disabled={!canPlayAgain} onClick={() => send({ type: 'playAgain' })}>
              {canPlayAgain ? 'Play again' : 'Waiting for players'}
            </button>
            {!canPlayAgain && <InviteLink code={room.code} />}
          </>
        ) : (
          <p className="muted">Waiting for {nameOf(room, room.hostId)}</p>
        )}
        {g.lastRound && (
          <details className="results-last">
            <summary className="btn btn-text">Last round’s hands</summary>
            <RoundResults room={room} game={g} />
          </details>
        )}
        <a className="btn btn-text results-leave" href="/">
          Leave
        </a>
      </div>
    </main>
  )
}

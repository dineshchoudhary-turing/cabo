import { MIN_PLAYERS, type ClientMsg, type RoomView } from '../shared/protocol'
import { RoundResults } from './RoundEnd'
import './results.css'

export function GameEnd({ room, send }: { room: RoomView; send: (m: ClientMsg) => void }) {
  const g = room.game!
  const isHost = room.you === room.hostId
  const host = room.players.find(p => p.id === room.hostId)
  const canPlayAgain = room.players.length >= MIN_PLAYERS
  const youWon = g.winners.includes(room.you)
  const winnerNames = g.players.filter(p => g.winners.includes(p.id)).map(p => (p.id === room.you ? 'You' : p.name))
  const title = youWon && winnerNames.length === 1 ? 'You win!' : winnerNames.length > 1 ? `${winnerNames.join(' and ')} share the win!` : `${winnerNames[0]} wins!`
  const bust = g.players.filter(p => !p.left && p.total > 100).map(p => p.name)
  const why = bust.length ? `${bust.join(' and ')} went over 100.` : 'Not enough players left to keep going.'

  // Lowest total first; players who left go last.
  const standings = [...g.players].sort((a, b) => Number(a.left) - Number(b.left) || a.total - b.total)
  const rounds = Math.max(0, ...g.players.map(p => p.history.length))

  return (
    <main className="screen stack-lg results">
      <header className="results-head gameend-hero">
        <p className="eyebrow muted">Game over</p>
        <h1 className="gameend-title">{title}</h1>
        <p className="muted">{why}</p>
      </header>

      <section className="panel stack-sm" aria-labelledby="standings-title">
        <h3 id="standings-title">Final scores</h3>
        <ol className="gameend-standings">
          {standings.map(p => (
            <li key={p.id} className={`gameend-player${g.winners.includes(p.id) ? ' is-winner' : ''}${p.left ? ' is-left' : ''}`}>
              <span className="gameend-name">{p.name}</span>
              {p.id === room.you && <span className="badge badge-you">You</span>}
              {g.winners.includes(p.id) && <span className="badge badge-host">Winner</span>}
              {p.left && <span className="badge gameend-left">Left</span>}
              <span className="gameend-total">{p.total}</span>
            </li>
          ))}
        </ol>

        {rounds > 0 && (
          <div className="gameend-history">
            <table>
              <caption className="eyebrow muted gameend-history-title">Points per round</caption>
              <thead>
                <tr>
                  <th scope="col">Round</th>
                  {g.players.map(p => (
                    <th key={p.id} scope="col" title={p.name}>
                      {p.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: rounds }, (_, r) => (
                  <tr key={r}>
                    <th scope="row">{r + 1}</th>
                    {g.players.map(p => (
                      <td key={p.id}>{p.history[r] ?? '–'}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">Total</th>
                  {g.players.map(p => (
                    <td key={p.id}>{p.total}</td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>
        )}
        {g.players.some(p => p.resetUsed) && <p className="muted gameend-footnote">Totals include the one-time 100 → 50 reset.</p>}
      </section>

      {g.lastRound && (
        <details className="gameend-last">
          <summary>Last round’s hands</summary>
          <RoundResults room={room} game={g} />
        </details>
      )}

      <div className="stack-sm">
        {isHost ? (
          <>
            <button className="btn btn-primary btn-block" disabled={!canPlayAgain} onClick={() => send({ type: 'playAgain' })}>
              Play again
            </button>
            {!canPlayAgain && (
              <p className="muted gameend-invite">
                You need at least {MIN_PLAYERS} players to play again. Invite someone with this link:{' '}
                <span className="gameend-link">{`${location.origin}/r/${room.code}`}</span>
              </p>
            )}
          </>
        ) : (
          <p className="results-wait">Waiting for {host?.name ?? 'the host'} to start a new game…</p>
        )}
        <a className="btn btn-ghost btn-block" href="/">
          Back home
        </a>
      </div>
    </main>
  )
}

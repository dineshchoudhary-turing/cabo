import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { cardName, cardValue, powerOf, type Action, type Card as CardCode, type ClientMsg, type GameView, type PlayerView, type RoomView } from '../shared/protocol'
import { Card } from './Card'
import { RulesButton } from './HowToPlay'
import { hasTarget, POWER_LABEL, PromptBar, promptFor, type Mode } from './PromptBar'
import './table.css'

const REVEAL_MS = 4000

interface Seen {
  key: string
  player: string
  slot: number
  card: CardCode
  until: number
  /** Newest event seq when the reveal arrived; a later event touching this hand hides it (the slot may have moved). */
  seq: number
  handSize: number
}

/**
 * Reveals (initial peek, peek, spy) show face up for 4s. The server clears peek/spy reveals on the next action (and
 * re-sends initial peeks until turns start), so cache them here and start the timer only for new ones.
 */
function useReveals(g: GameView) {
  const [cache, setCache] = useState<Seen[]>([])
  const [, rerender] = useState(0)
  const present = useRef<string[]>([])
  const keys = g.reveals.map(r => `${r.player}:${r.slot}:${r.card}`)
  const lastSeq = g.events.at(-1)?.seq ?? 0
  const handSize = (id: string) => g.players.find(p => p.id === id)?.hand.length ?? 0

  useEffect(() => {
    const fresh = g.reveals.filter((_, i) => !present.current.includes(keys[i]))
    present.current = keys
    if (!fresh.length) return
    const now = Date.now()
    setCache(c => [
      ...c.filter(x => x.until > now),
      ...fresh.map(r => ({ ...r, key: `${r.player}:${r.slot}:${r.card}`, until: now + REVEAL_MS, seq: lastSeq, handSize: handSize(r.player) })),
    ])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys.join('|')])

  const now = Date.now()
  const visible = cache.filter(
    x =>
      x.until > now &&
      handSize(x.player) === x.handSize &&
      !g.events.some(e => e.seq > x.seq && e.highlight?.some(h => h.player === x.player)),
  )

  const nextExpiry = visible.length ? Math.min(...visible.map(v => v.until)) : 0
  useEffect(() => {
    if (!nextExpiry) return
    const t = setTimeout(() => rerender(n => n + 1), nextExpiry - Date.now() + 20)
    return () => clearTimeout(t)
  }, [nextExpiry])

  return { visible, valueAt: (player: string, slot: number) => visible.find(v => v.player === player && v.slot === slot)?.card }
}

/** `send` is RoomScreen's sendOnce: repeat taps before the server answers are dropped there. */
export function Table({ room, send, reconnecting }: { room: RoomView; send: (m: ClientMsg) => void; reconnecting: boolean }) {
  const g = room.game!
  const act = (action: Action) => send({ type: 'action', action })
  const meIdx = g.players.findIndex(p => p.id === room.you)
  const me: PlayerView | undefined = g.players[meIdx]
  const cur = g.players[g.current]
  const isOnline = (id: string) => room.players.find(p => p.id === id)?.online ?? false
  const t = g.turn
  const myTurn = g.phase === 'turn' && g.current === meIdx && !!me && !me.left
  const peeking = g.phase === 'peek' && !!me && !me.peeked && !me.left

  // Selection/mode reset whenever the step changes (derived, so no stale slots survive a new step). In turns every
  // applied action logs an event, so the newest seq tells this turn's step apart from the same step on my last turn.
  const stepKey = [g.round, g.phase, g.phase === 'turn' ? g.events.at(-1)?.seq : me?.peeked].join(':')
  const [ui, setUi] = useState({ key: stepKey, mode: 'idle' as Mode, sel: [] as number[] })
  const { mode, sel } = ui.key === stepKey ? ui : { mode: 'idle' as Mode, sel: [] as number[] }
  const setMode = (m: Mode) => setUi({ key: stepKey, mode: m, sel: [] })
  const setSel = (s: number[]) => setUi({ key: stepKey, mode, sel: s })

  const [scores, setScores] = useState(false)
  const reveals = useReveals(g)

  const newest = g.events.at(-1)
  const isHl = (pid: string, slot: number) => !!newest?.highlight?.some(h => h.player === pid && h.slot === slot)
  const hlClass = newest && newest.seq % 2 ? ' hl-odd' : ''

  const power = myTurn && t.step === 'power' && hasTarget(g, room.you, t.power) ? t.power : null
  const choosing = myTurn && mode !== 'idle'
  /** Choosing a target: every card that can't be tapped is dimmed. */
  const targeting = peeking || choosing || power !== null

  /** Click handler for one of my slots, or undefined when tapping it isn't legal right now. */
  function mySlotClick(i: number): (() => void) | undefined {
    if (!me) return
    if (peeking) {
      if (sel.includes(i)) return () => setSel([])
      if (!sel.length) return () => setSel([i])
      return () => {
        setSel([sel[0], i])
        act({ t: 'initialPeek', slots: [sel[0], i] })
      }
    }
    if (choosing) return () => setSel(sel.includes(i) ? sel.filter(x => x !== i) : [...sel, i])
    if (power === 'peek') return me.hand[i].faceUp ? undefined : () => act({ t: 'usePower', target: { power: 'peek', slot: i } })
    if (power === 'swap') return () => setSel(sel[0] === i ? [] : [i])
  }

  function theirSlotClick(p: PlayerView, seat: number, j: number): (() => void) | undefined {
    if (p.left) return
    if (power === 'spy' && !p.hand[j].faceUp) return () => act({ t: 'usePower', target: { power: 'spy', player: p.id, slot: j } })
    if (power === 'swap' && sel.length === 1 && seat !== g.caboBy)
      return () => act({ t: 'usePower', target: { power: 'swap', mySlot: sel[0], player: p.id, theirSlot: j } })
  }

  const mismatch =
    choosing && !!me && sel.length >= 2 && sel.every(i => me.hand[i].faceUp) && new Set(sel.map(i => cardValue(me.hand[i].card!))).size > 1
  const prompt = promptFor(room, mode, sel.length, mismatch)
  const spoken = reveals.visible
    .map(v => `${v.player === room.you ? 'Your' : `${g.players.find(p => p.id === v.player)?.name}’s`} card ${v.slot + 1} is ${cardName(v.card)}.`)
    .join(' ')

  const draw = () => act({ t: 'draw' })
  const take = () => setMode('takeDiscard')
  let actions: ReactNode = null
  if (choosing) {
    const slots = [...sel].sort((a, b) => a - b)
    actions = (
      <>
        <button className="btn btn-secondary" onClick={() => setMode('idle')}>
          Cancel
        </button>
        <button className="btn btn-primary" disabled={!sel.length} onClick={() => act(mode === 'exchange' ? { t: 'exchange', slots } : { t: 'takeDiscard', slots })}>
          {sel.length > 1 ? `Replace ${sel.length}` : 'Replace'}
        </button>
      </>
    )
  } else if (myTurn && t.step === 'start') {
    actions = (
      <>
        {g.deckCount > 0 && (
          <button className="btn btn-primary" onClick={draw}>
            Draw
          </button>
        )}
        {g.discardTop && (
          <button className="btn btn-secondary" onClick={take}>
            Take {cardName(g.discardTop)}
          </button>
        )}
        {g.caboBy === null && (
          <button
            className="btn btn-secondary"
            onClick={() => confirm('Call Cabo? Everyone else gets one more turn. If your hand isn’t the lowest, you get +10.') && act({ t: 'cabo' })}
          >
            Cabo
          </button>
        )}
      </>
    )
  } else if (myTurn && t.step === 'drawn' && t.card) {
    const pw = powerOf(t.card)
    const usable = pw && hasTarget(g, room.you, pw)
    actions = (
      <>
        <button className="btn btn-secondary" onClick={() => setMode('exchange')}>
          Keep
        </button>
        <button className={`btn ${usable ? 'btn-primary' : 'btn-secondary'}`} onClick={() => act({ t: 'discardDrawn' })}>
          {usable ? `Use ${POWER_LABEL[pw]}` : 'Discard'}
        </button>
      </>
    )
  } else if (myTurn && t.step === 'power') {
    actions = (
      <button className={`btn ${power ? 'btn-secondary' : 'btn-primary'}`} onClick={() => act({ t: 'skipPower' })}>
        Skip
      </button>
    )
  } else if (room.you === room.hostId) {
    // The host can remove whoever the game is waiting on while they're offline: the current player, or anyone
    // who hasn't peeked yet (otherwise the peek phase never ends).
    const waitingOn = g.phase === 'turn' ? [cur] : g.phase === 'peek' && !peeking ? g.players.filter(p => !p.peeked) : []
    const removable = waitingOn.filter(p => p.id !== room.you && !p.left && !isOnline(p.id))
    actions = removable.length
      ? removable.map(p => (
          <button
            key={p.id}
            className="btn btn-secondary"
            onClick={() => confirm(`Remove ${p.name}? Their turns will be skipped.`) && send({ type: 'kick', playerId: p.id })}
          >
            Remove {p.name}
          </button>
        ))
      : null
  }

  const showTotals = g.players.some(p => p.total > 0)
  const opponents = [...g.players.slice(meIdx + 1), ...g.players.slice(0, Math.max(meIdx, 0))]

  /** One ledger row: name cell + cards. Hands of 6+ take the full width on mobile (`is-long`). */
  function seat(p: PlayerView, cards: ReactNode) {
    const s = g.players.indexOf(p)
    const you = p.id === room.you
    const long = p.hand.length >= 6 ? ' is-long' : ''
    const status = [s === g.caboBy && 'Cabo', p.left ? 'left' : !you && !isOnline(p.id) && 'offline'].filter(Boolean).join(' · ')
    const current = g.phase === 'turn' && s === g.current
    return (
      <div key={p.id} className="table-seat" role="group" aria-label={you ? 'Your cards' : p.name}>
        <p className={`table-name${current ? ' is-current' : ''}${long}`}>
          {you ? 'You' : p.name}
          {showTotals && <span className="num table-total">{p.total}</span>}
          {status && <small>{status}</small>}
        </p>
        {/* Always rendered (empty for a player who left) so the next row's cards don't flow into this row. */}
        <div className={`table-hand${hlClass}${long}${you ? ' table-mine' : ''}`} style={{ '--n': p.hand.length } as CSSProperties}>
          {cards}
        </div>
      </div>
    )
  }

  const deckClick = myTurn && t.step === 'start' && mode === 'idle' && g.deckCount > 0 ? draw : undefined
  const discardClick = myTurn && t.step === 'start' && mode === 'idle' && g.discardTop ? take : undefined
  const drawnCard = myTurn && t.step === 'drawn' ? t.card : null
  // A drawn or power step is always covered by the prompt, for any player.
  const newestText = me && newest?.by === room.you ? 'You' + newest.text.slice(me.name.length) : newest?.text
  const event = t.step !== 'start' || mode !== 'idle' ? '' : newestText

  return (
    <main className="table">
      <header className="table-bar">
        <p role="status">{reconnecting ? 'Reconnecting…' : `Round ${g.round}`}</p>
        <div>
          <button className="btn btn-text meta" onClick={() => setScores(true)}>
            Scores
          </button>
          <RulesButton className="btn btn-text meta" />
        </div>
      </header>

      <div className="table-side">
        <PromptBar {...prompt} event={event} spoken={spoken}>
          {actions}
        </PromptBar>
      </div>

      <section className="table-seats" aria-label="Table">
        {opponents.map(p =>
          seat(
            p,
            p.hand.map((s, j) => {
              const seen = reveals.valueAt(p.id, j)
              const onClick = theirSlotClick(p, g.players.indexOf(p), j)
              return (
                <Card
                  key={j}
                  size="sm"
                  card={s.card ?? seen ?? null}
                  label={`${p.name}’s card ${j + 1}${isHl(p.id, j) ? ', last move' : ''}`}
                  highlighted={isHl(p.id, j)}
                  revealed={seen !== undefined}
                  disabled={targeting && !onClick}
                  onClick={onClick}
                />
              )
            }),
          ),
        )}

        <div className="table-piles" role="group" aria-label="Deck and discard pile">
          {g.deckCount === 0 ? (
            <div className={`card card-md table-empty${targeting ? ' is-disabled' : ''}`} role="img" aria-label="Deck, empty" />
          ) : (
            <Card card={null} label={`Deck, ${g.deckCount} cards`} disabled={targeting} onClick={deckClick} />
          )}
          {g.discardTop === null ? (
            <div className={`card card-md table-empty${targeting ? ' is-disabled' : ''}`} role="img" aria-label="Discard pile, empty" />
          ) : (
            <Card card={g.discardTop} label="Discard pile" disabled={targeting && mode !== 'takeDiscard'} onClick={discardClick} />
          )}
          {drawnCard && <Card card={drawnCard} size="lg" label="Your drawn card" />}
          {g.deckCount > 0 && g.deckCount <= 5 && <p className="meta num table-count">{g.deckCount} left</p>}
        </div>

        {me &&
          seat(
            me,
            me.hand.map((s, i) => {
              // The server keeps sending my peeked values until the next turn action; show them only for the reveal window.
              const seen = reveals.valueAt(me.id, i)
              const onClick = mySlotClick(i)
              return (
                <Card
                  key={i}
                  size="hand"
                  card={s.faceUp ? s.card : (seen ?? null)}
                  label={`Your card ${i + 1}${isHl(me.id, i) ? ', last move' : ''}`}
                  selected={onClick && (peeking || choosing || power === 'swap') ? sel.includes(i) : undefined}
                  highlighted={isHl(me.id, i)}
                  revealed={seen !== undefined}
                  disabled={targeting && !onClick}
                  onClick={onClick}
                />
              )
            }),
          )}
      </section>

      {scores && <Scores room={room} onClose={() => setScores(false)} />}
    </main>
  )
}

/** In-game scores: native modal dialog, one table (rows = players, columns = rounds + total). */
function Scores({ room, onClose }: { room: RoomView; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const opener = useRef<HTMLElement | null>(null)
  // No close() in cleanup: under StrictMode its async `close` event would shut the dialog right after opening.
  useEffect(() => {
    const d = ref.current!
    if (!d.open) {
      opener.current = document.activeElement as HTMLElement | null
      d.showModal()
    }
    return () => opener.current?.focus()
  }, [])
  const players = room.game!.players
  const rounds = Math.max(0, ...players.map(p => p.history.length))

  return (
    <dialog
      ref={ref}
      className="modal"
      aria-labelledby="scores-title"
      onCancel={e => {
        e.preventDefault()
        onClose()
      }}
      onClick={e => e.target === ref.current && onClose()}
    >
      <div className="modal-head">
        <h2 id="scores-title">Scores</h2>
        <button className="btn btn-text" onClick={onClose} aria-label="Close">
          ✕
        </button>
      </div>
      <div className="table-scores">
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
            {players.map(p => (
              <tr key={p.id}>
                <th scope="row">
                  {p.id === room.you ? 'You' : p.name}
                  {p.left && <span className="muted"> left</span>}
                </th>
                {Array.from({ length: rounds }, (_, r) => (
                  <td key={r} className="muted">
                    {p.history[r] ?? ''}
                  </td>
                ))}
                <td className="table-scores-total">{p.total}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="meta table-scores-note">Over 100 ends the game. Exactly 100 resets to 50, once.</p>
    </dialog>
  )
}

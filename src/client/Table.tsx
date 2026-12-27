import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { cardName, cardRank, cardValue, powerOf, type Action, type Card as CardCode, type ClientMsg, type GameView, type PlayerView, type Power, type RoomView } from '../shared/protocol'
import { Card, POWER_LABEL } from './Card'
import { hasTarget, PromptBar, promptFor, type Mode } from './PromptBar'
import './table.css'

const POWER_TEXT: Record<Power, string> = {
  peek: 'Peek — look at one of your own face-down cards.',
  spy: 'Spy — look at one face-down card of another player.',
  swap: 'Swap — trade one of your cards with another player’s card. Neither card is shown.',
}

const REVEAL_MS = 4000

/** One line about a drawn card: its power, or why it's good/bad to keep. */
function drawnText(c: CardCode): string {
  const pw = powerOf(c)
  const v = cardValue(c)
  if (pw) return `${cardRank(c) === 'J' || cardRank(c) === 'Q' ? `Worth ${v}. ` : ''}${POWER_TEXT[pw]}`
  if (v === 0) return 'A red King is worth 0 — the best card in the deck.'
  if (v === 13) return 'A black King is worth 13 — the worst card in the deck.'
  return `Worth ${v}. No power — keep it if it’s lower than one of yours.`
}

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
 * Reveals (initial peek, peek, spy) show for 4s or until "Got it". The server clears peek/spy reveals on the next
 * action (and re-sends initial peeks until turns start), so cache them here and start the timer only for new ones.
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

  return {
    visible,
    valueAt: (player: string, slot: number) => visible.find(v => v.player === player && v.slot === slot)?.card,
    dismiss: () => setCache([]),
  }
}

export function Table({ room, send, busy = false }: { room: RoomView; send: (m: ClientMsg) => void; busy?: boolean }) {
  const g = room.game!
  /** busy: my last action hasn't been answered yet — ignore repeat taps. */
  const act = (action: Action) => !busy && send({ type: 'action', action })
  const meIdx = g.players.findIndex(p => p.id === room.you)
  const me: PlayerView | undefined = g.players[meIdx]
  const isHost = room.you === room.hostId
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
  const toggle = (i: number) => setSel(sel.includes(i) ? sel.filter(x => x !== i) : [...sel, i])

  const [scores, setScores] = useState(false)
  const reveals = useReveals(g)

  // On short phones the rows I need can be off screen (under the pinned prompt or action buttons): scroll the
  // row I have to tap next into view — my cards, or the other players' cards for Spy and the second Swap tap.
  const myRow = useRef<HTMLElement>(null)
  const theirRows = useRef<HTMLElement>(null)
  const tapTheirs = myTurn && t.step === 'power' && (t.power === 'spy' || (t.power === 'swap' && sel.length === 1))
  const focusRow = tapTheirs ? theirRows : peeking || myTurn ? myRow : null
  useEffect(() => {
    focusRow?.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [focusRow, stepKey])

  const newest = g.events.at(-1)
  const isHl = (pid: string, slot: number) => !!newest?.highlight?.some(h => h.player === pid && h.slot === slot)
  const hlClass = newest && newest.seq % 2 ? ' hl-odd' : ''

  const power = myTurn && t.step === 'power' && hasTarget(g, room.you, t.power) ? t.power : null
  const choosing = myTurn && mode !== 'idle'
  const caller = g.caboBy !== null ? g.players[g.caboBy] : null

  /** Click handler for one of my slots, or undefined when tapping it isn't legal right now. */
  function mySlotClick(i: number): (() => void) | undefined {
    if (!me) return
    if (peeking) return sel.length < 2 || sel.includes(i) ? () => toggle(i) : undefined
    if (choosing) return () => toggle(i)
    if (power === 'peek') return me.hand[i].faceUp ? undefined : () => act({ t: 'usePower', target: { power: 'peek', slot: i } })
    if (power === 'swap') return () => setSel(sel[0] === i ? [] : [i])
  }

  function theirSlotClick(p: PlayerView, seat: number, j: number): (() => void) | undefined {
    if (p.left) return
    if (power === 'spy' && !p.hand[j].faceUp) return () => act({ t: 'usePower', target: { power: 'spy', player: p.id, slot: j } })
    if (power === 'swap' && sel.length === 1 && seat !== g.caboBy)
      return () => act({ t: 'usePower', target: { power: 'swap', mySlot: sel[0], player: p.id, theirSlot: j } })
  }

  function confirmCabo() {
    if (confirm('Call Cabo? Everyone else gets one last turn, then the round ends. If your hand isn’t the lowest, you get +10.')) act({ t: 'cabo' })
  }

  function confirmKick(p: PlayerView) {
    if (confirm(`Remove ${p.name} from the game? Their cards are set aside and their turns are skipped.`)) send({ type: 'kick', playerId: p.id })
  }

  const prompt = promptFor(room, mode, sel.length)
  const opponents = [...g.players.slice(meIdx + 1), ...g.players.slice(0, Math.max(meIdx, 0))]

  function seatHead(p: PlayerView, seat: number) {
    const you = p.id === room.you
    const online = isOnline(p.id)
    return (
      <div className="table-seat-head">
        <h3 className="table-name">
          {!you && <span className={`dot ${online ? 'dot-online' : 'dot-offline'}`} role="img" aria-label={online ? 'online' : 'offline'} />}
          {you ? 'You' : p.name}
        </h3>
        <span className="table-pts">{p.total} points</span>
        {!you && seat === g.current && g.phase === 'turn' && <span className="badge badge-turn">Turn</span>}
        {seat === g.caboBy && <span className="badge badge-cabo">Cabo</span>}
        {p.left && <span className="badge">Left</span>}
        {!you && !online && !p.left && <span className="table-offline">offline</span>}
        {isHost && !you && !online && !p.left && (
          <button className="btn btn-sm table-remove" onClick={() => confirmKick(p)}>
            Remove
          </button>
        )}
      </div>
    )
  }

  const mismatchWarn = choosing && sel.length >= 2 && (
    <p className="table-warn">All the chosen cards must have the same value. If they don’t, they’re flipped face up and you keep the new card too.</p>
  )

  let actions: ReactNode = null
  if (peeking) {
    actions = (
      <button className="btn btn-primary" disabled={busy || sel.length !== 2} onClick={() => act({ t: 'initialPeek', slots: [sel[0], sel[1]] })}>
        Peek
      </button>
    )
  } else if (myTurn && t.step === 'start' && mode === 'idle') {
    actions = (
      <>
        <button className="btn btn-primary" disabled={busy} onClick={() => act({ t: 'draw' })}>
          Draw
        </button>
        <button className="btn btn-secondary" disabled={busy || g.caboBy !== null} onClick={confirmCabo}>
          Call Cabo
        </button>
      </>
    )
  } else if (choosing) {
    const slots = [...sel].sort((a, b) => a - b)
    actions = (
      <>
        <button
          className="btn btn-primary"
          disabled={busy || !sel.length}
          onClick={() => act(mode === 'exchange' ? { t: 'exchange', slots } : { t: 'takeDiscard', slots })}
        >
          Swap in{sel.length > 1 ? ` ${sel.length} cards` : ''}
        </button>
        <button className="btn btn-ghost" onClick={() => setMode('idle')}>
          {mode === 'exchange' ? 'Back' : 'Cancel'}
        </button>
      </>
    )
  } else if (myTurn && t.step === 'drawn' && t.card !== null) {
    // Only promise the power if there's something to use it on (e.g. Swap when the only other player called Cabo).
    const pw = powerOf(t.card)
    actions = (
      <>
        <button className="btn btn-secondary" disabled={busy} onClick={() => act({ t: 'discardDrawn' })}>
          {pw && hasTarget(g, room.you, pw) ? `Discard & use ${POWER_LABEL[pw]}` : 'Discard'}
        </button>
        <button className="btn btn-primary" onClick={() => setMode('exchange')}>
          Swap into my hand
        </button>
      </>
    )
  } else if (myTurn && t.step === 'power') {
    actions = (
      <button className="btn btn-ghost" disabled={busy} onClick={() => act({ t: 'skipPower' })}>
        Skip {POWER_LABEL[t.power]}
      </button>
    )
  }

  const drawnCard = myTurn && t.step === 'drawn' ? t.card : null
  const deckClick = myTurn && t.step === 'start' && mode === 'idle' && g.deckCount > 0 ? () => act({ t: 'draw' }) : undefined
  const discardClick =
    myTurn && t.step === 'start' && g.discardTop !== null ? () => setMode(mode === 'takeDiscard' ? 'idle' : 'takeDiscard') : undefined

  return (
    <main className="table">
      <PromptBar {...prompt}>
        {reveals.visible.length > 0 && (
          <div className="prompt-reveal">
            <p>
              {reveals.visible
                .map(v => `${v.player === room.you ? 'Your' : `${g.players.find(p => p.id === v.player)?.name}’s`} card ${v.slot + 1} is the ${cardName(v.card)}`)
                .join('; ')}
              . Remember {reveals.visible.length > 1 ? 'them' : 'it'}!
            </p>
            <button className="btn btn-secondary btn-sm" onClick={reveals.dismiss}>
              Got it
            </button>
          </div>
        )}
      </PromptBar>

      {caller && (
        <p className="table-cabo" role="note">
          {caller.id === room.you ? 'You called Cabo!' : `${caller.name} called Cabo!`} Everyone else gets one last turn.{' '}
          {caller.id === room.you ? 'Your' : `${caller.name}’s`} cards are locked — no swapping with them.
        </p>
      )}

      <section ref={theirRows} className="table-opponents" aria-label="Other players">
        {opponents.map(p => {
          const seat = g.players.indexOf(p)
          const current = seat === g.current && g.phase === 'turn'
          const locked = myTurn && t.step === 'power' && t.power === 'swap' && seat === g.caboBy
          return (
            <section key={p.id} className={`table-seat${current ? ' is-current' : ''}${p.left ? ' is-left' : ''}`} aria-label={p.name}>
              {seatHead(p, seat)}
              {p.left ? (
                <p className="muted table-left-note">Removed from the game.</p>
              ) : (
                <div className={`table-hand${hlClass}`} style={{ '--n': p.hand.length } as CSSProperties}>
                  {p.hand.map((s, j) => (
                    <Card
                      key={j}
                      size="sm"
                      card={s.card ?? reveals.valueAt(p.id, j) ?? null}
                      label={`${p.name}’s card ${j + 1}${isHl(p.id, j) ? ', last move' : ''}`}
                      highlighted={isHl(p.id, j) || reveals.valueAt(p.id, j) !== undefined}
                      disabled={locked}
                      onClick={theirSlotClick(p, seat, j)}
                    />
                  ))}
                  {current && t.step === 'drawn' && (
                    <div className="table-their-drawn">
                      <Card size="sm" card={null} label={`${p.name}’s drawn card`} />
                      <span>drew</span>
                    </div>
                  )}
                  {current && t.step === 'power' && <span className={`table-using card-tag-${t.power}`}>Using {POWER_LABEL[t.power]}</span>}
                </div>
              )}
            </section>
          )
        })}
      </section>

      <section className={`table-middle${drawnCard !== null ? ' has-drawn' : ''}`} aria-label="Deck and discard pile">
        <div className="table-pile">
          {g.deckCount === 0 ? (
            <div className="table-empty-pile" aria-label="Deck, empty" role="img" />
          ) : (
            <Card card={null} label={`Deck, ${g.deckCount} cards`} onClick={deckClick} />
          )}
          <span>Deck · {g.deckCount}</span>
        </div>
        {drawnCard !== null && (
          <div className="table-drawn">
            <Card card={drawnCard} size="lg" label="Your drawn card" />
            <p>{drawnText(drawnCard)}</p>
          </div>
        )}
        <div className="table-pile">
          {g.discardTop === null ? (
            <div className="table-empty-pile" aria-label="Discard pile, empty" role="img" />
          ) : (
            <Card card={g.discardTop} label="Discard pile" selected={mode === 'takeDiscard'} onClick={discardClick} />
          )}
          <span>Discard</span>
        </div>
      </section>

      <p className="table-event" aria-live="polite">
        {newest?.text}
      </p>

      {me && (
        <section ref={myRow} className={`table-seat table-me${myTurn ? ' is-current' : ''}`} aria-label="Your cards">
          {seatHead(me, meIdx)}
          <div className={`table-hand${hlClass}`}>
            {me.hand.map((s, i) => {
              // The server keeps sending my peeked values until the next turn action; show them only for the reveal window.
              const known = s.faceUp ? s.card : (reveals.valueAt(me.id, i) ?? null)
              return (
                <Card
                  key={i}
                  card={known}
                  label={`Your card ${i + 1}${isHl(me.id, i) ? ', last move' : ''}`}
                  selected={sel.includes(i)}
                  highlighted={isHl(me.id, i) || reveals.valueAt(me.id, i) !== undefined}
                  onClick={mySlotClick(i)}
                />
              )
            })}
          </div>
        </section>
      )}

      {actions && (
        <div className="table-dock">
          {mismatchWarn}
          <div className="table-actions">{actions}</div>
        </div>
      )}

      <div className="table-info">
        <p className="muted">Round {g.round}</p>
        <button className="btn btn-ghost btn-sm" aria-expanded={scores} aria-controls="table-scores" onClick={() => setScores(!scores)}>
          {scores ? 'Hide scores' : 'Scores'}
        </button>
      </div>

      {scores && (
        <section id="table-scores" className="panel table-scores" aria-label="Scores">
          <table>
            <thead>
              <tr>
                <th scope="col">Player</th>
                <th scope="col">Rounds</th>
                <th scope="col">Total</th>
              </tr>
            </thead>
            <tbody>
              {g.players.map(p => (
                <tr key={p.id}>
                  <th scope="row">
                    {p.id === room.you ? 'You' : p.name}
                    {p.left && ' (left)'}
                  </th>
                  <td>{p.history.length ? p.history.join(' · ') : '—'}</td>
                  <td>{p.total}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted table-scores-note">Lowest total wins. Over 100 ends the game; landing on exactly 100 resets you to 50 once.</p>
        </section>
      )}
    </main>
  )
}

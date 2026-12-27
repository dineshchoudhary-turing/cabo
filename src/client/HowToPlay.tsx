import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Card as CardCode } from '../shared/protocol'
import { Card } from './Card'
import './howtoplay.css'

/** The rules, in a native modal dialog. Keep in line with engine.ts. */
export function HowToPlay({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const opener = useRef<HTMLElement | null>(null)

  // Native modal dialog: traps focus, makes the page inert, Esc fires `cancel`.
  // No close() in cleanup: under StrictMode its async `close` event would shut the dialog right after opening.
  useEffect(() => {
    const d = ref.current!
    if (!d.open) {
      opener.current = document.activeElement as HTMLElement | null
      d.showModal()
    }
    return () => opener.current?.focus()
  }, [])

  return (
    <dialog
      ref={ref}
      className="modal howto"
      aria-labelledby="howto-title"
      onCancel={e => {
        e.preventDefault()
        onClose()
      }}
      onClick={e => e.target === ref.current && onClose()}
    >
      <div className="modal-head">
        <h2 id="howto-title">Rules</h2>
        <button className="btn btn-text" onClick={onClose} aria-label="Close">
          ✕
        </button>
      </div>

      <Section title="Goal">
        <p>The lowest total wins. A&nbsp;=&nbsp;1, 2 to 10 as marked, J&nbsp;=&nbsp;11, Q&nbsp;=&nbsp;12. Red King&nbsp;=&nbsp;0, black King&nbsp;=&nbsp;13.</p>
        <Cards cards={['KH', 'AS', 'QC', 'KS']} />
      </Section>

      <Section title="Each round">
        <p>You get 4 cards face down. Look at 2 of them, once.</p>
      </Section>

      <Section title="Your turn">
        <p>Do one of these:</p>
        <ol>
          <li>Draw from the deck. Put it in place of one of your cards, or discard it.</li>
          <li>Take the top discard and put it in place of one of your cards. It stays face up.</li>
          <li>Call Cabo.</li>
        </ol>
        <p>You can replace 2 or more cards at once if they all have the same value. If they don’t, they flip face up and you keep the new card too.</p>
      </Section>

      <Section title="Powers">
        <p>A card you draw from the deck and discard lets you use its power.</p>
        <dl className="howto-powers">
          <dt>7, 8 · Peek</dt>
          <dd>Look at one of your cards.</dd>
          <dt>9, 10 · Spy</dt>
          <dd>Look at one of another player’s cards.</dd>
          <dt>J, Q · Swap</dt>
          <dd>Trade one of your cards with another player’s. Neither is shown.</dd>
        </dl>
      </Section>

      <Section title="Cabo">
        <p>Call it instead of drawing when you think your total is the lowest. Everyone else gets one more turn, and nobody can swap with your cards. The round also ends when the deck runs out.</p>
      </Section>

      <Section title="Scoring">
        <p>You score your cards’ total. If you called Cabo: 0 if you are lowest or tied, otherwise your total + 10.</p>
        <p>Kamikaze: a hand of exactly two Queens and two black Kings scores 0, and everyone else gets 50.</p>
        <Cards cards={['QD', 'QS', 'KS', 'KC']} />
        <p>Exactly 100 resets to 50, once. Over 100 ends the game. The lowest total wins; a tie goes to the lower last round, then the win is shared.</p>
      </Section>
    </dialog>
  )
}

/** A `Rules` text button that opens the rules. `#rules` in the URL opens them on load. */
export function RulesButton({ className = 'btn btn-text' }: { className?: string }) {
  const [open, setOpen] = useState(() => location.hash === '#rules')
  return (
    <>
      <button className={className} onClick={() => setOpen(true)}>
        Rules
      </button>
      {open && <HowToPlay onClose={() => setOpen(false)} />}
    </>
  )
}

/** Top bar for Lobby, Round end and Game end: `Rules` on the right, nothing else. */
export function RulesBar() {
  return (
    <div className="howto-bar">
      <RulesButton className="btn btn-text meta" />
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="howto-section">
      <h3>{title}</h3>
      {children}
    </section>
  )
}

function Cards({ cards }: { cards: CardCode[] }) {
  return (
    <div className="howto-cards">
      {cards.map(c => (
        <Card key={c} card={c} size="sm" />
      ))}
    </div>
  )
}

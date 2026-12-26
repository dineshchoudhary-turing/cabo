import { useEffect, useRef, type ReactNode } from 'react'
import { Card } from './Card'
import './howtoplay.css'

/** Rules in plain words. Must match the spec's "Rules" section exactly. */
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
      <div className="howto-top">
        <h2 id="howto-title">How to play</h2>
        <button className="btn btn-sm howto-x" onClick={onClose} aria-label="Close">
          ✕
        </button>
      </div>

      <Section title="Goal">
        <p>
          Have the <b>lowest total</b>. Each card counts its number: <b>0 is best, 13 is worst</b>.
        </p>
        <div className="howto-cards">
          <Card card={0} size="sm" />
          <Card card={5} size="sm" />
          <Card card={13} size="sm" />
        </div>
      </Section>

      <Section title="Start of each round">
        <p>
          You get 4 cards face down. Look at <b>2 of them, once</b>. Remember them — nobody will remind you.
        </p>
        <div className="howto-cards">
          <Card card={3} size="sm" />
          <Card card={null} size="sm" />
          <Card card={null} size="sm" />
          <Card card={10} size="sm" />
        </div>
      </Section>

      <Section title="Your turn: do one thing">
        <ol className="howto-steps">
          <li>
            <b>Draw from the deck.</b> Only you see it. Then either throw it on the discard pile, or swap it for a card in
            your hand (it goes in face down).
          </li>
          <li>
            <b>Take the top discard</b> and swap it for a card in your hand. It stays <b>face up</b> — everyone sees it.
          </li>
          <li>
            <b>Call Cabo</b> instead of drawing (see below).
          </li>
        </ol>
      </Section>

      <Section title="Power cards">
        <p>
          Only when you <b>draw it from the deck and discard it</b>. Using it is up to you.
        </p>
        <ul className="howto-powers">
          <Power cards={[7, 8]} line="Peek at your own." text="Look at one of your cards." />
          <Power cards={[9, 10]} line="Spy on someone else’s." text="Look at one card of another player." />
          <Power cards={[11, 12]} line="Swap one of yours with theirs." text="Nobody looks at either card." />
        </ul>
      </Section>

      <Section title="Swapping several cards">
        <p>
          You can swap the new card for <b>2 or more</b> of yours if they all show the <b>same number</b>.
        </p>
        <div className="howto-cards howto-flow">
          <Card card={4} size="sm" />
          <Card card={4} size="sm" />
          <span aria-hidden>→</span>
          <Card card={null} size="sm" />
        </div>
        <p>
          <b>They match:</b> they all go on the discard pile and the new card takes one place. Fewer cards for you!
        </p>
        <p>
          <b>They don’t match:</b> they’re flipped face up and stay in your hand, and you keep the new card too.
        </p>
      </Section>

      <Section title="Calling Cabo">
        <p>
          Think you have the lowest total? Call Cabo <b>instead of drawing</b>. Everyone else gets <b>one more turn</b>,
          then all cards are shown.
        </p>
        <p>Your cards are locked: nobody can swap with them. Only one Cabo per round.</p>
        <p>The round also ends if the deck runs out.</p>
      </Section>

      <Section title="Scoring">
        <ul className="howto-score">
          <li>Your round score is the sum of your cards.</li>
          <li>
            <b>Called Cabo?</b> Lowest (ties count) scores <b>0</b>. Not lowest: your sum <b>+10</b>.
          </li>
          <li>
            <b>Kamikaze:</b> exactly two 12s and two 13s scores <b>0</b> and everyone else gets <b>50</b>.
            <span className="howto-cards">
              <Card card={12} size="sm" />
              <Card card={12} size="sm" />
              <Card card={13} size="sm" />
              <Card card={13} size="sm" />
            </span>
          </li>
          <li>
            Land on <b>exactly 100</b>? You drop to <b>50</b> — once per game.
          </li>
          <li>
            When someone goes <b>over 100</b>, the game ends. Lowest total wins (tie: lower last round; still tied: shared win).
          </li>
        </ul>
      </Section>

      <button className="btn btn-primary btn-block" onClick={onClose}>
        Got it
      </button>
    </dialog>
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

function Power({ cards, line, text }: { cards: number[]; line: string; text: string }) {
  return (
    <li className="howto-power">
      <span className="howto-cards">
        {cards.map(c => (
          <Card key={c} card={c} size="sm" />
        ))}
      </span>
      <span>
        <b>{line}</b> <span className="howto-soft">{text}</span>
      </span>
    </li>
  )
}

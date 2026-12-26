import { useState, type FormEvent } from 'react'
import { CODE_ALPHABET, CODE_LENGTH } from '../shared/protocol'
import { Card } from './Card'
import { HowToPlay } from './HowToPlay'
import './home.css'

export const NAME_KEY = 'cabo:name'

export function newCode(): string {
  return Array.from(crypto.getRandomValues(new Uint32Array(CODE_LENGTH)), n => CODE_ALPHABET[n % CODE_ALPHABET.length]).join('')
}

/** Uppercase and keep only valid code letters. */
export const cleanCode = (s: string) =>
  [...s.toUpperCase()].filter(c => CODE_ALPHABET.includes(c)).join('').slice(0, CODE_LENGTH)

/**
 * Landing page. With `joinCode` (someone opened a share link without a saved name) it only asks for a name.
 * Navigation is a full page load: the room route reads everything from the URL + localStorage.
 */
export function Home({ joinCode }: { joinCode?: string }) {
  const [name, setName] = useState(() => localStorage.getItem(NAME_KEY) ?? '')
  const [code, setCode] = useState(joinCode ?? '')
  const [help, setHelp] = useState(false)
  const trimmed = name.trim()
  const nameOk = trimmed.length >= 1 && trimmed.length <= 16

  function go(path: string) {
    localStorage.setItem(NAME_KEY, trimmed)
    location.assign(path)
  }
  function join(e: FormEvent) {
    e.preventDefault()
    if (nameOk && code.length === CODE_LENGTH) go(`/r/${code}`)
  }

  return (
    <main className="screen home">
      <header className="home-hero">
        <div className="home-fan" aria-hidden>
          <Card card={null} size="md" />
          <Card card={0} size="md" />
          <Card card={9} size="md" />
          <Card card={null} size="md" />
        </div>
        <h1>Cabo</h1>
        <p className="home-pitch">
          Four cards, face down. Peek, spy and swap to get the <strong>lowest total</strong> — then call <strong>Cabo</strong> before
          your friends do.
        </p>
      </header>

      <form className="panel stack" onSubmit={join}>
        <div className="stack-sm">
          <label htmlFor="name">Your name</label>
          <input
            id="name"
            className="input"
            value={name}
            onChange={e => setName(e.target.value)}
            maxLength={16}
            autoComplete="nickname"
            placeholder="e.g. Maya"
            autoFocus={!name}
          />
        </div>

        {joinCode ? (
          <button className="btn btn-primary btn-block" disabled={!nameOk}>
            Join room {joinCode}
          </button>
        ) : (
          <>
            <button type="button" className="btn btn-primary btn-block" disabled={!nameOk} onClick={() => go(`/r/${newCode()}?create=1`)}>
              Create a room
            </button>
            <div className="home-or" aria-hidden>
              or join friends
            </div>
            <div className="stack-sm">
              <label htmlFor="code">Room code</label>
              <div className="row">
                <input
                  id="code"
                  className="input home-code"
                  value={code}
                  onChange={e => setCode(cleanCode(e.target.value))}
                  placeholder="ABCD"
                  autoCapitalize="characters"
                  autoComplete="off"
                  spellCheck={false}
                />
                <button className="btn btn-secondary" disabled={!nameOk || code.length !== CODE_LENGTH}>
                  Join
                </button>
              </div>
            </div>
          </>
        )}
        {!nameOk && trimmed.length === 0 && <p className="muted home-hint">Enter a name to get started.</p>}
      </form>

      <p className="home-footer">
        <button className="btn btn-ghost" onClick={() => setHelp(true)}>
          How to play
        </button>
      </p>
      {help && <HowToPlay onClose={() => setHelp(false)} />}
    </main>
  )
}

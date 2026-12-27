import { useState, type FormEvent } from 'react'
import { CODE_ALPHABET, CODE_LENGTH } from '../shared/protocol'
import { RulesButton } from './HowToPlay'
import './home.css'

export const NAME_KEY = 'cabo:name'

export function newCode(): string {
  return Array.from(crypto.getRandomValues(new Uint32Array(CODE_LENGTH)), n => CODE_ALPHABET[n % CODE_ALPHABET.length]).join('')
}

/** Uppercase and keep only valid code letters. A pasted share link ("…/r/QWER") gives its code. */
export const cleanCode = (s: string) => {
  const u = s.toUpperCase()
  return [...(u.split('/R/')[1] ?? u)].filter(c => CODE_ALPHABET.includes(c)).join('').slice(0, CODE_LENGTH)
}

const ADJ = ['Lucky', 'Sly', 'Quiet', 'Bold', 'Sharp', 'Calm', 'Swift', 'Clever', 'Brave', 'Witty']
const ANIMAL = ['Otter', 'Fox', 'Owl', 'Panda', 'Tiger', 'Heron', 'Lynx', 'Raven', 'Koala', 'Badger']
const pick = (a: string[]) => a[crypto.getRandomValues(new Uint32Array(1))[0] % a.length]
/** Everyone starts with a name so nobody is blocked by an empty field ("Lucky Otter"; max 13 chars). */
export const randomName = () => `${pick(ADJ)} ${pick(ANIMAL)}`

/**
 * Landing page. With `joinCode` (someone opened a share link without a saved name) it only asks for a name.
 * Navigation is a full page load: the room route reads everything from the URL + localStorage.
 */
export function Home({ joinCode }: { joinCode?: string }) {
  const [name, setName] = useState(() => localStorage.getItem(NAME_KEY) || randomName())
  const [code, setCode] = useState(joinCode ?? '')
  const trimmed = name.trim() || randomName() // cleared field → still play under a random name

  function go(path: string) {
    localStorage.setItem(NAME_KEY, trimmed)
    location.assign(path)
  }
  function join(e: FormEvent) {
    e.preventDefault()
    if (code.length === CODE_LENGTH) go(`/r/${code}`)
  }

  return (
    <main className="screen home">
      <h1>Cabo</h1>
      <form className="stack" onSubmit={join}>
        <div className="field">
          <label htmlFor="name">Name</label>
          <input id="name" className="input" value={name} onChange={e => setName(e.target.value)} maxLength={16} autoComplete="nickname" onFocus={e => e.target.select()} />
        </div>
        {joinCode ? (
          <button className="btn btn-primary btn-block">
            Join {joinCode}
          </button>
        ) : (
          <>
            <button type="button" className="btn btn-primary btn-block" onClick={() => go(`/r/${newCode()}?create=1`)}>
              New game
            </button>
            <div className="field home-join">
              <label htmlFor="code">Code</label>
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
                <button className="btn btn-secondary" disabled={code.length !== CODE_LENGTH}>
                  Join
                </button>
              </div>
            </div>
          </>
        )}
      </form>
      {!joinCode && <RulesButton />}
    </main>
  )
}

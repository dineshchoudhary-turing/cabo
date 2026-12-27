import '@fontsource-variable/bodoni-moda'
import '@fontsource-variable/figtree'
// base.css first so screen stylesheets (imported by components) override it.
import './base.css'
import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { CODE_ALPHABET, CODE_LENGTH, RANKS, SUITS, type Card as CardCode, type ErrorCode } from '../shared/protocol'
import { Card } from './Card'
import { fixtures } from './fixtures'
import { Home, NAME_KEY, newCode } from './Home'
import { RoomScreen } from './RoomScreen'
import { tokenKey, useRoom, type RoomStatus } from './useRoom'

/** Share-link visitors without a saved name (and no seat token) get the name form first. */
function RoomRoute({ code }: { code: string }) {
  const name = localStorage.getItem(NAME_KEY)
  if (!name && !localStorage.getItem(tokenKey(code))) return <Home joinCode={code} />
  return <ConnectedRoom code={code} name={name ?? 'Player'} create={new URLSearchParams(location.search).has('create')} />
}

function ConnectedRoom({ code, name, create }: { code: string; name: string; create: boolean }) {
  const { room, error, send, status } = useRoom(code, { name, create })

  // Our random code collided with a live room: try another one.
  useEffect(() => {
    if (create && error?.code === 'taken') location.replace(`/r/${newCode()}?create=1`)
  }, [create, error])

  return <RoomScreen room={room} send={send} error={error} status={status} />
}

/** Dev-only swatch of every Card variant (/dev?f=cards). */
function CardSheet() {
  return (
    <main className="screen stack-lg dev-sheet">
      {SUITS.map(suit => (
        <div key={suit} className="row-wrap">
          {RANKS.map(rank => (
            <Card key={rank} card={`${rank}${suit}` as CardCode} size="sm" />
          ))}
        </div>
      ))}
      {(['sm', 'md', 'lg'] as const).map(size => (
        <div key={size} className="row-wrap">
          <Card card={null} size={size} />
          <Card card="KH" size={size} />
          <Card card="7D" size={size} />
          <Card card="10S" size={size} />
          <Card card="QC" size={size} />
          <Card card="KS" size={size} />
        </div>
      ))}
      <div className="row-wrap">
        <Card card={null} onClick={() => {}} label="Clickable" />
        <Card card={null} selected onClick={() => {}} label="Selected" />
        <Card card={null} highlighted label="Highlighted" />
        <Card card="9H" selected onClick={() => {}} label="Selected face" />
        <Card card={null} disabled onClick={() => {}} label="Disabled" />
      </div>
    </main>
  )
}

/**
 * Dev-only: render any fixture through RoomScreen.
 * Deep link: /dev?f=<fixture>[&status=connecting|closed][&error=<ErrorCode>]; f=none → no room yet; f=cards → card sheet.
 */
function DevGallery() {
  const names = ['cards', 'none', ...Object.keys(fixtures)]
  const q = new URLSearchParams(location.search)
  const [pick, setPick] = useState(() => q.get('f') ?? names[2])
  const status = (q.get('status') ?? 'open') as RoomStatus
  const errorCode = q.get('error') as ErrorCode | null
  const error = errorCode && { code: errorCode, message: `Sample “${errorCode}” error from the server.` }

  function choose(f: string) {
    setPick(f)
    q.set('f', f)
    history.replaceState(null, '', `/dev?${q}`)
  }

  return (
    <>
      {pick === 'cards' ? (
        <CardSheet />
      ) : (
        <RoomScreen room={fixtures[pick] ?? null} send={m => console.log('send', m)} error={error} status={status} />
      )}
      <select className="dev-picker" value={pick} onChange={e => choose(e.target.value)} aria-label="Fixture">
        {names.map(n => (
          <option key={n}>{n}</option>
        ))}
      </select>
    </>
  )
}

function App() {
  const path = location.pathname
  const m = path.match(new RegExp(`^/r/([${CODE_ALPHABET}]{${CODE_LENGTH}})/?$`, 'i'))
  if (m) return <RoomRoute code={m[1].toUpperCase()} />
  if (import.meta.env.DEV && path === '/dev') return <DevGallery />
  return <Home />
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

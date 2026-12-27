<p align="center">
  <img src="assets/icon.svg" width="72" height="72" alt="">
</p>

<h1 align="center">Cabo</h1>

<p align="center">
  The memory card game, online, for 2–4 friends.<br>
  No accounts. No install. Share a code and play.
</p>

<p align="center">
  <img src="e2e/screenshots/home.png" width="240" alt="Home screen: a name and a room code">
  &nbsp;
  <img src="e2e/screenshots/my-turn.png" width="240" alt="The table on your turn: Draw, Take or Cabo">
  &nbsp;
  <img src="e2e/screenshots/round-end.png" width="240" alt="Round end: every hand revealed and scored">
</p>

---

## What it is

Cabo is a quick card game about memory and nerve. You hold four face-down cards and want the **lowest total**, but you only get to look at two of them. Each turn you draw, swap and use card powers to learn and improve your hand. When you think you're lowest, call **Cabo**. Everyone else gets one last turn, and then all the cards are turned over.

This project is a complete, server-authoritative online version:

- **Create a game, share the 4-letter code or link, play.** Everyone gets a random name like "Clever Lynx" that they can change.
- **Two taps per turn.** Draw, then tap the card to replace, or discard.
- **Works on phones and desktops.** It's a responsive web app with a calm, minimal paper-and-ink look, and the traditional card faces are the only colour on screen.
- **Cheat-proof.** The server deals and keeps every card, and each player receives only what they're allowed to see. Hidden cards never reach your browser, so dev tools reveal nothing.
- **Drop-safe.** Close the tab or lose signal, then reopen it, and you're back in your seat. The host can remove a player who is gone for good, and if the host leaves, another player becomes host.
- **Free to host.** It runs on Cloudflare's free plan: one Worker plus one Durable Object per room. Rooms clean themselves up after a day of inactivity.

## How to play

| | |
|---|---|
| **Goal** | The lowest total over several rounds wins. The game ends when someone goes over 100. |
| **Values** | A = 1 · 2–10 as marked · J = 11 · Q = 12 · **red King = 0** · **black King = 13** |
| **Start of a round** | You get 4 cards face down. Look at 2 of them, once. |
| **Your turn** | Do one of these: **Draw** from the deck, then tap one of your cards to replace it or discard the new card. **Take** the top discard and tap the card it replaces. **Call Cabo.** |
| **Powers** | Draw one of these from the deck and discard it to use its power: **7–8 Peek** (look at one of your own cards) · **9–10 Spy** (look at another player's card) · **J–Q Swap** (trade a card with another player, unseen). |
| **Scoring** | Everyone scores the sum of their hand. If the Cabo caller has the lowest hand (ties count), they score 0. Otherwise they get +10. Landing on exactly 100 resets you to 50, once per game. Holding two Queens and two black Kings ("Kamikaze") scores you 0 and everyone else 50. |

The full rules are in the in-game **Rules** panel and in the [design spec](docs/superpowers/specs/2026-12-26-cabo-online-design.md). They follow the official 2nd edition, played with a standard 52-card deck.

## Quick start

Requires Node 24+.

```sh
npm install
npm run dev
```

Open the printed URL and click **New game**. Then open the invite link in a second browser or a private window to join as another player. The dev server runs the real Worker and Durable Object locally, so this is the same code path as production.

To play from a phone on your Wi-Fi, use `npm run dev -- --host` and open the Network URL it prints.

## Deploy for free

```sh
npx cf login       # once
npm run deploy     # build + deploy to Cloudflare Workers
```

The configuration is in [`cloudflare.config.ts`](cloudflare.config.ts). The free plan includes Durable Objects with SQLite storage, so there is nothing to pay for and no database to set up.

## How it works

```mermaid
flowchart LR
  A[Browser<br/>React app] -- "WebSocket /ws/CODE" --> W[Worker<br/>worker/index.ts]
  W -- "getByName(CODE)" --> R[Room Durable Object<br/>worker/room.ts]
  R --> L[Room logic<br/>worker/lobby.ts]
  L --> E[Rules engine<br/>src/game/engine.ts]
  R -- "personal view per player" --> A
```

- **One Durable Object per room.** It holds the authoritative game state in SQLite storage and uses the WebSocket Hibernation API, so an idle room costs nothing.
- **A pure rules engine.** `applyAction(state, playerId, action)` returns a new state or an error and never mutates its input. `viewFor(state, playerId)` builds the redacted view each player receives. Everything is deterministic and unit-tested without a server.
- **A thin transport.** `lobby.ts` handles joins, reconnect tokens, host changes and validation of untrusted messages, as pure functions. `room.ts` only moves bytes and persists state.
- **One shared contract.** [`src/shared/protocol.ts`](src/shared/protocol.ts) types every action, view and message, so the client and server can't drift apart.

## Testing

```sh
npm test            # rules engine + room logic (Vitest)
npm run typecheck   # client and worker
npm run build
```

There is also a **bot soak test**: bots play complete 2–4 player games over the real WebSocket protocol, choosing random legal moves. On every update they check that no hidden card leaks, that no legal move is rejected, that each game finishes and that the scores add up. In every game one bot drops mid-turn and reconnects.

```sh
npx vite --port 5185
node e2e/bots.mjs http://localhost:5185 20   # number of games, default 20
```

During development, `/dev?f=<fixture>` renders any game state (for example `drawn-swap`, `roundEnd-cabo` or `gameEnd-shared`) without having to play to it.

## Project layout

```
src/shared/protocol.ts   types shared by client and server: actions, views, messages
src/game/engine.ts       pure rules engine (+ engine.test.ts)
worker/                  Worker entry, Room Durable Object, room logic (+ lobby.test.ts)
src/client/              React app: Home, Lobby, Table, RoundEnd, GameEnd, Rules
public/cards/            52 card faces (QH.svg, 10S.svg, …) and back.svg
e2e/                     bot soak test and screenshots
docs/                    design spec, implementation plan, visual design spec
```

## Design

The interface is deliberately plain: warm paper, near-black ink, one typeface (Figtree), five colours and no shadows, gradients or badges. Instructions live in one place, the line above the buttons. Cards you can't tap are dimmed, so it's always clear what to do next. The full visual spec, with tokens, components and copy, is in [`docs/design/DESIGN.md`](docs/design/DESIGN.md).

## Credits

- **Card faces:** public-domain (CC0) designs by Adrian Kennard, via [letele/playing-cards](https://github.com/letele/playing-cards). See [`public/cards/LICENSE-CC0.txt`](public/cards/LICENSE-CC0.txt).
- **Game:** *Cabo* is published by Bezier Games. This is an unofficial fan implementation that uses a standard deck and none of the original artwork.

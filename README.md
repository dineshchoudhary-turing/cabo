<img src="assets/icon.svg" width="64" height="64" alt="">

# Cabo Online

The card game Cabo (2nd edition rules) for 2–4 friends in the browser. One person creates a room and shares the link; the others join with just a name. There are no accounts and nothing to install, and it works on phones. The server holds the cards, so nobody can see hidden cards with dev tools. It runs on Cloudflare's free plan (a Worker plus one Durable Object per room).

The rules are in the in-game "How to play" panel (the "?" button) and in [the design spec](docs/superpowers/specs/2026-12-26-cabo-online-design.md).

It uses a standard 52-card deck: Ace = 1, 2–10 at face value, Jack = 11, Queen = 12, red King = 0, black King = 13. Cards match by value, so two red Kings match but a red and a black King don't. Card art lives in `public/cards/` (`QH.svg`, `10S.svg`, …, plus `back.svg`).

## Play locally

```sh
npm i
npm run dev        # serves the app with the Worker and Durable Object running locally
```

Open the printed URL, create a room, and open the share link in a second browser (or a private window) to join as another player.

Checks: `npm test` (rules engine and room logic), `npm run typecheck`, `npm run build`.

## Bot soak test

Bots play complete games over the real WebSocket protocol with random legal moves. They check that no view leaks hidden cards, that no legal move is rejected, that every game reaches the end, and that the scores add up. One bot in each game drops its connection while holding a drawn card and then reconnects. Start a dev server on port 5185, then run the bots:

```sh
npx vite --port 5185
node e2e/bots.mjs http://localhost:5185      # optional 2nd argument: number of games (default 20)
```

It exits with code 1 if any check fails.

## Deploy (free)

```sh
npx cf login
npm run deploy     # builds and runs `cf deploy`
```

The Cloudflare config is in `cloudflare.config.ts`.

## Project layout

```
src/shared/protocol.ts   shared types: actions, game state, views, WebSocket messages
src/game/engine.ts       pure rules engine (+ engine.test.ts)
worker/                  Worker entry (index.ts), Room Durable Object (room.ts), room logic (lobby.ts + tests)
src/client/              React app: Home, Lobby, Table, RoundEnd, GameEnd, HowToPlay; /dev fixture gallery
public/cards/            card faces (one SVG per card code) and back.svg
e2e/                     bots.mjs soak test and screenshots
docs/superpowers/        design spec and implementation plan
```

## Credits

Card faces: public-domain (CC0) designs by Adrian Kennard via github.com/letele/playing-cards

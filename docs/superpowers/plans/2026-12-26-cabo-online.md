# Cabo Online Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A free-to-host, browser-based, 2–4 player online Cabo (official 2nd edition rules) where one person creates a room and friends join by code/link.

**Architecture:** One Cloudflare Worker serves the React app and routes `/ws/:CODE` WebSockets to a Durable Object `Room` (one per code). The Room holds authoritative state and runs a pure rules engine; after every change it sends each player a personalized `RoomView` built by `viewFor()`, so hidden cards never leave the server.

**Tech Stack:** TypeScript, React 19, Vite 8 + `@cloudflare/vite-plugin` v2 (`cloudflare.config.ts`, deploy via `cf deploy`), Durable Objects (SQLite storage, WebSocket hibernation API), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-26-cabo-online-design.md`

## Global Constraints

- The contract is `src/shared/protocol.ts`. Do not change existing type shapes; additive changes only, and only if a task cannot be done without them (say so in the report).
- Hidden information: a `GameView` may contain a hidden card value only when the rules let that viewer see it (own drawn card, own reveals). Everything else hidden is `null`.
- 2–4 players. Room code: 4 chars from `CODE_ALPHABET`.
- Free plan only: no paid Cloudflare features. Durable Objects use SQLite storage (already configured).
- No new runtime dependencies beyond `react`, `react-dom`. Dev deps already installed: vite, vitest, typescript, wrangler, cf, `@cloudflare/vite-plugin`, `@cloudflare/workers-types`.
- Phone-first layout; must be playable at 375px wide.
- Commands: `npm test`, `npm run typecheck`, `npm run build`, `npm run dev` (Vite dev server runs the Worker + DO locally).

## Review Focus

1. **Reconnect mid-turn** (refresh while holding a drawn card) → same seat, same drawn card still visible to them, turn continues. Owned by Task 2 test `reconnect restores seat and view`.
2. **View leaks** → other players' face-down cards, another player's drawn card, and other players' reveals are `null`/absent in every phase except roundEnd/gameEnd (all hands revealed via `lastRound`). Owned by Task 1 test `viewFor never leaks hidden cards`.
3. **Bad slot input** (out of range, duplicates, empty list, non-integers, slots referring to a shrunk hand) → `{ok:false}`, state unchanged. Owned by Task 1 test `rejects invalid slots`.
4. **Deck runs out during the Cabo countdown** → round ends at end of that turn; caller still scored with 0/+10 rule. Owned by Task 1 test `deck out after cabo still applies caller rule`.
5. **Host kicks the current player / host goes offline** → turn passes to next active seat; host passes to next connected player. Owned by Task 1 test `removePlayer of current seat advances turn` and Task 2 test `host migrates when host disconnects`.

---

### Task 1: Rules engine

**Files:**
- Modify: `src/game/engine.ts` (stub with exact signatures exists — implement the bodies; private helpers may be added in `src/game/`)
- Test: `src/game/engine.test.ts`

**Interfaces:**
- Consumes: types from `src/shared/protocol.ts`.
- Produces (already declared in the stub): `mulberry32`, `makeDeck(): Card[]`, `shuffle(cards, rng): Card[]`, `newGame(players, rng): GameState`, `applyAction(state, playerId, action): Result`, `nextRound(state, rng): GameState`, `removePlayer(state, playerId): GameState`, `viewFor(state, playerId): GameView`.

Rules are exactly the spec's "Rules" section. Key exactness points:
- Exchange (from draw or discard) with k ≥ 1 slots: all chosen cards equal → chosen cards go to discard (in slot order), drawn card goes to the lowest chosen index (faceUp = false if from deck, true if from discard), other chosen slots are removed. Not all equal → chosen cards become faceUp in place, drawn card is appended (faceUp false from deck / true from discard). k = 1 always matches.
- `takeDiscard` illegal if discard is empty. `discardDrawn` of 7–12 → `turn = {step:'power'}`; otherwise turn ends.
- Peek: own face-down slot. Spy: other active player's face-down slot. Swap: own slot ↔ other active player's slot, faceUp flags travel with the cards; illegal to target the Cabo caller's cards after Cabo. Reveal goes to `reveals` for the actor; all non-initial reveals are cleared at the next applied action.
- Initial peek: during phase 'peek' every active player sends `initialPeek` once; phase becomes 'turn' when all active players have peeked. The `initialPeek` action itself never clears reveals (so the last peeker still sees theirs); initial reveals are cleared by the first applied turn action.
- `GameState.events` is trimmed to the last 20 in state (it is persisted every action).
- Cabo: only at `step:'start'`, only if `caboBy === null`. After that each other active player gets exactly one turn; then round ends.
- Deck out: drawing the last card sets `deckOut`; round ends when that turn ends.
- Round end scoring per spec (Kamikaze = exactly 4 cards: two 12 + two 13 → 0, others 50, overrides Cabo rule; caller lowest-or-tied → 0 else +10; total exactly 100 and !resetUsed → 50, resetUsed = true). Left players score nothing and are not in results. Any total > 100 → phase 'gameEnd', `winners` = lowest total among active, tie → lower last-round score, still tied → all.
- Events: push a short plain-English `GameEvent` for every applied action ("Sam drew from the deck", "Alex spied on Sam's card", "Sam called Cabo!"), with `highlight` on positions involved. Keep last 20 in view.

- [ ] **Step 1: Write failing tests** in `src/game/engine.test.ts`, using `mulberry32(seed)` and hand-built states where needed. At minimum:
  - `makeDeck has 52 cards with counts 0×2, 1..12×4, 13×2`
  - `newGame deals 4 face-down cards each, 1 discard, deck 52-4n-1, phase peek`
  - `initialPeek reveals exactly 2 own cards to that player only; turns start when all peeked`
  - `draw then discardDrawn non-power ends turn`; `draw power card → power step; usePower peek/spy/swap; skipPower`
  - `power only from deck draw` (takeDiscard of a 9 gives no power step)
  - `exchange single slot`; `exchange matching pair shrinks hand by one`; `exchange mismatch flips chosen cards and appends drawn`
  - `takeDiscard card stays face up in hand`; `takeDiscard on empty discard rejected`
  - `cabo gives each other player one turn then ends round`; `cabo not allowed twice`; `swap cannot target caller after cabo`
  - `deck out ends round at end of turn`; `deck out after cabo still applies caller rule`
  - `scoring: caller lowest → 0; caller tied → 0; caller not lowest → sum+10; kamikaze; exactly 100 → 50 once; second 100 stays 100`
  - `game ends when a total > 100; winners lowest; tie → lower last round; still tied → shared`
  - `nextRound start seat = lowest last-round score, tie → first clockwise from previous start`
  - `rejects invalid slots` (out of range, duplicates, empty, non-integer) and `rejects actions out of turn / wrong step`
  - `removePlayer of current seat advances turn`; `removePlayer leaving <2 active ends game`; `removePlayer of cabo caller mid-countdown still ends round`; `removePlayer of last un-peeked player starts turns`; `removePlayer of startSeat player`
  - `last initial peeker still sees their reveals after phase becomes turn`
  - `unknown target player id / left player as target rejected`
  - `viewFor never leaks hidden cards` — for random seeded games played with random legal actions for 200 steps, assert every viewer's view has non-null `card` only for faceUp slots, own reveals, or own drawn card.
  - `applyAction never mutates input state` (deep-freeze input).
- [ ] **Step 2:** `npx vitest run src/game` → FAIL ("not implemented").
- [ ] **Step 3:** Implement engine.ts bodies.
- [ ] **Step 4:** `npx vitest run src/game` → PASS; `npm run typecheck` → clean.

### Task 2: Room server (Worker + Durable Object)

**Files:**
- Modify: `worker/index.ts` (route `GET /ws/:CODE` with `Upgrade: websocket` → `env.ROOM.getByName(code)`; validate code against `CODE_ALPHABET`/`CODE_LENGTH`; everything else 404 — assets are served before the worker except `/ws/*`)
- Create: `worker/room.ts` (class `Room extends DurableObject`, re-exported from `worker/index.ts`)
- Create: `worker/lobby.ts` — pure room logic so it's testable without workerd: `type RoomState = { code, hostId, players: {id,name,token,online}[], game: GameState|null, lastActive: number }`, `handleMessage(room: RoomState, connPlayerId: PlayerId | null, msg: ClientMsg, rng): { room: RoomState; reply?: ServerMsg; broadcast: boolean }` plus `roomViewFor(room, playerId): RoomView`.
- Test: `worker/lobby.test.ts`

**Interfaces:**
- Consumes: engine functions from Task 1 (`newGame`, `applyAction`, `nextRound`, `removePlayer`, `viewFor`), `ClientMsg`/`ServerMsg`/`RoomView` from protocol.
- Produces: WebSocket protocol exactly as `ClientMsg`/`ServerMsg` in protocol.ts, at `/ws/:CODE`.

Behavior:
- Use the WebSocket Hibernation API (`ctx.acceptWebSocket`, `webSocketMessage`, `webSocketClose`); store player id on the socket with `serializeAttachment`.
- `hello`: names trimmed, 1–16 chars else `badName`. `create:true` on a room with players → `taken`; `create` falsy on an empty room → `notFound`. Valid `token` → resume that seat (online = true), even after game start; an unknown token is treated as a fresh join. New player after start → `started`; 5th player → `full`. First player is host. Reply `welcome {token, playerId}` (token = `crypto.randomUUID()`), then broadcast `room`.
- Host-only messages (`start`, `nextRound`, `playAgain`, `kick`) from non-host → `notHost`. `kick` only for offline players; in lobby it removes the seat, in game calls `removePlayer`.
- `action` → `applyAction`; on `{ok:false}` reply `error illegal` with the engine message.
- On close: mark offline; if host, host = next online player in seat order (if any). Offline players keep their seat in the lobby too (a host refreshing must not empty the room); host can kick them.
- Every change: persist `RoomState` with `ctx.storage.put('room', state)`, then send each connected socket its own `{type:'room', room: roomViewFor(room, id)}`. Load from storage in constructor with `ctx.blockConcurrencyWhile`.
- Cleanup: `ctx.storage.setAlarm(now + 24h)` on activity; `alarm()` deletes all storage if no sockets are connected and inactive ≥ 24h.

- Already proven: `npm run dev` + `env.ROOM.getByName(code).fetch(req)` + `ctx.acceptWebSocket` echo works (current `worker/index.ts`).
- [ ] **Step 1:** Failing tests in `worker/lobby.test.ts`: `create claims empty room`, `create on taken room errors`, `join unknown room → notFound`, `bad names rejected`, `5th player → full`, `join after start → started`, `reconnect restores seat and view` (token resume mid-turn keeps drawn card visible), `non-host start → notHost`, `start needs 2–4`, `host migrates when host disconnects`, `kick online player rejected`, `illegal action → error illegal`, `roomViewFor hides others' tokens` (tokens never appear in RoomView), `malformed input → badMessage, never throws` (non-JSON, unknown type, missing action, wrong field types — `room.ts` parses JSON and validates shape before calling `handleMessage`).
- [ ] **Step 2:** `npx vitest run worker` → FAIL.
- [ ] **Step 3:** Implement `worker/lobby.ts`, `worker/room.ts`, `worker/index.ts`.
- [ ] **Step 4:** `npx vitest run worker` PASS; `npm run typecheck` clean; `npm run dev`, then a quick Node WebSocket script (Node 24 has global `WebSocket`) connects two clients to `/ws/TEST`, creates, joins, starts, and receives personalized `room` messages.

### Task 3: Client app

**Files (all under `src/client/`):**
- `main.tsx` (mount + routing by `location.pathname`: `/` → Home, `/r/:CODE` → RoomScreen)
- `useRoom.ts` — hook: `useRoom(code: string, opts: { name: string; create: boolean }) → { room: RoomView | null; error: { code: ErrorCode; message: string } | null; send(msg: ClientMsg): void; status: 'connecting'|'open'|'closed' }`. Connects to `${ws|wss}://${location.host}/ws/${code}`, sends `hello` with token from `localStorage['cabo:token:'+code]`, stores token from `welcome`, auto-reconnects with backoff.
- After `welcome` on a create, strip `?create=1` with `history.replaceState`; the share link is always `/r/CODE`.
- `Home.tsx` — name input (remembered in localStorage), "Create room" (generates code from `CODE_ALPHABET`, navigates to `/r/CODE?create=1`; on `taken` error regenerates), "Join" with code input. Short 3-line pitch of the game.
- `Lobby.tsx` — share link + copy button, code in big letters, player list with host badge, Start (host only, enabled at 2–4).
- `Table.tsx` — the game table per spec layout; `Card.tsx`; `PromptBar.tsx` (always says what's happening / what you can do); `HowToPlay.tsx` (modal, openable anytime); `RoundEnd.tsx` (all hands + score notes + totals; host "Next round"); `GameEnd.tsx` (winner(s), final scores, host "Play again").
- `styles.css` — single stylesheet.
- `fixtures.ts` — sample `RoomView`s for every phase/step, used by a dev-only gallery at `/dev` to style screens without a server.

Interaction model (decided):
- Turn start: buttons "Draw", "Call Cabo"; tapping the discard pile enters "take discard" mode.
- Choosing slots for exchange/takeDiscard: tap own cards to toggle selection, then "Swap in" confirm button; selection of 2+ shows "Must all match — if not, they're flipped and you keep the new card too."
- Drawn card shown large with its power explained in plain words; buttons "Discard" (/"Discard & use power") and "Swap into my hand".
- Power step: prompt tells what to tap; "Skip" button. Swap: tap own card then opponent card.
- Reveals (initial peek, peek, spy) show the card face for 4 s or until "Got it", cached client-side because the server clears non-initial reveals on the next action.
- Highlights from the newest event briefly pulse the involved card positions.
- Only legal actions are clickable. Opponents offline show a grey dot; host sees "Remove" on offline players.
- Visual direction: warm card-table look; real card faces with large numbers and power icon/label for 7–12; accessible contrast, focus styles, buttons ≥ 44px.

- [ ] **Step 1:** Build fixtures + `/dev` gallery first, then every screen against fixtures.
- [ ] **Step 2:** `npm run typecheck` clean; `npm run build` succeeds.
- [ ] **Step 3:** Screenshot each fixture at 375px and 1280px with Playwright; fix anything broken.

### Task 4: Integration, end-to-end, docs

**Files:**
- Create: `e2e/playthrough.mjs` — Playwright (via the session's Playwright tooling or `npx playwright`) script: starts from a running `npm run dev`, opens 3 browser contexts, creates a room, joins 2 players, starts, plays legal moves until a round ends via Cabo, checks round-end screen, refreshes one player mid-turn and checks they resume.
- Modify: `README.md` — what it is, how to play locally (`npm i`, `npm run dev`), how to deploy free (`npx cf login` / `npm run deploy`), rules summary link to HowToPlay.

- [ ] **Step 1:** Run all tests, typecheck, build.
- [ ] **Step 2:** Run playthrough; fix integration bugs at the root (engine, server, or client).
- [ ] **Step 3:** Commit.

### Task 5: Review

Independent reviewers (rules vs spec, hidden-info/security, UX on phone), then fix confirmed findings and re-run Task 4 checks.

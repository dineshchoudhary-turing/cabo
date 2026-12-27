# Cabo Online — Design

## Intent

An online version of the card game Cabo that friends can play together in the browser. One person creates a room and shares a code or link; others join by typing a name. It must be easy for newcomers to learn while playing, and free (or nearly free) to host.

## Goals

- Play a full game of official Cabo (2nd edition rules, below) with 2–4 people online.
- Join in seconds: no accounts, no install. Name + room code/link.
- Teach as you play: the screen always says whose turn it is and what you can do right now.
- Hidden information stays hidden: a player's browser never receives cards they aren't allowed to see.
- Free hosting on Cloudflare's free plan.

## Non-goals (for now)

- Public matchmaking / lobby browser, accounts, friends lists, chat.
- AI/bot players, spectators, game history, leaderboards.
- Native mobile apps (the web page must work on phones, though).
- Rule variants (2010 rules, Expert, Silver).

## Anti-goals

- Any design where a player can see hidden cards via dev tools.
- A rules engine that lets an illegal move through (game logic lives on the server only).
- A setup a newcomer can't figure out without reading a manual.

## Constraints

- Cost: Cloudflare free plan (Workers + Durable Objects + static assets).
- 2–4 players per room.

## Approaches considered

1. **Node server + Socket.IO + React, hosted on Render/Fly.** Simplest mental model, but free hosting sleeps after idle (≈1 min cold start) or isn't free.
2. **Cloudflare Workers + one Durable Object per room. — CHOSEN.** Free plan covers it, no sleep/cold-start problem worth noticing, a room is naturally one object holding its state. Tradeoff: Cloudflare lock-in; local dev via `wrangler dev`.
3. **Firebase/Supabase realtime DB with logic in the browser.** Rejected: every client would receive all hidden cards.

User picked the cheapest/free option → approach 2.

## Rules (decided with the user)

Official 2nd edition (Bezier Games, 2019), with two calls marked.

**Deck:** a standard 52-card deck. Values: Ace = 1, 2–10 face value, Jack = 11, Queen = 12, red King = 0, black King = 13 (so: two 0s, four each of 1–12, two 13s). All rules below use these values.
Powers: 7–8 **Peek** (look at one of your own cards), 9–10 **Spy** (look at one card of another player), 11–12 **Swap** (exchange one of your cards with one of another player's, unseen; neither card is revealed).

**Setup (each round):** shuffle; deal 4 face-down cards to each player in a row; flip top of deck to start the discard pile. Each player privately looks at 2 of their own cards of their choice, once — all players do this at the same time in a short "peek" phase; turns start when everyone has peeked. First round's start player is random; later rounds, the player with the lowest score in the previous round starts (tie → the tied player who comes first clockwise from the previous start player).

**Turn — exactly one of:**
1. **Draw from deck** (only you see it), then either:
   - a. **Discard it** face up. If it's 7–12, you may use its power (optional).
   - b. **Exchange** it for one or more of your cards. All chosen cards must have the same value. If they match: they go to the discard pile face up, the drawn card takes one of their slots face down, the other slots are removed (hand shrinks). If they don't match: the chosen cards are flipped face up and stay in your hand, and the drawn card is added to your hand face down. *(Our call: no extra penalty cards.)*
2. **Take top discard** and exchange it for one or more of your cards (same matching rule as 1b). The taken card sits in your hand **face up** for the rest of the round.
3. **Call Cabo** (instead of drawing). Each other player gets one more turn, then the round ends. Cabo can't be called if someone already called it this round.

Powers work only when the card was drawn from the deck and immediately discarded.

**After Cabo is called**, the caller's cards are locked: nobody can Swap with them *(our call — matches the common reading of the official rules)*.

**Round ends** after the Cabo extra turns, or when the deck runs out *(our call: the round ends at the end of the turn in which the last deck card was drawn; if Cabo had been called, the caller's 0 / +10 rule still applies)*. All cards are revealed.

**Visibility details** *(our calls)*: cards stay face up or face down as they were when moved by a Swap. Everyone sees *which* card position was peeked, spied on, or swapped (highlighted briefly), never the value. Final total tie after the last-round tiebreak → shared win.

**Scoring:**
- Round score = sum of your cards.
- Cabo caller: if their sum is the lowest (ties count), they score 0; otherwise sum + 10.
- **Kamikaze:** a hand of exactly two 12s and two 13s (two Queens and two black Kings, and nothing else) scores 0 and every other player scores 50 for the round (overrides the Cabo rule for that round).
- Running total across rounds. If a total lands on exactly 100, it resets to 50 — once per player per game.
- Game ends when any total is over 100. Lowest total wins; tie → lower score in the last round.

## How it's built

**Stack:** TypeScript everywhere. One Cloudflare Worker serves the static web app and routes `/room/:code` WebSockets to a Durable Object named by the room code. Client: Vite + React (builder may choose lighter if preferred).

**Server-authoritative.** The Durable Object holds the full game state and runs a pure rules module (`applyAction(state, playerId, action) → state | error`). After every change it sends each player a *personalized view*: their own visible info, counts/face-up cards for others, and only the hidden cards that player is currently allowed to see (e.g. the card they just drew, the card they just peeked at). Clients send intents only.

**Rules module is pure and unit-tested** — no I/O, deterministic given a seeded shuffle. This is where most of the tests go.

**Rooms:**
- Create room → random 4-letter code (no ambiguous letters), creator is host. Share link `/r/CODE`.
- Join with a name. Max 4 players. Joining after the game started is refused.
- Host clicks Start when 2–4 players are present.
- Identity: on join the server issues a random player token stored in `localStorage`; reconnecting with it (refresh, flaky phone network) restores your seat. No accounts.
- Disconnected players keep their seat and are shown as offline; the game waits for them. No turn timer.
- If the host goes offline, host passes to the next connected player in seat order.
- Host can remove an offline player *(our call — avoids a stuck room)*: their cards are set aside (not put on the discard pile), they're skipped in turn order (including any extra turn owed after Cabo), and they stay on the scoreboard marked "left". If fewer than 2 players remain, the game ends and the lowest remaining total wins.
- Between rounds, the host clicks "Next round". After the game, the host can click "Play again" (same room, scores reset).
- Empty rooms are dropped from storage after a period of inactivity (Durable Object alarm).
- State is persisted in Durable Object storage so a Worker restart doesn't lose games.

**Teaching UI (the "easy to learn" part):**
- A one-line prompt always says what's happening: "Your turn — draw from the deck, take the discard, or call Cabo", "Alex is choosing…".
- Only legal actions are clickable; everything else is disabled.
- Power cards show their power in plain words when drawn ("Spy: look at one opponent's card").
- No "remembered card" hints: memory is part of the game. A peeked card is shown for a few seconds (or until dismissed), then hidden again. Face-up cards are visible to all.
- A short "How to play" panel, openable anytime.
- Round-end screen reveals all hands, explains each score line (e.g. "+10 Cabo penalty", "Kamikaze!", "100 → 50 reset").

**Layout (phone-first):** your row of cards at the bottom, opponents' rows above, deck + discard in the middle, prompt bar on top, scoreboard toggle.

```
┌──────────────────────────────┐
│ Your turn: draw or call Cabo │
│  Sam  [■][■][5][■]   12 pts  │
│  Alex [■][■][■]       40 pts │
│       [DECK]  [ 9 ]          │
│ You   [■][■][■][■]    23 pts │
│      [ Call Cabo ]           │
└──────────────────────────────┘
```

## Left to the builder

- Message shapes, state structure, component breakdown, styling.
- Exact inactivity timeout for room cleanup.
- Light animations, if cheap.
- Test tooling choice (e.g. Vitest).

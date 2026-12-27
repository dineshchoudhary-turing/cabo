# Cabo Online: design spec ("Paper")

Binding for every client change. If a screen needs something this file doesn't allow, change this file first.

## Why this direction

The user asked for "VERY minimalistic" and called the Salon look AI slop. Three directions were mocked (Paper, Felt, Ink; see `/tmp/cabo-min/`). **Paper** wins, with a few ideas grafted from the others:

- **Paper's base.** Ink on warm paper, one sans typeface, no effects. The white traditional card faces sit naturally on paper, and they are the only colour on screen.
- **Card back.** The back comes from the critic, not from Paper's hatching. It is a flat warm-grey panel inside the same white, black-edged stock as the faces. Sixteen hatched backs were the loudest thing on Paper's screens.
- **From Felt:** each player's running total is shown as a bare muted number after the name. Someone near 100 matters.
- **From the critic:** the action vocabulary `Draw | Take 9♦ | Cabo`, `Keep / Use Swap`, `Replace / Cancel`, and `Skip`; showing targets by dimming everything else; and no reveal sentence.
- **From Ink:** all instruction lives in one place, next to the buttons.

Felt was rejected because it is still a casino theme, in a flatter form: green field and coral buttons. Ink was rejected because white faces on near-black glare, and its green "your move" line is a second colour system.

There is no accent colour. "Your turn" is carried by three things: the title, the ink dot before the current player's name, and the solid ink primary button, which only appears when you can act.

Proof that the layout fits:

| Screenshot | What it shows |
|---|---|
| `/tmp/cabo-min/director/m-worst.png` | Worst case at 375×812: Cabo called, two 6-card hands, power line and two buttons. It does not scroll. |
| `/tmp/cabo-min/director/m-swap.png` | Swap step 2, with dimming. |
| `/tmp/cabo-min/director/d-worst.png` | Desktop at 1280×800 with 4 players. Your hand is above the fold. |

Mock source: `/tmp/cabo-min/director/mock.css`.

> **Transition note.** `base.css` is already rewritten to this spec. The screen stylesheets (`card.css`, `home.css`, `lobby.css`, `table.css`, `results.css`, `howtoplay.css`) still reference deleted Salon tokens, and they will look broken until their builders rewrite them. Nothing below is optional.

---

## 1. Tokens (all in `src/client/base.css` `:root`)

### Colour (five, plus the card art)

| Token | Hex | Use | Contrast on `--paper` |
|---|---|---|---|
| `--paper` | `#F4F1EA` | page background, text on the primary button | n/a |
| `--ink` | `#1C1B18` | text, primary button fill, secondary button border, focus ring, selection bar, current-player dot | 15.3:1 |
| `--ink-2` | `#6B675F` | secondary text: meta, other players' names, scores, captions, card-back panel, last-move outline | 5.0:1 |
| `--rule` | `#D9D4C9` | hairlines, the disabled-button border and the empty-pile outline. Never use it for text. | n/a |
| `--card` | `#FFFFFF` | card stock (inside back.svg only) | n/a |

- There is no accent, error, success, brass, red or green UI colour.
- "Unavailable" is shown as `opacity: .3` (`--dim`), never as a new colour.

Update `index.html` `<meta name="theme-color">` from `#0f3029` to `#F4F1EA`. `base.css` doesn't own that file, so a builder must do it.

### Type

- **Font:** `--font: 'Figtree Variable', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif`. Bodoni is gone, and its import has been removed from `main.tsx`. Do not add any other face.
- **Weights:** 400 and 600 only. Do not use 700, italics, uppercase labels or letter-spaced labels.
- **Numbers:** scores, totals and counts use `font-variant-numeric: tabular-nums`, via the `.num` class.

| Token | Size / line height | Use |
|---|---|---|
| `--fs-xl` | 28/34, weight 600, letter-spacing −0.01em | one screen title: Home "Cabo", the round-end and game-end titles, the desktop prompt title, the lobby code (see below) |
| `--fs-lg` | 20/28, weight 600 | the prompt title on mobile, and modal section headings |
| `--fs-base` | 16/24 | body, names, buttons, inputs |
| `--fs-sm` | 13/18 | meta text: the top bar, the event line, captions, the scores after names, table headers |

A screen uses at most three of these sizes. The lobby code is the one exception: it is 56/56, weight 600, tracking 0.08em, `tabular-nums`, set inline in `lobby.css`, because people read it aloud.

### Spacing, shape, motion

- **Spacing:** `--s1 4` · `--s2 8` · `--s3 12` · `--s4 16` · `--s5 24` · `--s6 32` · `--s7 48`.
- **Page margin:** 24px on mobile, 32px on desktop.
- **Radius:** a single UI radius, `--r: 4px`, used on buttons only.
  - Inputs have no box: just a 1px ink underline.
  - Cards keep the corner baked into their art (rx 12 of 240, ≈5% of width). Set `border-radius: calc(var(--w) * .05)` only so the focus outline follows the corner.
- **Shadows: none.** Do not use `box-shadow` for depth or `text-shadow` anywhere, and do not use gradients, `backdrop-filter`, blur, glow, noise or `mix-blend-mode`. The only allowed `box-shadow` is the 1px inset underline on an input, which is a line, not depth.
- **Hairlines:** `border: var(--line)`, where `--line` is the shorthand `1px solid var(--rule)`. There is no `--hair` token any more. Use hairlines only:
  - above the mobile action dock;
  - between rows of results and score tables;
  - under the table header row.
- **Tap targets:** `--tap: 44px`. Every interactive element is at least 44×44. Main buttons are 48px tall (`--btn-h: 48px`).
  - Cards are the exception that needs a rule. On mobile, a hand of **6 or more** cards spans both ledger columns (`grid-column: 1 / -1`), with the name cell on its own line above it.
  - The full 327px width then keeps every card at least 48px wide.
  - Hands of 5 or fewer stay in the cards column, where a card is at least 44px wide.
  - Hands of 7+ (mismatch only) may go to about 38px wide; height stays at least 53px. Accepted, rows still never wrap.
- **Motion:**
  - 150ms ease for transforms and opacity only.
  - No looping animation except the connection spinner.
  - With `prefers-reduced-motion: reduce`, everything snaps (handled globally in `base.css`).
- **Dim:** `--dim: .3`.
- **Other tokens in `base.css`:** `--btn-h: 48px`; `--line: 1px solid var(--rule)` (a full border shorthand); `--muted`, an alias of `--ink-2`.

---

## 2. Components

### Buttons (`base.css`)

| Class | Look | Use |
|---|---|---|
| `.btn .btn-primary` | Solid `--ink` fill, `--paper` text, weight 600, 48px tall | At most **one** per screen. It is the expected next step. |
| `.btn .btn-secondary` | 1px `--ink` border, transparent fill, ink text, 48px | Every other real action. |
| `.btn .btn-text` | No border or fill. Ink text, underlined, offset 3px. 44px tall, 16px text. | Inline/tertiary actions: Rules, Scores, Leave, Remove. Pair with `.meta` for the 13px version in the top bar. |
| `.btn-block` | Full width | Modifier for any of the above. |

- `:disabled` gives a `--rule` border, transparent fill, `--ink-2` text and no fill on the primary. Use it sparingly: prefer hiding an action that is impossible, and disable only a button whose condition the user is about to meet (for example, Start with fewer than 2 players).
- Do not use icon buttons, except the modal close (✕), which is a `.btn-text` with `aria-label="Close"`.
- Deleted: `.btn-ghost` (use `.btn-text`) and `.btn-sm` (all buttons are already the compact size).

### Input (`.input`, plus a `<label>` above it)

- **Field:** 44px tall, no box, a 1px ink underline. On focus the underline becomes 2px, done as `box-shadow: inset 0 -2px 0 var(--ink)`.
- **Text:** 16px. Never smaller, or iOS will zoom.
- **Label:** a real `<label>`, 13px `--ink-2`, 4px above the field.
- **Placeholder:** `--ink-2`, only where it shows a format ("ABCD").
- **Room code input:** `tabular-nums`, `letter-spacing: .08em`, uppercase.

### Card (`Card.tsx`, `card.css`)

The art is `/cards/{code}.svg` and the back is `/cards/back.svg`. Width comes from `--w`; height comes from `aspect-ratio: 5/7`.

**New `back.svg`.** Replace the oxblood lattice with exactly this:

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="-120 -168 240 336"><rect x="-119.5" y="-167.5" width="239" height="335" rx="12" fill="#fff" stroke="#000"/><rect x="-104" y="-152" width="208" height="304" rx="4" fill="#6B675F"/></svg>
```

This is the same stock, edge and corner as the faces, with a flat `--ink-2` panel. There is no monogram, pattern or second colour. Candidates are compared in `/tmp/cabo-min/director/backs.png`.

**Sizes.** The prop names stay the same.

| Use | Prop | Mobile `--w` | Desktop (≥900px) `--w` |
|---|---|---|---|
| Opponent hand, results hands, rules examples | `sm` | 44 | 60 |
| Deck, discard | `md` | 52 | 72 |
| Your drawn card | `lg` | 68 | 96 |
| Your hand | `hand`, a new size or a table-scoped override | 56 | 88 |

**Rows never wrap.**
- The hand container sets `--n` to its card count.
- Each card is `--w: min(<size>, calc((100% - (var(--n) - 1) * gap) / var(--n)))`, on **both** mobile and desktop. Desktop keeps the `min()` and changes only the size.
- Every grid track that holds cards is `minmax(0, 1fr)`, never a bare `1fr`, so a long hand shrinks instead of widening the page.
- Gaps: 6px for opponents, 8px for your hand on mobile, 12px for your hand on desktop.

**States.** They are visually distinct from each other and from focus.

| State | Rule |
|---|---|
| Face-down | `back.svg`. |
| Face-up | The art, with no tag, pill or caption under it. Delete `.card-tag*` and `tagOf()`. The accessible name is the card name only ("J♣"). The power goes in the prompt (below), never on a card. |
| Tappable | Looks exactly like a normal card. While choosing a target, **every non-target card on the table gets `opacity: var(--dim)`**: opponents, piles, your hand and locked cards. Targets stay at full strength. Delete the outline rings on `button.card`. On hover (hover devices only): `translateY(-2px)`, no shadow. |
| Selected | `translateY(-8px)` plus a 2px `--ink` bar 6px below the card (`::after`, full card width), and `aria-pressed="true"`. Do not add an outline or glow. |
| Locked (the Cabo caller's cards during Swap) | The same as a non-target: `opacity: var(--dim)`, not a button. |
| Disabled | Same as locked. `.is-disabled` is `opacity: var(--dim)` with no filter. |
| Last move / revealed (`.is-highlighted`) | A 2px `--ink-2` outline, offset 3px, following the card corner. It holds for 1s, then fades to transparent over 1.5s (`@keyframes card-last`, outline-color only). With reduced motion it is a static outline. Peeked and spied cards show face up with this outline for the 4s reveal window, then turn back. |
| Focus (`:focus-visible`) | A 2px `--ink` outline, offset 2px. Darker than the last-move outline, and only visible with the keyboard. |
| Empty deck or discard | A same-size box with a `1px solid var(--rule)` border and the card radius, `role="img"`, `aria-label="Deck, empty"`. |

### Prompt and action dock (`PromptBar.tsx`, `.table-dock`)

This is the single place on the table that says what is happening and what you can do.

**Structure:** title, then an optional detail line, then buttons. In code that is `<h2 class="prompt-title">`, `<p class="prompt-text">` and `.table-actions`.

| | Mobile (<900px) | Desktop (≥900px) |
|---|---|---|
| Position | `position: sticky; bottom: 0`, `--paper` background, 1px `--rule` top border, padding 12px top, 16px plus the safe area at the bottom | Static, at the top of the left column, no border |
| Title | `--fs-lg` (20/28, 600) | `--fs-xl` (28) |
| Detail | `--fs-base`, `--ink-2` | same |
| Buttons | One row with equal columns (`grid-auto-flow: column; grid-auto-columns: 1fr`), 8px gap | Stacked full width, 8px gap |

- The detail line is one sentence at most, and it is shown only when the copy table below provides one.
- **The `hint` field is deleted.**
- **The drawn card's power is explained exactly once: as the detail line** under "You drew J♣". It sits directly above the button that triggers it. The card itself gets no caption.
- `aria-live="polite"` goes on the title and detail wrapper.

### Top bar (`.table-bar`)

- One 44px row, 13px `--ink-2`.
- Left: `Round 2`.
- Right: two `.btn-text .meta` buttons, `Scores` and `Rules`.
- It replaces the `.help-fab`, the bottom "Round / Scores" row and the `.banner`. While reconnecting, the left text becomes `Reconnecting…`, so the layout doesn't move.
- On Home, Lobby, Round end and Game end the top bar has only `Rules` on the right, and Home has none at all.

### Seat row (opponents and you)

A ledger layout: a two-column grid with names on the left (72px mobile, 104px desktop) and cards on the right. Rows are 16px apart on mobile and 24px on desktop.

**Name cell:**
- 16px `--ink-2`, then the total as a 13px `--ink-2` `.num` 6px after it ("Sam 41").
- Hide every total while all totals are 0.
- Your row reads "You 30".

**Current player:**
- The name is `--ink`, weight 600.
- An 8px `--ink` circle sits 6px before it, hanging into the left margin (`margin-left: -14px`) so names stay aligned.
- This dot means "whose turn" and nothing else.
- Do not add a box, badge or highlight around the seat.

**Status lines:** a 13px `--ink-2` second line under the name.
- `Cabo` for the caller, until the round ends.
- `offline` when disconnected (online players show nothing).
- `left` for a removed player. Their cards area is empty.

Do not show a "drew" card in an opponent's seat. The prompt says "Sam drew a card".

### Middle row (deck, discard, drawn)

- It sits in the cards column of the ledger, so the name cell is empty.
- Order: deck, then discard (8px gap), then your drawn card (16px mobile / 24px desktop gap). The drawn card is bottom-aligned with the deck and discard. The row is always as tall as the drawn card, so drawing doesn't move your hand.
- There are no labels.
- Show the deck count only when it is 5 or fewer, as a 13px `--ink-2` caption under the deck ("3 left").

### Event line

- One 13px `--ink-2` line, upright, set in the engine's text (the only change is "You" for my own actions, below).
- It is the first line of the prompt dock, above the title, on both breakpoints, so what happened sits next to what now.
- Hide it whenever `turn.step !== 'start'` (any player) or a local replace mode is active, because the prompt already covers a drawn card or a power in progress. It shows again once the turn passes, so the outcome of a replace ("You kept the drawn card and discarded 2 × 4") is still seen.
- An event whose `by` is me reads "You …" instead of my name (the engine only sets `by` when the text starts with the actor's name).
- Use the event's `by` field for that, never a match on the name prefix.

### Scores (in game)

`Scores` opens the native `<dialog class="modal">` with one table.

- **Layout:** rows are players and columns are `R1 … Rn` and `Total`.
  - Round cells are `--ink-2`, `.num`, right-aligned.
  - Total is `--ink`, weight 600.
  - Rows are separated by hairlines.
- **Rule footnote:** a 13px `--ink-2` line under the table: "Over 100 ends the game. Exactly 100 resets to 50, once."
- Delete the inline `.panel.table-scores`.

### Lobby list

A plain `<ul>` with no bullets, borders, dots or badges.
- Each row is 44px: the name in 16px ink, plus `(you)` in `--ink-2`.
- An offline player shows `offline` in `--ink-2`, and the host sees a `Remove` `.btn-text` at the right.
- There are no empty "Waiting for a player…" rows.

### Modal (`.modal` on a native `<dialog>`)

- **Surface:** `--paper` fill, 1px `--rule` border, `--r` radius, no shadow and no blur.
- **Size:** 24px padding, max width 560px, max height `100dvh - 24px`, scrolls inside.
- **Backdrop:** `::backdrop` is `rgb(28 27 24 / .4)`, flat.
- **Header:** the title on the left in `--fs-lg`, and a ✕ `.btn-text` (not underlined) on the right. It is sticky, so the ✕ stays put while a long dialog scrolls.

### Confirm

Keep the native `confirm()` for Cabo and Remove, because it costs no chrome and is accessible. Use these exact strings:

- Cabo: `Call Cabo? Everyone else gets one more turn. If your hand isn't the lowest, you get +10.`
- Remove: `Remove ${name}? Their turns will be skipped.`

### Toast and error (`.toast`)

- **Placement:** fixed, centred, max width 480px. It sits **at the top**: `top: calc(env(safe-area-inset-top) + 8px)`. It must never cover the dock or the next tap.
- **Look:** `--ink` fill, `--paper` 16px text, `--r` radius, no shadow, padding 4px 4px 4px 16px (the 44px ✕ sets the height), with a ✕ `.btn-text` (paper colour) on the right.
- **Behaviour:** "illegal" errors still auto-dismiss after 4s.

### Connection status

- **Before a room exists** (`.center-screen`): a 24px `--ink-2` spinner (1.5px ring with an ink arc) and one line, `Joining room…` or `Reconnecting…`. These are left-aligned at the page margin, top third.
- **In a room:** the top bar text becomes `Reconnecting…` (see Top bar). Delete `.banner` from the markup. The class stays in `base.css` only as an inline status-text style.
- **Fatal errors:** title `Can't join` in `--fs-xl`, one `--ink-2` line, and a `Back to start` `.btn-secondary`.

---

## 3. Screens

Every screen is left-aligned at the page margin. Nothing is centred on the page except the cards in their own rows. Every page lives in `main.screen`, which has a max width of 560px and 24px side padding (32px on desktop); the table is the one exception (§3.4).

### 3.1 Home (`Home.tsx`, `home.css`)

1. `Cabo` in `--fs-xl`, top left.
2. The `Name` label and input. There is no placeholder.
3. `New game`, a `.btn-primary .btn-block`.
4. A 32px gap. That gap is the only separator.
5. The `Code` label, then a row with the input (`placeholder="ABCD"`) and `Join` (`.btn-secondary`).
6. `Rules`, a `.btn-text`, 32px below.

On desktop the same column is used, at most 400px wide, in the top third. There are no decorative cards, tagline, divider or hint. Remove the `Card` import from `Home.tsx`.

When a share link is opened (`joinCode`), only the `Name` field and a `Join ABCD` primary button are shown.

### 3.2 Lobby (`Lobby.tsx`, `lobby.css`)

1. Top bar: `Rules` on the right only.
2. The code, 56px (see Type).
3. `Copy invite link`, a `.btn-secondary`. After copying it reads `Copied` for 2s. If the clipboard fails, show the URL as selectable 13px `--ink-2` text in its place.
4. A 32px gap, then the player list (see §2 Lobby list).
5. The action:
   - Host with fewer than 2 players: a disabled `.btn-primary .btn-block` reading `Waiting for players`.
   - Host with 2 or more: `Start game`.
   - Guest: a 16px `--ink-2` line, `Waiting for Maya`, not animated.

### 3.3 Peek phase (part of the table)

The layout is the same as the table.

- The prompt title is `Look at 2 of your cards` and the detail is `You only see them once.` There are no buttons.
- **The second tap reveals the cards** (it sends `initialPeek`). Delete the Peek button.
- Tapping a selected card again unselects it.
- Opponents, piles and the deck are dimmed until you have peeked.
- Afterwards, your two cards show face up with the last-move outline for 4s. The prompt becomes `Waiting for Alex and Priya`, or `Starting…` if nobody is left to peek.

### 3.4 Table (`Table.tsx`, `table.css`)

**Mobile (<900px):**
- A grid: `min-height: 100dvh; grid-template-rows: auto 1fr auto`, holding the top bar, the seats area and the dock.
- The seats area runs: opponents, the middle row, then your row. It aligns to the top. The event line is the first line of the prompt dock.
- The dock sits at the bottom.
- **The page must not scroll at 375×812 with 4 players and 6-card hands.** Delete `scrollIntoView`, the `myRow`/`theirRows` refs and `scroll-margin`.
- Your hand and the dock always stay on screen.

**Desktop (≥900px):**
- One centred container, `max-width: 1040px`, padding 0 32px, `height: 100dvh`.
- Grid: `grid-template-columns: 300px minmax(0, 1fr); column-gap: 96px; grid-template-rows: 64px 1fr`.
- The seats ledger is `grid-template-columns: 104px minmax(0, 1fr)`.
- The top bar spans both columns.
- The left column holds the prompt dock, whose first line is the event line.
- The right column holds the seats ledger. Opponents, piles and your hand run in one column with the same left edge.
- At 1280×800, with 4 players and 6-card hands, your hand ends at about y=680 (see `d-worst.png`).

**Who sits where:** opponents are listed in turn order starting after you, then the middle row, then you. Do not show the Cabo banner, the "You" heading, pile labels or the bottom info row.

### 3.5 Round end (`RoundEnd.tsx`, `results.css`)

- **Title:** `Round 3` in `--fs-xl`. If the deck ran out, add a detail line `The deck ran out`. There is no Cabo subtitle; the caller's row says it.
- **Table:** one table whose header row is `Player | Round | Total`, 13px `--ink-2` text with a hairline under it.

Each player row:

| Part | Rule |
|---|---|
| Name | Name, or `You`, in 16px. The caller gets ` called Cabo` in 13px `--ink-2` after the name. |
| Round score | `+7`: `--ink-2`, `.num`, right-aligned. |
| Total | `37`: `--ink`, weight 600, `.num`, right-aligned. |
| Hand | Under the name: the revealed hand at 44px at all widths, with a 4px gap. |
| Notes | Under the hand: the engine's `notes` joined with " · ", 13px `--ink-2`, shown only when there are any. Delete "Cards add up to N" and the "before → after" total. |

- Rows are separated by hairlines with 12px vertical padding.
- **Below the table:**
  - Host: `Next round`, a `.btn-primary .btn-block`.
  - Others: `Waiting for Maya`, a `--ink-2` line.
- Next round / Waiting sits in a sticky bottom dock, like the table's (12px top padding, hairline above), so the action is always on screen. 4 players take about 830px, so the table may scroll under it.

### 3.6 Game end (`GameEnd.tsx`)

**Title** (`--fs-xl`):
- `Sam wins`
- `You win`
- `Sam and Alex share the win`

**Detail** (one `--ink-2` line):
- `Alex went over 100`
- or `Not enough players left`

**Table:**
- One table. Rows are players sorted by total, with players who left last.
- Columns: `Player | R1 … Rn | Total`.
- The winner’s name is weight 600. You are shown as `Maya (you)`. A player who left gets ` left` in `--ink-2`.
- A total over 100 is shown plainly, with no colour. The detail line already says who went over.
- If any player used the reset, add a footnote: `Includes the one-time 100 → 50 reset.`

**Actions:**
- Host: `Play again`, a `.btn-primary .btn-block`. With too few players it is disabled and labelled `Waiting for players`, and `Copy invite link` (`.btn-secondary`) appears under it.
- Guest: `Waiting for Maya`.
- Everyone: a `Leave` `.btn-text`, which is a link to `/`.

**Keep the final round's hands.**
- `engine.ts` goes straight from the deciding round to `gameEnd` without a `roundEnd` screen, so this is the only place those hands appear.
- Put them between the primary action and Leave as a native `<details>`. The `<summary>` is styled as a `.btn-text` reading `Last round’s hands`, with no border and no CSS chevron (`list-style: none`).
- Inside it, render the round-end table (`RoundResults`).

### 3.7 How to play (`HowToPlay.tsx`, `howtoplay.css`)

- **Container:** the native dialog (§2 Modal), titled `Rules`.
- **Sections:** an `h3` in `--fs-base`, weight 600, ink, followed by plain paragraphs.
  - Ordered steps use the browser's default numbers, in `--ink-2`.
  - `base.css` zeroes list padding globally, so `howtoplay.css` must restore it with `padding-left: 1.25em` on its `ol`.
  - There is no brass, serif, marker styling or section dividers. Use 24px gaps between sections.
- **Example cards:** at `sm` size, with no pills.
- **King values:** stated in the text: "Red King = 0, black King = 13."
- **Powers:** a three-row definition list:
  - `7, 8 · Peek` Look at one of your cards.
  - `9, 10 · Spy` Look at one of another player's cards.
  - `J, Q · Swap` Trade one of your cards with another player's. Neither is shown.

---

## 4. Copy: exact strings

Use the typographic apostrophe (’) in the UI strings. Show cards with `cardName()` (for example `J♣`). Engine strings follow the copy rules too; change them in engine.ts and engine.test.ts together. Keep the prefixes `Everyone has looked`, `<name> peeked` and `<name> spied`, which `e2e/bots.mjs` checks.

### Prompt (`promptFor`): title / detail / buttons

| State | Title | Detail | Buttons (left → right; **bold** = primary) |
|---|---|---|---|
| removed (watching) | `You were removed` | `You can still watch.` | — |
| peek, not peeked | `Look at 2 of your cards` | `You only see them once.` | — (2nd tap reveals) |
| peek, done | `Waiting for Alex and Priya` / `Starting…` | — | — |
| their turn, start | `Sam’s turn` (`Sam’s last turn` after Cabo) | deck-out line if set | — |
| their turn, drawn | `Sam drew a card` | deck-out line if set | — |
| their turn, power | `Sam is peeking` / `Sam is spying` / `Sam is swapping` | — | — |
| current player offline | `Sam is offline` | — | host only: `Remove Sam` (secondary) |
| my turn, start | `Your turn` | — | **`Draw`** · `Take 9♦` · `Cabo` |
| my last turn, start | `Your last turn` | — | **`Draw`** · `Take 9♦` |
| … empty discard | (same) | — | drop `Take` |
| … deck empty, start | (same) | `Deck is empty. The round ends after this turn.` | (same) |
| drawn, J/Q with target | `You drew J♣` | `Swap: trade one of your cards with another player’s. Neither is shown.` | `Keep` · **`Use Swap`** |
| drawn, 7/8 with target | `You drew 7♥` | `Peek: look at one of your cards.` | `Keep` · **`Use Peek`** |
| drawn, 9/10 with target | `You drew 9♦` | `Spy: look at one of another player’s cards.` | `Keep` · **`Use Spy`** |
| drawn, power but no target | `You drew J♣` | `Worth 11. Its power can’t be used now.` | `Keep` · `Discard` |
| drawn, red King | `You drew K♥` | `Worth 0, the best card.` | `Keep` · `Discard` |
| drawn, black King | `You drew K♠` | `Worth 13, the worst card.` | `Keep` · `Discard` |
| drawn, other | `You drew 4♠` | `Worth 4.` | `Keep` · `Discard` |
| replacing (after Keep or Take) | `Tap the cards to replace` | `More than one only if they match.` | `Cancel` · **`Replace`** / **`Replace 2`** (disabled at 0 selected) |
| replacing, ≥2 selected with different values | (same) | `They don’t match: they’ll flip face up and you keep both.` | (same) |
| power: peek | `Peek: tap one of your cards` | — | `Skip` |
| power: spy | `Spy: tap another player’s card` | — | `Skip` |
| power: swap, none selected | `Swap: tap one of your cards` | `Then one of theirs. Neither is shown.` | `Skip` |
| power: swap, one selected | `Now tap theirs` | `Tap yours again to change it.` | `Skip` |
| power: no target | `Nothing to peek` / `spy on` / `swap with` | — | **`Skip`** |

- **Drawn card with no usable power:** `Keep` and `Discard` are both secondary, and there is no primary button. Keeping or discarding is a real choice, so the UI must not suggest one.
- **The deck-out detail** (`Deck is empty. The round ends after this turn.`) applies to every turn state, unless that state already has a detail line.
- **"Take 9♦" vs the discard pile:** tapping the discard pile does the same thing as `Take 9♦`, and tapping the deck does the same as `Draw`.
- **In replace mode** the selected discard pile is not shown as selected. The `Cancel` button exits.

### Other strings

| Where | String |
|---|---|
| Home | `Cabo` · `Name` · `New game` · `Code` · `Join` · `Rules` |
| Lobby | `Copy invite link` / `Copied` · `Start game` · `Waiting for players` · `Waiting for Maya` · `(you)` · `offline` · `Remove` |
| Top bar | `Round 2` · `Scores` · `Rules` · `Reconnecting…` |
| Seat status | `Cabo` · `offline` · `left` |
| Round end | `Round 3` · `The deck ran out` · `Player` `Round` `Total` · ` called Cabo` · `Next round` · `Waiting for Maya` |
| Game end | `Sam wins` · `You win` · `Sam and Alex share the win` · `Alex went over 100` · `Not enough players left` · `Play again` · `Leave` · `Last round’s hands` |
| Scores modal | `Scores` · `Over 100 ends the game. Exactly 100 resets to 50, once.` |
| Connection | `Joining room…` · `Reconnecting…` · `Can’t join` · `Back to start` |

### Copy rules

- No exclamation marks.
- No ellipsis, except in `Joining room…`, `Reconnecting…` and `Starting…`.
- No emoji.
- No "Tap X, then Y" sentence when the buttons already say it.
- No line that repeats a button or a visible card.

---

## 5. DELETE LIST

**Global:**
- `body::before` (felt gradient) and `body::after` (noise)
- all of `--brass*`, `--hair*`, `--ivory`, `--text`, `--oxblood`, `--panel`, `--scrim`, `--power-*`, `--zero`, `--thirteen`, `--online`, `--offline`, `--glow`, `--card-shadow`, `--font-display`, `--r-lg`
- the `@fontsource-variable/bodoni-moda` import (done)
- `.panel`
- `.display`
- `.badge`, `.badge-host`, `.badge-you`, `.badge-turn`, `.badge-cabo`
- `.dot`, `.dot-online`, `.dot-offline`
- `.help-fab` (and its button in `RoomScreen.tsx`), plus `.banner ~ .help-fab`
- `.btn-ghost`, `.btn-sm`
- the 54px button and input heights
- the oxblood toast bar
- modal blur and shadow
- every `text-shadow` and `linear-gradient`/`radial-gradient` in client CSS

**Card:**
- `.card-tag`, `.card-tag-*`
- `tagOf()`, plus `POWER_LABEL` use in pills
- the `--card-shadow` on `.card`
- the hover shadow
- `card-pulse` and `table-pulse`
- the glow on `.is-selected`
- the `filter` on `.is-disabled`
- the `button.card` outline ring
- the old `back.svg` lattice and "C" medallion

**Home:**
- `.home-fan` and its cards
- `.home-pitch`
- `.home-or` (and its `::before`/`::after`)
- `.home-hint` ("Enter a name to get started.")
- the Bodoni `.home-code` styles
- the "e.g. Maya" placeholder
- the "How to play" bordered button
- centred hero layout

**Lobby:**
- `.lobby-label` ("Room code")
- `.lobby-share` box and the raw URL
- `.lobby-tip` (both tips)
- `.lobby-players-head` ("Players", "4 / 4")
- `.lobby-empty` rows
- the `You`/`Host` badges
- online dots
- the `lobby-breathe` animation
- row borders

**Table:**
- `.prompt-hint` and the `hint` field
- `.prompt-reveal` and "Got it"
- the `useReveals().dismiss` UI
- `.table-cabo` banner
- `.table-seat.is-current` box and the name glow
- the `Turn` badge
- the `.table-their-drawn` "drew" card
- `.table-using` pill
- `.table-pile span` labels ("Deck · N", "Discard")
- the `You` heading (`seatHead` for me)
- the `N points` text (replaced by bare totals)
- `.table-info` bottom row
- the inline `.panel.table-scores` (moved to the modal)
- `.table-remove` in the seat (moved to the dock)
- the italic `.table-event`
- the `.table-warn` box (now a detail line)
- the `.table-dock` gradient
- `scrollIntoView`, `scroll-margin` and the `myRow`/`theirRows` refs
- the `Peek` confirm button
- the action labels `Swap into my hand`, `Swap in`, `Swap in N cards`, `Discard & use X`, `Back`, `Skip Peek/Spy/Swap` and `Call Cabo`

**Results:**
- `.panel.results-row` boxes
- `.results-score` Bodoni and the "points" span
- `.results-over b` chip
- "Round N is over" and "All cards revealed"
- "Cards add up to N"
- `totalBefore → totalAfter`
- the `Called Cabo`/`You` badges
- `.gameend-title` glow and `gameend-rise`
- `.gameend-player::before` numerals
- the `Winner`/`You` badges
- the "Game over" eyebrow
- the separate standings list (merged into the one table)
- "Points per round" caption and `tfoot` Total row
- the bordered `.gameend-last summary` and its CSS chevron (keep the disclosure itself as a text link; see §3.6)
- the `results-wait` breathing animation
- "Back home"

**Rules:**
- the brass Bodoni `h3`
- the brass `li::marker`
- pills on the example cards
- the em-dash-heavy copy (rewrite to the plain sentences in §3.7)

---

## 6. Shared class contract (`base.css`)

Builders use these and do not redefine them in screen CSS. Screen CSS keeps its own prefix (`home-*`, `lobby-*`, `table-*`, `results-*`, `gameend-*`, `howto-*`, `card*`) and uses tokens only. No hex values are allowed outside `base.css` and `back.svg`.

| Class | Meaning |
|---|---|
| `.screen` | page column: max 560px, 24px side padding (32 ≥900px), 24px top, 48px bottom |
| `.stack` / `.stack-sm` / `.stack-lg` | vertical flex, gap 16 / 8 / 32 |
| `.row` / `.row-wrap` | horizontal flex, centred cross-axis, gap 12 |
| `.center-screen` | status page (loading/fatal): left-aligned column in the top third, page margins |
| `.btn` + `.btn-primary` / `.btn-secondary` / `.btn-text`, `.btn-block` | §2 Buttons |
| `.input`, `label`, `.field` | §2 Input (`.field` = label + input stack, 4px gap) |
| `.title` | `--fs-xl` 600 title (also applied to `h1`) |
| `h2` | `--fs-lg` 600; `h3` = `--fs-base` 600 |
| `.meta` | 13/18 `--ink-2` |
| `.muted` | `--ink-2` colour only |
| `.num` | tabular numbers |
| `.dim` | `opacity: var(--dim)` |
| `.visually-hidden` | screen-reader only |
| `.data-table` | data table: full width, 13px `--ink-2` `th` header with hairline under, hairline between rows, `.num` right-aligned cells |
| `.modal` | dialog surface + `::backdrop` + `.modal-head` (title left, ✕ right) |
| `.toast` | top-anchored ink error bar |
| `.spinner` | 24px neutral spinner |
| `.banner` | kept only as "inline status text" (13px `--ink-2`); do not render it as a bar |
| `.dev-picker`, `.dev-sheet` | dev gallery only |

**Old → new token map** (for rewriting screen CSS):

| Old token(s) | New token |
|---|---|
| `--ivory`, `--text` | `--ink` |
| `--muted` | `--ink-2` (`--muted` is kept as an alias) |
| `--brass`, `--brass-hi` | `--ink` |
| `--hair`, `--hair-soft` | `--rule` for a colour; `var(--line)` for a whole `1px solid` border |
| `--oxblood` | `--ink` (no colour emphasis) |
| `--panel`, `--scrim` | `--paper` |
| `--font-display` | `--font` |
| `--fs-xs`, `--fs-md` | `--fs-sm` (13) or `--fs-base` (16); there is no 12 or 14 |
| `--fs-2xl`, `--fs-3xl`, `--fs-4xl` | `--fs-lg` / `--fs-xl` |
| `--r-lg` | `--r` |
| `--card-shadow`, `--glow`, `--power-*`, `--zero`, `--thirteen`, `--online`, `--offline` | delete the usage |

Spacing (`--s1`–`--s7`), `--r`, `--tap`, `--font`, `--fs-sm`, `--fs-base`, `--fs-lg` and `--fs-xl` keep their names. The values of `--fs-lg` and `--fs-xl` changed to 20 and 28. `--ink` keeps its name but now means the main text colour.

**Accessibility checklist** (every builder):
- tap targets of at least 44px
- `:focus-visible` is a 2px ink outline
- text contrast of at least 4.5:1 (only `--ink` and `--ink-2` are ever used for text)
- status is never shown by colour alone ("offline", "Cabo" and "left" are words)
- `aria-pressed` on selected cards
- `aria-live` on the prompt
- reduced motion removes the lift transitions and the fade

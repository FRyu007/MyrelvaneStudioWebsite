# Classic Block Puzzle — Design Specification

**Status:** Recommended canonical design baseline; design-only, not gameplay implementation or a record of individual user approval.

**Scope:** One self-contained Classic mode for VYRELM's existing `classic-block-puzzle` catalog entry. The catalog ID and metadata remain unchanged until gameplay is implemented and reviewed.

**Design principle:** Keep the rules deterministic, learnable, touch-friendly, and explicit. Balance tuning is deferred to playtesting.

## 1. Game overview

Classic Block Puzzle is a turn-based placement puzzle played on a 10 × 10 board. Place three geometric pieces in any order, completing rows and columns to clear them. There is no gravity: cleared cells remain empty and other pieces never shift. The run ends only when none of the unused pieces in the current tray can be placed.

There are no timers, lives, levels, currencies, rerolls, or random scoring bonuses. This is the first planned game, not a falling-block game. Gameplay, a game module, launcher route, game assets, and registry entry do not yet exist.

## 2. Canonical rules

| Rule | Baseline |
|---|---|
| Board | 10 columns × 10 rows; coordinates are `(row, column)` from `(0,0)` through `(9,9)`. |
| Gravity | None. Empty cells remain empty after a clear. |
| Tray | Exactly three distinct piece instances are available. They may be used in any order. |
| Piece pool | The 14 templates in §4; each appears once per shuffle-bag cycle. |
| Rotation | Unlimited, free 90-degree clockwise steps before placement. Equivalent orientations are deduplicated. |
| Mirroring | Not allowed. |
| Placement | Every piece cell must be in bounds and empty. Occupied cells cannot overlap. |
| After placement | A placed piece cannot be moved or removed. |
| Discard / reroll | Not allowed in Classic Mode. |
| Refill | Deal a new tray of three only after all three instances in the current tray have been consumed. |
| Clearing | Clear all full rows and columns detected on the same post-placement board snapshot. No cascades or gravity. |
| End condition | Game over only if no unused piece in the current tray has a legal placement. |

## 3. Turn and placement transaction

1. Select an unused piece and choose any permitted rotation. Selection and rotation do not change the board or score.
2. Preview the candidate placement. A candidate is valid only if every translated cell is in bounds and empty.
3. Before mutation, validate the entire request, including that the piece instance belongs to the active tray, is unused, and has an integer origin. A rejected request changes nothing: not the board, score, tray, best score, or turn state.
4. Apply every piece cell to a temporary post-placement board. Do not expose a partially written placement.
5. From that complete board, identify the full-row set and full-column set before clearing any cell.
6. Clear the union of cells covered by those sets simultaneously. A row/column intersection is mutated once; both lines still count toward scoring.
7. Add the placement points and line-clear bonus. Update the best score and persist it only if the resulting score exceeds the loaded best.
8. Mark exactly that piece instance consumed. Do not refill an individual slot.
9. If all three tray instances are consumed, generate a fresh three-piece tray before checking game over.
10. Check every unused piece in the active tray for a legal placement. Continue if at least one can fit; otherwise enter game over immediately.

Commit the accepted board, score, consumed-piece state, tray, best score, and game status as one logical state transition. Serialize placement input during the transaction and any optional clear presentation so the same piece cannot be committed twice.

## 4. Piece templates and rotation

Coordinates in this table are `(column, row)` offsets from each template's normalized top-left origin. Preserve these exact 14 connected templates; do not generate or remove geometry at runtime.

| Size band | Template | Occupied offsets |
|---|---|---|
| Small (1–3 cells) | Dot | `(0,0)` |
| Small | Domino | `(0,0)`, `(1,0)` |
| Small | Tri-line | `(0,0)`, `(1,0)`, `(2,0)` |
| Small | Tri-corner | `(0,0)`, `(0,1)`, `(1,1)` |
| Medium (4 cells) | I | `(0,0)`, `(1,0)`, `(2,0)`, `(3,0)` |
| Medium | O | `(0,0)`, `(1,0)`, `(0,1)`, `(1,1)` |
| Medium | T | `(0,0)`, `(1,0)`, `(2,0)`, `(1,1)` |
| Medium | J | `(0,0)`, `(1,0)`, `(1,1)`, `(1,2)` |
| Medium | L | `(0,0)`, `(0,1)`, `(0,2)`, `(1,2)` |
| Medium | S | `(1,0)`, `(2,0)`, `(0,1)`, `(1,1)` |
| Medium | Z | `(0,0)`, `(1,0)`, `(1,1)`, `(2,1)` |
| Large (5 cells) | X | `(1,0)`, `(0,1)`, `(1,1)`, `(2,1)`, `(1,2)` |
| Large | P | `(0,0)`, `(1,0)`, `(0,1)`, `(1,1)`, `(0,2)` |
| Large | U | `(0,0)`, `(2,0)`, `(0,1)`, `(1,1)`, `(2,1)` |

Templates are immutable. To rotate clockwise in board coordinates, transform each `(x,y)` to `(height - 1 - y, x)`, then translate the result so its minimum x and y are zero. Derive each distinct normalized orientation from the template; skip orientations with identical occupied-cell coordinates. Rotation never reflects a shape, consumes a turn, or changes the bag.

## 5. Deterministic seeded shuffle bag

Use one bag containing all 14 template IDs. For each bag cycle, initialize it with each ID exactly once and shuffle it using Fisher–Yates driven by a versioned 32-bit PRNG (Mulberry32 is the baseline). Draw sequentially from the shuffled order. When all 14 entries have been drawn, create and shuffle a new full bag using the continuing PRNG state. Do not use separate size-band bags or force a size mix in each tray.

A tray consists of the next three draws. Its contents and order are fixed until all three piece instances are consumed. A bag boundary may occur inside a tray; draws continue from the next shuffled cycle without special casing. A template can recur in the tray only if the prior bag cycle was exhausted before that draw.

Template IDs are stable slugs for the names in §4 (`dot`, `domino`, `tri-line`, `tri-corner`, `i`, `o`, `t`, `j`, `l`, `s`, `z`, `x`, `p`, `u`); §4 order is the initial unshuffled bag order. Define Mulberry32 exactly as follows:

```text
state = (state + 0x6D2B79F5) >>> 0
let t = state
t = Math.imul(t ^ (t >>> 15), t | 1)
t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
return (t ^ (t >>> 14)) >>> 0
```

The operators are JavaScript's 32-bit bitwise XOR, OR, unsigned right shift, and `Math.imul`. For Fisher–Yates, iterate `i` from 13 down through 1 and swap the item at `i` with `j`, where `j` is the next uniform integer in `[0,i]` from that PRNG. Let `range = i + 1`, `limit = floor(2^32 / range) * range`; draw unsigned values until one is less than `limit`, then set `j = value % range`. Continue the same PRNG state across bag refills; do not reseed each cycle.

The run state includes the initial seed, generator version, PRNG state, bag order, and draw index. Given the same seed, generator version, and ordered game actions, bag draws and the complete game state must be identical.

Production creates one run seed with `crypto.getRandomValues` when available. If it is unavailable, hash the UTF-8 bytes of `${Date.now()}:${counter}` with 32-bit FNV-1a (offset basis `0x811C9DC5`, prime `0x01000193`) to form the seed; `counter` increments for each run in the current page. This fallback is for run variation, not security. Randomness is used only to choose the initial seed, never to draw pieces or score. Do not call `Math.random`. Tests inject fixed seeds and assert exact reproducible sequences. Any future change to the PRNG or shuffle algorithm requires an explicit generator-version change.

## 6. Scoring

For one successful placement:

- Placement points are one point per occupied cell in the placed piece.
- Let `L` be the total number of full rows plus full columns found before clearing.
- The line-clear bonus is:

  `10 * L + 5 * L * (L - 1)`

- Total placement score is:

  `placedCellCount + lineClearBonus`

| Cleared lines `L` | Bonus |
|---:|---:|
| 1 | 10 |
| 2 | 30 |
| 3 | 60 |
| 4 | 100 |

A simultaneous row and column clear contributes two lines to `L`, even at their intersection. The intersection cell is cleared once in the board mutation, not twice. Count lines, not unique cleared cells. An action clearing zero lines earns only its placed-cell points.

Invalid placement, selection, rotation, pause, and restart award no points. No combo, streak, speed, shape-size, or hidden bonus applies. Keep score a non-negative safe integer; if a defensive maximum is needed, saturate at `Number.MAX_SAFE_INTEGER` rather than wrap.

## 7. Game-over detection

After every successful placement and after every tray refill, inspect every unused piece instance in the active tray. On new-game initialization, inspect the initial tray as well, even though the empty board should admit every template.

For each piece, enumerate every distinct permitted rotation and every in-bounds top-left origin. It has a legal placement if all its cells are in bounds and empty. Do not mutate state or consume a piece during this search.

Game over occurs only when **none** of the unused pieces has a legal placement. One unplaceable piece does not end the run while another unused piece can fit. When the tray has just been exhausted, deal its replacement first, then test the new tray. There is no separate “board full” heuristic; the legal-placement search is authoritative.

## 8. Responsive and visual design

Use the existing VYRELM Modern Playful Arcade identity: `#F5F6FA` page background, `#11172B` primary text and controls, and restrained `#8B75FF`, `#B9EB6B`, `#FF8C77`, and `#55C7DF` accents. Use system fonts, CSS, Canvas 2D, and semantic HTML only; no downloaded fonts, stock imagery, game engine, or icon package.

Support viewports down to **320 CSS pixels**:

- Constrain the square board to the available content width, for example `min(100%, 28rem)`. Use responsive CSS/container sizing, not a fixed desktop width. Never crop or horizontally scroll the board.
- Keep ten equal-width columns and square cells at every size. Use a single canvas surface and map pointer coordinates from its current bounding rectangle to logical board coordinates.
- Scale the canvas backing store to CSS size × `min(devicePixelRatio, 2)`; redraw from logical state on resize/orientation change without changing the board.
- Keep three distinguishable piece slots, explicit Rotate and Pause buttons, and score/best-score labels and values at least 14 CSS pixels. Action buttons and tray controls have at least 44 × 44 CSS-pixel targets; board input snaps to logical cells and gives a visible candidate preview.
- At narrow widths, stack controls and tray around the board rather than shrinking text illegibly or clipping content. Keep the page free of horizontal overflow.

Draw subtle cell boundaries, consistent gutters, and softly rounded occupied cells. Distinguish empty, occupied, selected, valid-preview, invalid-preview, and clearing states with shape/outline/pattern and text/icon feedback as well as color. Use visible focus states and accessible names. Announce placement results, score changes, line clears, pause, and game over through a restrained live region; do not announce pointer-move previews.

An optional line-clear presentation may briefly highlight lines for 100–160 ms, then clear the already-determined union. Lock input while presenting it. With reduced motion enabled, clear immediately; the resulting board and score must be identical.

## 9. Controls and input

### Touch and tablet

- Tap an available tray piece to select it; tap a board location to preview and place with that location as the normalized top-left origin.
- Support dragging a piece to the board as an alternative. Snap its preview to the nearest logical cell.
- Provide explicit, labeled Rotate, Pause, Resume, and Restart controls as applicable. Rotate and tray controls have at least 44 × 44 CSS-pixel targets.
- Show valid and invalid placement previews. Invalid placement leaves the piece available and gives a concise rejection reason.
- Use pointer events. Capture the pointer only during an active drag; release/cancel outside the board never places. Disable touch scrolling only on the active game gesture surface as needed; preserve page scrolling elsewhere.

### Mouse and keyboard

- Mouse users can click a piece then a board position, or drag and drop. Hover/move updates the preview; commit always revalidates the candidate.
- Keyboard controls: `1`, `2`, `3` select the corresponding available tray slot; arrow keys move the selected-piece preview one cell; `R` rotates clockwise; `Enter` or `Space` attempts placement; `Escape` cancels the current selection. Pause is available through its visible button and the host/session shell; Escape is not a second undocumented pause toggle.
- Provide a focusable board surface with an accessible name and concise instructions. Do not trap focus; preserve logical tab order and visible focus. Return focus to the game surface after dismissing an overlay when appropriate.

All input modes use the same selection, orientation, preview, placement validator, and state transaction. Do not make success or validity depend exclusively on color.

## 10. Run lifecycle, pause, and restart

### Ready and new run

Show the title, concise instructions, empty 10 × 10 board, score `0`, loaded best score, and three-piece tray. Do not accept placements before `start()` runs. The outer shell invokes `GameHost.start()` for the visible Start action.

### Playing and pause

Pause blocks all placement/rotation input without changing the board, tray, seed/PRNG state, score, or best score. Resume continues from that exact state. The outer shell owns `GameHost.pause()` and `GameHost.resume()` and owns the Pause/Resume controls. A host visibility pause uses the same paused presentation; automatic return resumes only a session the host itself paused for visibility.

The module implements `pause()`/`resume()` and responds to host lifecycle state. Do not add a separate pause framework or a second document visibility listener.

### Game over

Show “No available pieces fit,” final score, best score, a text label when a new best was achieved, and Play again. Render the result and call `context.lifecycle.complete()` to signal natural completion. This context method changes lifecycle state; it does not call the module's `complete()` hook. The shell delegates Play again to the host, reinitializes the completed session with a fresh seed, and starts it. No confirmation is required after game over.

### Restart

An empty board with no successful placement has made no meaningful gameplay progress: restart it immediately without confirmation. Any active run with at least one successful placement requires confirmation before discarding it, regardless of score (a placement can score zero only if future rules explicitly change, which this baseline does not allow). Restart after game over is immediate and does not prompt redundantly.

After confirmation, the shell ends the current host session, reinitializes with a fresh seed, and starts the new run. The module does not manage or replace the shared lifecycle contract.

### Existing runtime integration

The game remains design-only. When eventually implemented, it must load only through explicit `GameRegistry` dynamic loading after a player requests the game. `GameContext.lifecycle` exposes lifecycle state, completion, and subscriptions, but not host pause/resume methods. The launcher/session shell retains the `GameHost` and handles Start/Pause/Resume/Restart actions, including restart confirmation. Do not change shared infrastructure to fit this design.

The future `GameModule` uses `initialize(context)` for canvas, initial state, controls, storage read, and ready-screen drawing; `start()` enables input; `pause()`/`resume()` block and restore input; `complete()` handles host-driven `GameHost.end()` idempotently; and `dispose()` stops input and releases registered resources. Natural game over renders its result, then signals `context.lifecycle.complete()` without invoking the module's `complete()` hook itself.

## 11. Best score and storage

Persist only the best score. Use the existing `context.storage` scoped game-storage service; do not duplicate it or access `localStorage` directly.

- Use the `progress` area, key `best-score`, schema version `1`, and a non-negative safe integer value. The existing scoped service resolves this to the `game:classic-block-puzzle:progress` namespace.
- Read during initialization. Missing or malformed data uses `0`; surface any available warning through the existing storage warning/result mechanism.
- Write only when the current score exceeds the loaded best. Do not persist the live board, tray, seed, personal information, or cloud data.
- If storage is unavailable or a write fails/quota is exceeded, continue with an in-memory best for the current page/session and use the shared warning behavior. Never fail initialization or interrupt a run because of storage.
- Reset a saved best score by clearing the browser's VYRELM site data/storage. The first release has no in-game best-score reset control. A memory-only fallback is naturally lost when the page/session is recreated.
- Continue to use `context.settings` and `context.audio` for shared preferences/services; do not duplicate their persistence.

## 12. Technical model

- `Board`: fixed-length 100-cell `Uint8Array`; `0` empty and `1` occupied.
- `PieceTemplate`: immutable ID and normalized integer `(column,row)` offsets, plus its small/medium/large descriptive band.
- `PieceInstance`: unique run-local ID, template ID, current orientation, and available/consumed state. Derive oriented cells; never mutate template data.
- `Tray`: three distinct instances. Track consumption explicitly so stale events cannot place an instance twice.
- `RunState`: board, tray, score, best score, initial seed, PRNG state, bag order/draw index, and lifecycle-facing status. Preview is transient and never mutates the board.

Placement validation and game-over search are pure operations over a state snapshot. For a successful move, write into a temporary board, compute all completed lines before clearing, clear their union, calculate score, consume the piece, refill if required, and determine legal remaining placements before committing one new state. Revalidate at commit even if a preview was valid.

The line search inspects 10 rows and 10 columns of 10 cells. At most 100 board cells are mutated in one clear. A game-over scan checks at most three unused pieces × four rotations × 100 origins × five cells per candidate, before symmetric-orientation deduplication.

Render only on initialization, resize, selection/preview change, placement/clear, and state transition. Do not run a permanent animation loop. Register event listeners, `ResizeObserver`, and any short-lived clear timer with `context.resources`; use `context.signal` to stop asynchronous initialization when disposed.

## 13. Edge cases

- Origin is in bounds but an offset extends outside the board: reject without mutation.
- A late cell overlaps after earlier cells validated: reject the whole placement.
- Invalid fractional origin, stale instance, consumed instance, or instance outside the active tray: reject without mutation.
- A row and column complete together: record both before clearing; clear their cell union once and score both lines.
- A rotated bounding box changes width/height: normalize before preview, validation, and placement search.
- Symmetric rotations duplicate an orientation: enumerate it once.
- Two rapid inputs target the same piece: serialize the transaction and reject the second once consumed.
- One remaining tray piece cannot fit but another can: continue the run.
- The last tray piece is consumed: generate a full new tray before testing game over.
- No piece in the new tray fits: end immediately, retaining earned score/best.
- Pause arrives during a clear presentation: finish the already-committed transaction exactly once, then show pause.
- Restart occurs during initialization, clear presentation, or game over: shell ends/disposes the old host session before creating the new seed/run.
- Storage is blocked, malformed, or full: play continues using in-memory state and shared warnings.
- Reduced-motion setting is enabled: skip clear animation without changing transaction results.
- Pointer is canceled or released outside the board: do not place; leave the piece selected for tap/click placement.
- Resize or device rotation changes the canvas: redraw the same logical cells and keep board coordinates unchanged.

## 14. Testable acceptance criteria

| Area | Acceptance criterion |
|---|---|
| Board bounds | New run creates exactly 100 empty cells. Every legal origin and cell is within 10 × 10; any out-of-bounds offset rejects the entire move. |
| Piece geometry | The immutable catalog contains exactly the 14 listed IDs and exact offsets. Every template is connected, normalized, and has 1–5 occupied cells. |
| Rotation | One clockwise turn maps `(x,y)` to `(height - 1 - y,x)` and normalizes to origin zero. Four turns restore the original; no mirror can be produced; equivalent orientations appear once. |
| Placement atomicity | Invalid bounds, overlap, fractional origin, stale instance, or consumed instance leaves board, score, tray, and best unchanged. A valid placement writes every piece cell once and consumes only its instance. |
| Simultaneous clears | Row and column sets are found from the same complete post-placement board before any clearing; no second-pass/cascade line is created. |
| Intersection | A simultaneous row/column clear empties their shared cell once in board mutation and counts two completed lines for score. Test multiple intersections and multi-line sets. |
| Score | A 1-, 2-, 3-, and 4-line clear yields bonuses 10, 30, 60, and 100. Total equals placed-cell count plus bonus; invalid actions score zero. |
| Shuffle bag | Each bag cycle contains every one of the 14 IDs exactly once. Fixed seeds produce exact repeatable orders across bag refills. No `Math.random` is used for draws, tray order, or scoring. |
| Deterministic state | The same seed, generator version, and ordered actions produce identical board, tray, score, PRNG state, and next draw. |
| Tray flow | Tray starts with three unique instances; pieces can be consumed in any order; invalid attempts consume none; slots do not refill early; refill occurs only after all three are consumed. |
| Game-over search | Search all unused pieces, unique rotations, and board origins after each successful placement, refill, and initialization. One blocked piece does not end play if another fits. |
| High-score storage | Read/write uses scoped `progress`/`best-score` version 1 and accepts only non-negative safe integers. Persist only improvements; malformed/unavailable storage falls back to zero or session memory and does not stop play. Clearing site data resets the persistent best. |
| Small-screen layout | At 320 CSS px, computed page width does not exceed viewport; board is fully visible, square, and has ten equal columns; tray has three distinguishable slots; score/best are legible; Rotate/Pause and tray controls have ≥44px targets. |
| Responsive sizing | Resize/orientation changes alter canvas pixels but not logical board contents or coordinates. No horizontal board cropping occurs. |
| Touch input | Tap-select/tap-place and drag/drop use the same validator. Valid/invalid previews are visible and not color-only. Cancel/release outside never commits. |
| Mouse input | Click-select/click-place and drag/drop work; preview does not mutate state; commit revalidates. |
| Keyboard/accessibility | `1`–`3`, arrows, `R`, `Enter`/`Space`, and `Escape` follow §9. Controls have accessible names and visible focus; announcements do not fire on every pointer movement. |
| Pause/resume | Pause blocks input and preserves board, tray, seed/PRNG, score, and best exactly; resume restores the same run. Host visibility pause/resume remains authoritative. |
| Restart | Restart is immediate before any placement and after game over; after at least one successful placement it requires confirmation. Confirming creates a fresh seed/run; canceling preserves the current run. |
| Reduced motion | Reduced motion clears immediately; animated and immediate paths yield identical board and score. |
| Lifecycle/resource safety | Natural game over signals lifecycle completion once; host-driven completion/dispose is idempotent; all listeners, observers, and timers are released through the existing resource scope. |
| Scope guard | Design work adds no game module, registry entry, route, asset, dependency, infrastructure change, or catalog metadata change. |

## 15. Deferred tuning and features

Defer balance tuning to playtesting: seed quality and perceived variety, piece difficulty distribution across bag cycles, early-game solvability, scoring feel, preview size/placement, clear-animation duration, board/cell spacing, and whether the score pace is satisfying. Any tuning must preserve the stated canonical rules or be proposed as a separately reviewed design change; do not silently introduce exceptions.

Also defer additional modes, gravity/falling, levels/objectives, undo, hints, power-ups/boosters, rerolls/discards, difficulty adjustment, daily challenges, achievements, leaderboards, multiplayer, cloud saves, accounts, monetization, ads inside gameplay, analytics, sound/music assets, game-specific artwork, settings UI, and persistent mid-run saves.

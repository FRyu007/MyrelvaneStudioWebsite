# Classic Block Puzzle — Design Specification

**Status:** Proposed design for review; gameplay has not been implemented.

**Scope:** One self-contained Classic mode for VYRELM's existing `classic-block-puzzle` catalog entry.
**Decision labels:** **Confirmed** means fixed by the accepted project/runtime; **Proposed** means the recommended game design awaiting approval; **Unresolved** means a product choice to confirm or tune before implementation.

## 1. Game overview

**Proposed:** Classic Block Puzzle is a turn-based, no-gravity board puzzle. The player chooses among three geometric pieces, places them on a 10 × 10 board, and clears every completed row and column. The run continues until none of the remaining tray pieces can fit. There are no timers, lives, levels, currencies, or random scoring bonuses.

The game should feel thoughtful and approachable on touch screens while remaining precise with a mouse or keyboard. Its visual language uses VYRELM's Modern Playful Arcade identity: a light `#F5F6FA` page, `#11172B` text and controls, and restrained purple, lime, coral, and cyan block accents.

**Confirmed constraints:** This is the first planned game, not a falling-block game. No gameplay, game module, launcher route, game assets, or registry entry exists yet. The current catalog remains the source of the stable ID and public description; it must not be changed as part of this design phase.

## 2. Core gameplay loop

1. Start a new run with an empty board, score zero, the persisted best score, and a newly seeded three-piece tray.
2. Select one of the three unused pieces. The player can rotate it before placement.
3. Show a placement preview as the player moves over the board. Commit only a fully valid placement.
4. Consume that exact tray piece once. Detect completed lines from the board after placement, clear all qualifying rows and columns simultaneously, and calculate the score.
5. If any unused piece in the current tray has any valid placement, let the player continue choosing from that tray. If the tray is empty, deal the next three-piece tray, then check it.
6. End the run only when no remaining piece can be placed anywhere in any permitted orientation. Offer the final score, best score, and a restart action.

There is no gravity, falling, automatic board compaction, time pressure, or requirement to place pieces in tray order.

## 3. Detailed rules

### Board occupancy

- The board is exactly 10 columns by 10 rows.
- Each cell is either empty or occupied; occupied cells never overlap.
- Pieces stay where placed unless their cell is removed by a completed row or column.
- Cleared spaces remain empty. Other cells do not shift or fall.
- Placement is atomic: validate every piece cell first. If any cell is outside the board or already occupied, change nothing—not the board, score, tray, high score, or turn state.

### Tray and piece use

- Exactly three pieces are available at a time.
- Pieces may be placed in any order. A successful placement consumes one unique piece instance; it cannot be selected or placed again.
- Invalid attempts do not consume a piece.
- Do not refill an individual slot after a placement. Refill all three slots only after all three current pieces have been used.
- A piece that cannot fit may remain in the tray while another piece can still be placed. Do not discard it automatically.

### Rotation

**Proposed:** Rotation is allowed in 90-degree clockwise steps, any number of times, before placement. Rotation is free, does not alter the board, and does not consume a turn. Reflection/mirroring is not allowed. Normalize each rotated shape to its top-left bounding-box origin and deduplicate equivalent orientations (for example, a square has one unique orientation).

**Alternative considered:** Fixed orientations make the rules and inputs simpler, but can make a piece unusable when its rotated form would fit. Free rotation is recommended for a mobile-first puzzle because it gives the player a useful control without adding a resource or hidden rule.

### Line clearing

- Evaluate the board only after all cells of a valid piece have been placed.
- A row qualifies when all 10 cells in that row are occupied. A column qualifies when all 10 cells in that column are occupied.
- Identify every qualifying row and column from the same post-placement snapshot, then clear their union in one operation.
- A cell at a row/column intersection is physically cleared once, even though both completed lines count toward the line total.
- Clearing is simultaneous: clearing a row cannot cause a different row or column to become complete in a second pass.
- Do not apply gravity, cascade checks, or chain bonuses.

**Alternative considered:** Row-only clearing is familiar and slightly simpler. Clearing both rows and columns gives the 10 × 10 board more placement patterns and makes the game distinct while remaining easy to explain.

## 4. Board and piece specifications

### Board geometry

**Proposed:** Use 10 × 10 cells, with board coordinates `(row, column)` from `(0,0)` through `(9,9)`. Each cell has the same square logical dimensions. The board scales as a single canvas surface and never scrolls horizontally.

**Alternative considered:** An 8 × 8 board offers larger touch cells but less room for long shapes and multi-line setups. A 10 × 10 board better supports the chosen piece sizes; its exact feel should be checked on narrow phones during implementation.

### Piece templates

Coordinates below are `(column, row)` offsets from the piece's normalized top-left corner. Each shape is connected by shared edges. Rotate the template to obtain its permitted orientations; do not generate different geometry at runtime.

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

These are original geometric specifications, not copied artwork. The names identify shapes only; rendered pieces use simple cells rather than letters or branded symbols.

### Piece generation

**Proposed:** Each tray contains one small, one medium, and one large piece, in a shuffled display order. Maintain a separate shuffled cycle bag for each size band. A draw removes one template from that band's bag; reshuffle that bag only when exhausted. This gives each tray a size mix, avoids repeats within a band's cycle, and prevents a tray from containing three large pieces.

Use an injected 32-bit seed and a small documented deterministic PRNG (recommended: Mulberry32) for bag shuffles and tray order. Production obtains a seed from `crypto.getRandomValues`; a `Math.random`-derived seed is acceptable only as a fallback for seed creation. Tests inject fixed seeds. The PRNG algorithm and bag ordering must be stable for a given implementation version.

**Alternative considered:** Uniformly drawing three shapes from one pool is simpler but can produce a hand dominated by difficult large pieces. A size-balanced hand is recommended for fairness and for early mobile play. It does not guarantee every piece is placeable; normal board constraints still apply.

## 5. Scoring system

**Proposed deterministic formula:**

- Award **1 point for each cell in a successfully placed piece**.
- Let `L` be the number of completed rows plus completed columns detected from the same post-placement board snapshot.
- Award a line-clear bonus of `10 × L + 5 × L × (L − 1)` points.
- Total points for the action are the placement points plus the line-clear bonus.
- An invalid placement, rotation, selection, pause, or restart earns no points.
- No streak, speed, shape-size, combo, or hidden bonus is awarded.

Examples: a 4-cell piece with no clear earns 4 points; clearing one line adds 10; clearing two lines adds 30; clearing three lines adds 60. When a row and column both clear, both count in `L`, including their shared intersection only once in the board mutation.

This formula is deliberately integer-only and makes simultaneous clears valuable without introducing a second scoring rule. Keep score as a non-negative safe integer; if a defensive maximum is needed, stop increasing at `Number.MAX_SAFE_INTEGER` rather than wrapping.

## 6. Game-over conditions

After line clearing and tray updates, search every unused piece in the active tray:

1. Enumerate its distinct rotations.
2. Test every in-bounds top-left board origin.
3. A piece is placeable if at least one orientation/origin has all its cells in bounds and empty.
4. Continue if any remaining piece is placeable. Otherwise transition to game over.

When all three tray pieces have been used, generate the next tray before checking it. Game over occurs if none of those three pieces has any valid placement. Check every remaining piece—not only the selected piece or the next tray slot. Do not consume a piece during this search.

There is no separate “board full” heuristic: the placement search is authoritative. A full board with no line clear naturally produces game over.

## 7. User controls

### Touch and tablet

- Tap a tray piece to select it; tap a board cell to preview/place its normalized top-left at that cell.
- Drag a tray piece onto the board as an alternative. The preview follows the pointer and snaps to the nearest cell.
- Provide an explicit **Rotate** button with a comfortably large touch target (at least 44 CSS pixels). Tapping the selected piece may also rotate only if that behavior is clearly taught; it is not required.
- Invalid drops leave the selected piece available and announce why placement was rejected.
- Use pointer events and capture only during an active drag. Disable browser touch scrolling on the dragged piece/board gesture surface only as needed; preserve page scrolling elsewhere.

### Mouse

- Click a tray piece to select, then click a board cell to place, or drag and drop.
- Hover/move previews the candidate location. A drop/click commits only if the preview is valid.

### Keyboard

- Focusable board canvas with an accessible name and concise instructions.
- `1`, `2`, `3`: select the corresponding available tray slot.
- Arrow keys: move the placement origin one board cell.
- `R`: rotate the selected piece clockwise.
- `Enter` or `Space`: attempt placement at the current preview origin.
- Escape/pause is owned by the outer session shell, which holds the `GameHost` and calls `pause()`/`resume()`. The game module's `pause()`/`resume()` hooks respond to those host actions.
- Do not trap focus. Keep controls reachable in a logical order, and return focus to the game surface after dismissing overlays when appropriate.

**Confirmed integration detail:** `GameContext.lifecycle` exposes state, completion, and state subscriptions; it does not expose host pause/resume methods. The launcher/session shell must retain the `GameHost` instance and bind the pause control and Escape shortcut to that instance. Do not change the shared contract to implement this design.

**Proposed screen-action bridge:** Mark Start, Pause, Resume, and Restart buttons with a small `data-game-action` value. The outer shell installs one delegated click listener on the game container and calls the matching `GameHost` method; it owns any restart confirmation. This uses the existing container and host without adding a shared service or changing `GameContext`.

## 8. UI screen descriptions

### Ready / new run

Show the game title, one short instruction (“Place pieces to complete rows or columns.”), the empty 10 × 10 board, score, best score, three-piece tray, and a clear Start action. The action is marked for the outer session shell to call `GameHost.start()`; do not accept placements before the module's `start()` hook runs.

### Playing

Keep the board central and fit it within the viewport width. Display current score and best score above it; show the three tray pieces below or beside it according to available width. Include selection state, Rotate, and Pause controls. Pause is marked for the outer session shell to call `GameHost.pause()`. Keep the current-piece and valid/invalid preview state legible without relying on color alone.

### Pause

Use a simple overlay or panel with “Paused,” **Resume**, and **Restart** actions. Pause blocks placement input but preserves board, score, tray, and seed in memory. Resume is marked for the shell to call host `resume()`. A visibility-triggered host pause uses the same paused presentation; returning to visible resumes only when the host recorded that it had automatically paused the running session.

### Game over

Show “No available pieces fit,” final score, best score, and **Play again**. If the run set a new best, label it in text as a new best. The module renders this state and calls `context.lifecycle.complete()`; the Play again action is delegated to the shell, which reinitializes the completed host with a fresh seed and starts a new run. Do not display a fake “continue” or offer a piece reroll.

### Restart confirmation

**Proposed:** Restarting an active run with a non-zero score requires a small confirmation dialog (“Restart this run?”). No confirmation is needed before the first placement or from the game-over screen. This avoids accidental loss on touch while keeping restarts quick.

After confirmation, the shell ends the current host session, reinitializes it with a new run seed, then starts it. From game over, it can reinitialize and start directly because the prior run is already completed.

## 9. Visual specifications

- Use the existing VYRELM palette and typography; do not introduce downloaded fonts, stock images, a game engine, or an external icon pack.
- Page/canvas surround: `#F5F6FA`; primary text and controls: `#11172B`; use `#8B75FF`, `#B9EB6B`, `#FF8C77`, and `#55C7DF` for block and state accents.
- Draw the board with Canvas 2D: subtle cell boundaries, consistent gutters, softly rounded block corners, and restrained depth. Keep decorative effects subordinate to the board.
- Render empty, occupied, selected, valid-preview, invalid-preview, and line-clear states with distinct outlines/patterns as well as color. Use text/icon status announcements such as “Valid placement” and “This piece overlaps an occupied cell.”
- The tray should use semantic HTML buttons with accessible names and small geometric previews. Score, best score, pause, rotate, and restart controls should be real text/HTML controls, not text baked into the canvas.
- A board clear may use one short highlight/fade (about 100–160 ms), then remove the union of lines. Lock placement input during that brief resolution. With reduced motion enabled, clear immediately with no scale, bounce, shake, or sweeping effect.
- Scale the square canvas responsively; at the narrowest supported widths, prioritize an unobstructed board and controls over decorative margins. Use at least 44 CSS-pixel targets for buttons and tray controls. The board itself is a continuous pointer surface, not 100 separate DOM buttons.
- Announce score changes, placement rejection, line clears, pause, and game over through a restrained live region. Avoid announcing every pointer-move preview.

## 10. Technical architecture

### Data model

- `Board`: fixed-length 100-cell `Uint8Array`; `0` is empty and `1` is occupied.
- `PieceTemplate`: immutable ID, size band, and normalized list of integer `(column,row)` offsets.
- `PieceInstance`: unique run-local instance ID, template ID, current rotation, and consumed/available state. Derive oriented cells from the template and rotation; do not mutate the template.
- `Tray`: three piece instances, each with a unique ID. Track consumed instances explicitly so stale UI events cannot place one twice.
- `RunState`: board, tray, score, best score, seed/PRNG state, lifecycle-facing status, and optional current preview. Preview is transient and never mutates the board.

### Pure placement and clearing transaction

For a placement request, first verify that the instance belongs to the active tray and is unused. Resolve its normalized orientation, validate integer origin and every translated cell for bounds and emptiness, and return invalid without mutation if any check fails. For a valid request, apply the cells to a temporary board snapshot; find all full rows and columns from that snapshot; clear any cell whose row or column is in the completed-line sets; then commit the cleared board, consume the piece, and update score as one transaction. This ordering prevents partial placement and ensures simultaneous line detection.

The line search is bounded by the 10 × 10 board: inspect 10 rows and 10 columns, each with 10 cells. Clear at most 100 cells in one pass. The game-over scan is also bounded: at most three pieces × four rotations × 100 origins × five cells per candidate, before symmetry deduplication.

### Rendering and input

- Use the provided `GameContext.canvas` for the board and a small semantic DOM subtree for tray/buttons/status.
- Render the board on initialization, resize, selection/preview change, placement, line clear, and state transition only. Do not run a permanent animation loop.
- Scale the canvas backing store to CSS size times `min(devicePixelRatio, 2)`; use `ResizeObserver` when available and register observers/listeners through `context.resources`.
- Convert pointer coordinates to board coordinates using the canvas bounding rectangle and logical cell size. Use the same pure placement validator for preview and commit; commit revalidates to avoid stale preview races.
- Support tap-select/tap-place and drag/drop through pointer events. Keyboard commands target the same selection, rotation, preview, and placement functions as touch/mouse.
- Keep all event listeners, resize observers, and any short-lived clear timer registered with `context.resources`. Use `context.signal` to stop asynchronous initialization when disposed.

### Lifecycle integration

The future game module is loaded only through an explicit `GameRegistry` dynamic loader after the player requests the game. It implements the existing `GameModule` contract:

- `initialize(context)`: set up canvas, initial state, controls, storage read, and draw the ready screen.
- `start()`: enable gameplay input and begin the run.
- `pause()` / `resume()`: block/unblock gameplay input and render the matching overlay.
- `complete()`: handle a host-driven `GameHost.end()` idempotently. For natural game over, the module renders the results itself, then calls `context.lifecycle.complete()`; that context method marks lifecycle state but does not invoke the module's `complete()` hook.
- `dispose()`: stop accepting input and release owned resources; registered cleanup remains safe if repeated.

The shell uses `GameHost` methods for start/pause/resume/end/dispose. The module uses `context.lifecycle.complete()` to signal natural game over and subscribes to lifecycle state as needed. Host visibility handling remains authoritative; do not add a second document visibility listener in the game module.

## 11. Storage requirements

- Read/write only through `context.storage`; do not access `localStorage` directly.
- Store best score in the game's `progress` area under key `best-score`, schema version `1`, as a non-negative safe integer.
- Load best score during `initialize`; malformed, absent, or unavailable storage uses `0` and the shared storage warning behavior.
- Write only when the current score exceeds the loaded best. Do not persist the live board, current tray, seed, personal information, or cloud data in this initial version.
- Storage access/quota failure must not stop a run. Keep the current in-memory best for the session and communicate persistence failure only through the existing warning/result mechanism where the UI can present it.
- Do not duplicate settings or audio preference persistence; use `context.settings` and `context.audio`.

## 12. Edge cases

- Piece origin is on the last row/column but some shape cells extend beyond the board: invalid; no state changes.
- A candidate overlaps one occupied cell after several empty cells: reject the whole placement.
- A row and column clear together: detect both before clearing; count both lines, clear their union once.
- A piece's rotated bounding box changes width/height: normalize before candidate validation and preview.
- Symmetric pieces rotate to a duplicate orientation: skip duplicate orientations in previews and game-over search.
- Two rapid taps/drags attempt the same tray instance: serialize input during commit/clear and reject any already-consumed instance.
- A tray piece becomes unplaceable after another piece is played: keep it available; continue only while at least one remaining piece can fit.
- All current tray pieces are consumed: deal the next batch before game-over evaluation.
- The new tray has no valid placement: end immediately and preserve the already-earned score.
- Pause/visibility change occurs during a clear animation: finish the pending board transaction deterministically, then show pause; never clear twice.
- Restart occurs during initialization, animation, or game over: abort/clean the old session through the host before starting the new seed/run.
- Storage is blocked, malformed, or full: continue with in-memory score and best; never fail initialization solely because storage failed.
- Reduced motion changes between runs: read shared settings at initialization and avoid the clear animation when enabled.
- A pointer is canceled, leaves the board, or releases outside: do not place; keep the piece selected for tap-to-place.
- Browser resize or device rotation changes the canvas size: redraw from logical board state without changing board cells or coordinates.

## 13. Testable acceptance criteria

| Area | Acceptance criterion |
|---|---|
| Initial state | A new run has exactly 100 empty cells, score 0, and three unique available piece instances. |
| Deterministic generation | The same seed and generator version produce the same ordered tray sequence; different injected seeds can be tested without browser randomness. |
| Placement validation | Out-of-bounds, overlap, fractional-origin, stale-instance, and already-used-piece requests leave board, score, and tray unchanged. |
| Successful placement | A valid piece writes each of its cells exactly once and consumes only its own instance. |
| Rotation | Clockwise rotation changes the preview/orientation predictably; symmetric orientations are deduplicated; no reflection is possible. |
| Row/column clearing | Full rows and columns clear; incomplete lines remain; simultaneous row/column intersections are emptied once and counted as two lines. |
| Scoring | Placement and line-clear examples match the formula exactly; invalid moves never score; repeated execution of the same state/action yields the same result. |
| Tray flow | Pieces can be used in any order; no slot refills early; a new balanced tray appears only after all three instances are consumed. |
| Game over | Search tests every remaining piece, orientation, and board origin; game over occurs only when no remaining piece fits. |
| Pause/resume | Host pause blocks input without losing the run; resume restores the same board/tray; visibility return resumes only a visibility-paused session. |
| Persistence | Best score loads from the scoped `progress` namespace, updates only on improvement, and storage failure does not interrupt gameplay. |
| Accessibility | Tray and action controls are keyboard/touch usable with accessible names; board commands are documented; state is announced without color-only meaning. |
| Reduced motion | With reduced motion enabled, clearing is immediate; board and score results are identical to the animated path. |
| Performance | No continuous animation loop runs during idle play; the renderer draws at most 100 board cells per invalidation and uses no external game engine. |
| Integration | No module is imported on ordinary Studio/VYRELM pages; the game becomes loadable/playable only after explicit registration and approval. |

## 14. Deferred features

Defer additional modes, falling/gravity physics, levels, objectives, undo, hints, power-ups, boosters, piece rerolls, difficulty adjustment, daily challenges, achievements, leaderboards, multiplayer, cloud saves, accounts, monetization, ads inside gameplay, analytics, sound assets/music, a settings UI, game-specific artwork, and a persistent mid-run save. Revisit only after the Classic mode is implemented and play-tested.

## Assumptions and unresolved questions

### Assumptions for the proposed baseline

- VYRELM's `classic-block-puzzle` identifier and existing “In Development” metadata remain unchanged until gameplay is actually implemented and reviewed.
- The first implementation uses one Classic mode, a 10 × 10 no-gravity board, three pieces per tray, free quarter-turn rotation, row-and-column clearing, and the formula above.
- Best score is the only persistent game progress in the first version; an interrupted run restarts rather than being restored.
- The host/session shell owns pause/resume controls because the current game context intentionally does not expose host pause/resume methods.

### Decisions to confirm before implementation

1. Approve or reject free 90-degree rotation; fixed-orientation pieces are the main alternative.
2. Approve the balanced one-small/one-medium/one-large tray generator and 14-template pool, or request uniform random draws.
3. Treat 10 × 10 and the line bonus formula as implementation defaults, then adjust only after measured play-testing—not by adding undocumented bonuses.
4. Confirm the restart confirmation behavior for an active non-zero-score run.
5. Validate board cell size, piece preview scale, and control placement on 320–390 px-wide phones during implementation; this document is not a visual prototype.

These are review decisions, not blockers to the proposed technical model. If approved, implementation should record the selected values in tests so gameplay, scoring, and random generation remain deterministic.

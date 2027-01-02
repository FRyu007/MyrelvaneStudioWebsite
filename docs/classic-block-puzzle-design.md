# Classic Block Puzzle — Design Specification

**Status:** Canonical design and implementation reference for the playable, limited-transformation, objective-based game.

**Supersedes:** The previous unlimited-rotation and endless-high-score-only specification. This document is the single active gameplay baseline.

**Scope:** One self-contained Classic mode for VYRELM's existing `classic-block-puzzle` catalog entry.

**Design principle:** Keep the rules deterministic, learnable, touch-friendly, and explicit. Balance tuning is deferred to playtesting.

## 1. Game overview

Classic Block Puzzle is a turn-based placement puzzle played on an 8 × 8 board. Place three randomly generated, single-color geometric pieces in any order, completing rows and columns to clear them. There is no gravity: cleared cells remain empty and other pieces never shift. Progress through levels by clearing the listed color objectives; tray completion only deals the next three pieces. Three limited-use abilities—Rotate, Reverse, and Erase—help recover when no unused piece fits.

There are no timers, lives, currencies, rerolls, random scoring bonuses, or free piece transformations. A run ends when no current piece has a legal placement, no remaining charge can make a meaningful recovery action, or the player chooses End Run during Recovery. The score continues across levels; only the best score persists between runs.

## 2. Canonical rules

| Rule | Baseline |
|---|---|
| Board | 8 columns × 8 rows; logical coordinates are `(column, row)` from `(0,0)` through `(7,7)`. |
| Gravity | None. Empty cells remain empty after a clear or Erase; other pieces never shift. |
| Piece pool | Exactly the 14 immutable templates in §4. Every template appears once per shuffle-bag cycle. |
| Initial piece orientation | Each piece starts in the exact template orientation listed in §4. |
| Piece color | Each dealt piece receives one seeded color from the balanced five-color bag in §5. All of its cells share that color. |
| Normal transformation | No free rotation or mirroring. Rotate and Reverse require and consume a charge when they change the piece's occupied-cell geometry. |
| Tray | Exactly three distinct piece instances. They may be placed in any order. |
| Placement | Every transformed piece cell must be in bounds and empty. Occupied cells cannot overlap. |
| Placed pieces | A placed piece cannot be moved. Erase is the only removal operation and follows §9. |
| Discard / reroll | Not allowed. Erasing a placed piece never refunds a tray piece. |
| Refill | Deal a new tray only after all three pieces in the current tray have been successfully placed, except that a completed level defers the next deal until Continue. |
| Clearing | Detect all full rows and columns from the same post-placement board snapshot; clear their cell union simultaneously. No gravity or cascades. |
| Level progress | Every color target in the current level must be met by cells removed in line clears. Tray count and score never advance a level. |
| New-run abilities | Rotate 0, Reverse 0, Erase 0. |
| Ability cap | No fixed cap; charges are validated non-negative safe integers. |
| Persistence | Persist only the best score and explicit theme/audio preferences using the existing scoped storage. Level, tray, board, seed, bag, and charges are run-session state. |

## 3. Placement and turn transaction

1. Select an unused piece from the current tray. Its current normalized cell offsets reflect only transformations successfully purchased with charges.
2. Show a candidate preview. A placement is legal only if every translated cell is in bounds and empty.
3. Before mutation, validate that the game is in normal Playing mode, the piece instance belongs to the active tray and is unused, and the origin is an integer board coordinate. A rejected request changes no board cell, score, best score, tray state, level progress, or charge inventory.
4. Allocate a new run-local placement ID and place every piece cell with that ID on a temporary post-placement board. Do not expose a partially written placement.
5. From that complete board, identify the full-row set and full-column set before clearing any cell.
6. Form the unique union of occupied cells covered by those lines. Count each cell once by its stored piece color, including row/column intersections, then clear the same cell union simultaneously. Both lines still count toward scoring. Retain ownership and color for partially surviving placed pieces.
7. Add exactly the placement score in §6. Update each matching objective by the number of cleared cells of its color, capped at its target. Excess never carries to a later level. Update the best score and persist it only if the result exceeds the loaded best.
8. Mark exactly that tray piece consumed. Do not refill an individual slot.
9. If every objective is now complete, award any milestone once and enter Level Complete. Preserve the board, score, tray, both piece RNG streams, objective/reward RNG streams, and charges. Do not refill even if this placement used the third piece.
10. Otherwise, if all three tray pieces have been placed, deal the replacement tray before checking for legal placements.
11. Check every unused piece in the active tray in its current transformed orientation. If any piece fits, remain in Playing. If none fit, enter Recovery as in §10.

Commit the accepted board ownership/colors, placement record, score, consumed-piece state, objective progress, best score, and game mode as one logical state transition. Revalidate placement at commit even if the preview was valid. Serialize input so one piece cannot be placed twice.

## 4. Original piece templates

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

Templates are immutable. Normal play never rotates or mirrors these coordinates. For the Rotate ability, transform the selected piece's current `(x,y)` cells clockwise with `(height - 1 - y, x)`, then normalize minimum x and y to zero. For Reverse, mirror the current piece left-to-right with `(width - 1 - x, y)`, then normalize. These operations apply to the current transformed geometry, so their action order is preserved. Neither operation may mutate a template definition.

## 5. Deterministic seeded shuffle bag

Use one bag containing all 14 template IDs. For each bag cycle, initialize it with each ID exactly once and shuffle it using Fisher–Yates driven by a versioned 32-bit PRNG (Mulberry32 is the baseline). Draw sequentially from the shuffled order. When all 14 entries have been drawn, create and shuffle a new full bag using the continuing PRNG state. Do not use separate size-band bags or force a size mix in each tray.

A tray consists of the next three draws. Its contents and order are fixed until all three piece instances have been placed. A bag boundary may occur inside a tray; draws continue from the next shuffled cycle without special casing. A template can recur in a tray only if the prior bag cycle was exhausted before that draw. Rotate and Reverse change only a current piece's geometry; Erase changes only board ownership. None of these actions redraws a piece or advances the bag.

Template IDs are stable slugs for the names in §4 (`dot`, `domino`, `tri-line`, `tri-corner`, `i`, `o`, `t`, `j`, `l`, `s`, `z`, `x`, `p`, `u`); §4 order is the initial unshuffled bag order. Define Mulberry32 exactly as follows:

```text
state = (state + 0x6D2B79F5) >>> 0
let t = state
t = Math.imul(t ^ (t >>> 15), t | 1)
t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
return (t ^ (t >>> 14)) >>> 0
```

The operators are JavaScript's 32-bit bitwise XOR, OR, unsigned right shift, and `Math.imul`. For Fisher–Yates, iterate `i` from 13 down through 1 and swap the item at `i` with `j`, where `j` is the next uniform integer in `[0,i]` from that PRNG. Let `range = i + 1`, `limit = floor(2^32 / range) * range`; draw unsigned values until one is less than `limit`, then set `j = value % range`. Continue the same PRNG state across bag refills; do not reseed each cycle.

The run state includes independent deterministic streams for shape draws, color draws, level objectives, and milestone rewards. Color uses a separate seed and a balanced bag containing one of each of the five colors; each piece draws one color and all its cells retain it. Re-shuffle the color bag only after all five entries have been drawn. Objective generation uses its own seed/state and never consumes shape, color, or reward randomness. Given the same seed, generator versions, and ordered actions, all shapes, colors, objectives, and rewards are identical.

The five piece colors are Red `#EF6262`, Blue `#55C7DF`, Green `#B9EB6B`, Purple `#8B75FF`, and Orange `#F4A340`. Persist each occupied cell's color alongside its placement owner so line clearing can count the original color. Erase clears ownership and color without granting objective progress. The board and current objective progress are run-session state, not persistent storage.

Each level has three, four, or five distinct color targets selected deterministically from the same five-color palette as the piece generator. The exact combined target is `12 + 3 * level`, so level 1 begins at 15 cells, level 46 totals 150, and a higher level never has a lower combined requirement. Distribute that total across the selected colors with seeded weights while keeping each target within explicit per-level bounds. Objectives and piece colors use separate seeded streams; balanced color bags keep every objective color available during play.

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

Invalid placement, selection, ability use, pause, level completion, and restart award no points. Erasing a piece never refunds its placement points or line-clear points. No combo, streak, speed, level, ability, shape-size, or hidden bonus applies. Keep score a non-negative safe integer; if a defensive maximum is needed, saturate at `Number.MAX_SAFE_INTEGER` rather than wrap.

## 7. Special abilities and charge inventory

There are exactly three abilities. All may be used during Playing or Recovery when their eligibility and charge checks pass. No ability works while paused, before the run starts, during the level-complete screen, or after game over.

| Ability | Effect | Charge cost |
|---|---|---:|
| **ROTATE** | Rotate one selected, unused current-tray piece clockwise by 90 degrees. It is a transformation, not a free placement option. | 1 per successful geometry change |
| **REVERSE** | Mirror one selected, unused current-tray piece horizontally, left-to-right. It is not a 180-degree rotation. | 1 per successful geometry change |
| **ERASE** | Remove every surviving board cell owned by one selected, previously placed piece instance. | 1 per confirmed piece instance |

### Transformation rules

- Normal pieces always begin in the exact §4 template orientation. No free rotation or mirror is allowed.
- ROTATE and REVERSE affect only one selected, unplaced piece in the current tray. They do not change the board, score, tray membership, level progress, bag order, or draw index.
- Apply each transformation to the piece's current normalized cell offsets, then normalize again. Repeated ROTATE or REVERSE actions are allowed only while charges remain.
- Compare the resulting normalized occupied-cell set with the current set. If the geometry is identical (for example, rotating a square or reversing a symmetric piece), report no change and consume no charge. A failed, unavailable, or no-effect action changes no state.
- For a successful transformation, validate the piece and charge, compute the complete new geometry, consume exactly one charge, and commit both atomically. Recalculate legal placements afterward. A transformed piece need not be immediately placeable for the transformation to count as successful.
- Transformations are part of the deterministic run state. The same seed and ordered actions must yield the same piece geometry and charge inventory.

### Initial inventory and rewards

At the start of every new run:

| Ability | Initial charges |
|---|---:|
| ROTATE | 0 |
| REVERSE | 0 |
| ERASE | 0 |

There is no maximum stored-charge cap. Inventory values are non-negative safe integers and may grow across the run.

Completing level 10, 20, 30, 40, and each subsequent multiple of 10 awards exactly `+1 ROTATE`, `+1 REVERSE`, and `+1 ERASE`. The first reward is for completing level 10, not for entering it.

Completing level 50, 100, 150, 200, and each subsequent multiple of 50 additionally awards two usable charges. Each bonus independently selects one of ROTATE, REVERSE, or ERASE using a separate deterministic reward PRNG stream. The two selections may match. For example, level 50 can award one ROTATE and one ROTATE, or one ERASE and one REVERSE.

At a level that is both a 10-level and 50-level milestone:
1. Award +1 ROTATE.
2. Award +1 REVERSE.
3. Award +1 ERASE.
4. Independently award the two 50-level random charges.
5. Present all five usable charge awards together; a level with no 50-level bonus shows the three standard awards.

Apply the complete reward exactly once as part of the atomic level-completion transition. The reward stream must use an independent seed derived from the run seed and must never advance or reseed the 14-template shuffle bag. Given the same seed and ordered actions, the reward selections are identical. Charges persist across levels within the run. Starting a new run resets all three inventories to zero.

## 8. Objectives, levels, and trays

The run starts at level 1 with generated color targets and zero progress toward each. Every target must be reached before the level is complete. Objective progress counts only occupied piece cells removed by a successful line clear. It does not count cells just placed and left on the board, Erase removals, empty cells, or an intersection more than once.

For each placement, detect all full rows and columns against the same post-placement board, form the unique union of their occupied cells, count that union by stored cell color, then clear it simultaneously. Line scoring still counts each row and column separately. All color targets are updated from that one count; a single clear can complete multiple objectives. Clamp progress at each target; excess is discarded and never carries to a new level.

A tray remains unchanged until all three pieces have been successfully used. When it is exhausted during normal play, deal the next three pieces as a gameplay mechanic only; tray count never advances a level. If a placement both exhausts the tray and completes all objectives, keep the exhausted tray until Continue. Otherwise, refill it before evaluating legal placements.

When every objective is met:

1. Enter Level Complete and block board, tray, and ability input until Continue.
2. Show completed objectives, the next level, and any milestone rewards. Preserve the board, score/best, tray and consumed flags, shape/color/objective/reward RNG states, and ability charges. Do not clear the board or award progress to the next level from this same placement.
3. Continue advances one level, generates its objectives from the objective RNG stream, and resets only objective progress. Preserve any unused tray pieces; deal a new tray only if the previous tray was exhausted.

Level completion adds no score. Milestone rewards occur exactly once as part of the completion transition; see §7.

## 9. Placed-piece ownership and ERASE

Assign a unique, monotonically increasing, run-local placement ID to each successfully placed piece. Store that ID in every board cell occupied by the placement; use `0` for an empty cell. A fixed-length 64-cell numeric typed array such as `Uint32Array` can hold these owner IDs. Never reuse a placement ID during a run.

Keep a placed-piece record while at least one board cell still carries its ID. A line clear sets only the cleared cells to empty. If some cells survive, the piece remains one identifiable placed instance with the same ID; if none survive, it is no longer an Erase candidate. Track or derive each record's surviving cells from board ownership.

ERASE is available in Playing and Recovery when the player has an Erase charge and at least one placed-piece instance has surviving cells:

1. Enter Erase selection mode. The player selects a surviving cell or an equivalent accessible placed-piece entry.
2. Highlight every surviving board cell with that placement ID using a visible outline/pattern and accessible text, not color alone.
3. Show a confirmation dialog naming the piece and number of surviving cells. Cancel returns to the prior mode with no state change or charge cost.
4. On confirmation, revalidate the charge and placement ID, clear all and only the cells owned by that ID in one atomic state transition, remove its placed-piece record, and consume exactly one Erase charge.
5. Do not refund score, any tray piece, objective progress, or previously used abilities. Erase does not trigger scoring, objective progress, line clears, or bag draws. Recalculate legal placements and remain in or leave Recovery as specified in §10.

An instance with zero surviving cells cannot be selected. A successful Erase is never a rollback of the placement transaction.

## 10. Recovery and game over

Use explicit internal game modes: `ready`, `playing`, `recovery`, `level-complete`, `paused`, and `game-over`. These are game-module states; they do not add or replace shared runtime lifecycle states.

After each successful placement and any required tray deal, inspect every unused piece in the current tray in its **current orientation**:

- If at least one piece has a legal placement, enter or remain in Playing.
- If no unused piece fits, enter Recovery. Block ordinary placement input until a legal placement becomes available.
- If the tray was just completed and the level is complete, Level Complete takes precedence; do not enter Recovery for an exhausted tray.

During Recovery, show a clear explanation and the current score, color objectives, available pieces, and charge inventory. The player may:

- Use any available ROTATE or REVERSE action that changes an unused current-tray piece's geometry.
- Use ERASE on any eligible previously placed piece.
- Choose End Run.

After each successful ability action, recalculate legal placements. Return to Playing immediately if at least one current piece now fits; otherwise remain in Recovery if another usable ability action exists.

A recovery action is **usable** only when its charge is positive and it can make an actual state change:

- ROTATE: at least one unused current-tray piece changes geometry after a clockwise turn.
- REVERSE: at least one unused current-tray piece changes geometry after a horizontal mirror.
- ERASE: at least one placed-piece instance has one or more surviving cells.

Do not treat a zero-charge action or a symmetry no-op as usable. If Recovery has no legal placement and no usable ability action, enter Game Over. Do not end the run merely because ordinary placements are unavailable while a usable ability remains. End Run is an explicit voluntary exit from Recovery and may be chosen even when charges remain.

Game Over shows final score, best score, the reason the run ended, and New Run. Signal natural completion through the existing `context.lifecycle.complete()` contract. A new run gets a fresh seed, empty board, level 1, score 0, initial tray, and zero ability charges; the stored best score remains.

## 11. Screens, controls, and accessibility

### Required game information and screens

- **Ready / new run:** concise instructions, empty board, score 0, loaded best score, Level 1 objectives, initial three-piece tray, and all three abilities showing zero charges.
- **Playing:** current level objectives and progress; score and best; all three current tray pieces; Rotate, Reverse, and Erase controls with their charge counts; board; and concise placement/ability feedback.
- **Recovery:** explanation that no current piece fits; the eligible current pieces and placed-piece Erase targets; available ability charges; accessible End Run control.
- **Level Complete:** completed objectives, next level, preserved score/board/tray, any rewards, and Continue.
- **Paused:** preserve the exact prior internal mode and all run state; Resume returns to Playing, Recovery, or the prior Level Complete presentation as applicable.
- **Game Over:** final score, best score, reason, and New Run. Do not require redundant restart confirmation after game over.
- **Erase confirmation:** accessible confirmation/cancel controls, piece identity, surviving-cell count, and a visible highlight of every cell that would be removed.

Each ability control has a persistent name, concise explanation, and visible charge count. Clearly state “No charges” at zero; explain when a charged ability has no eligible target or would make no geometry change. Do not communicate availability, selection, validity, or Erase ownership by color alone.

### Input

- Touch and mouse: select a tray piece, use the visible Rotate or Reverse control, then tap/click a board cell to place using that cell as the normalized top-left origin; drag-and-drop is also supported.
- Erase: activate Erase mode, select a placed instance by a surviving cell or accessible instance entry, review the highlighted cells, then confirm or cancel.
- Keyboard: A/S/D select the left/middle/right unused tray piece; the hint is shown on desktop. Tab/Shift+Tab reach every control; Enter/Space activate focused controls; arrow keys move the selected-piece placement preview one cell; Enter/Space commits only a valid placement; Escape cancels the current selection or Erase selection. The visible Rotate control spends one Rotate charge—there is never free keyboard rotation. Other abilities remain operable through their visible, keyboard-focusable controls. Shortcuts do not fire while typing or while the game is outside an active state.
- All input paths use the same validation, transformation, ownership, charge, and state-transition functions. Canceling an Erase selection or invalid placement never spends a charge.
- Provide visible focus states, accessible names, restrained live announcements for placements, score, charges, level transitions, Recovery, and game over. Do not announce every pointer-move preview. Do not trap focus; return focus appropriately after a dialog or screen transition.

Respect `prefers-reduced-motion` and shared reduced-motion settings. Any optional line-clear presentation may briefly highlight the already-determined lines for 100–160 ms, then clear the same cell union; lock input during it. With reduced motion enabled, clear immediately with identical board, ownership, score, and progression results.

## 12. Responsive and visual design

Use the existing VYRELM Modern Playful Arcade identity: `#F5F6FA` page background, `#11172B` primary text and controls, and restrained `#8B75FF`, `#B9EB6B`, `#FF8C77`, and `#55C7DF` accents. Use system fonts, CSS, Canvas 2D, and semantic HTML only; no downloaded fonts, stock imagery, game engine, or icon package.

The Classic interface supports two complete themes. Light uses `#F5F6FA`, `#191D2C`, `#707587`, `#FFFFFF`, and the five arcade colors. Dark uses `#10131D`, `#191F2D`, `#242B3B`, `#394257`, `#F4F5FA`, `#A7B0C0`, `#A996FF`, `#C7EF84`, `#FF9785`, `#66D4E5`, and `#FFC15E`. Initial theme follows `prefers-color-scheme` only when no manual choice is stored. A visible theme toggle persists the manual choice through namespaced game preferences and never mutates game state. Canvas colors switch with the theme.

The game exposes independent sound-effects and background-music settings. Procedural Web Audio effects cover placement, invalid placement, line clearing, objective progress/completion, Rotate, Reverse, Erase, tray completion, level completion, rewards, pause, resume, and game over. Original, softly sequenced ambient music uses the shared music channel, enable preference, and volume; it begins only after a trusted game interaction, fades on pause, resumes with play, and stops on completion/disposal. AudioContext suspension and visibility changes stop scheduling safely. Effects and music preferences/volume remain independent, and audio failure never interrupts gameplay.

The active game route must fit one viewport without vertical or horizontal scrolling, including controls and overlays. Apply the overflow constraint only to this route. Support viewports down to **320 CSS pixels**:

- Use `100dvh` with a `100vh` fallback and respect safe-area insets. Hide surrounding site chrome only on the active game route.
- Constrain the square board using both available width and height; use a maximum desktop size rather than a fixed board size. At limited landscape heights, place the board beside the compact objectives/tray/ability panel.
- Keep eight equal-width columns and square cells at every size. Map pointer coordinates from the current canvas bounding rectangle to logical board coordinates.
- Scale the canvas backing store to CSS size × `min(devicePixelRatio, 2)`; redraw from logical state on resize/orientation change without changing board ownership.
- Keep objectives, score/best, all three tray slots, abilities, and minimal theme/sound/pause controls visible. Compact the header and controls before shrinking or clipping the board.
- Keep controls touch-operable at 320 CSS pixels; overlays and Erase confirmation remain within the viewport.
- Distinguish empty cells, ownership groups, valid/invalid previews, and selected Erase cells using borders, patterns, labels, or shapes as well as color.

## 13. Pause, restart, and shared runtime

Use the existing Game Host, game contract, lifecycle, resource scope, registry, settings, and audio interfaces. Do not add a separate pause framework or change shared infrastructure for this design.

The host lifecycle remains authoritative. The module's internal mode tracks Playing, Recovery, Level Complete, and other screens while the host is active. Pause prevents board and ability input and preserves board ownership/colors, score, best score, level objectives/progress, tray, seed and all RNG streams, transformed piece geometry, placement IDs, and charges. Store the exact pre-pause internal mode; Resume restores it, including Recovery or Level Complete. Host visibility pause/resume uses the existing runtime behavior.

Restart a run immediately if no meaningful progress has occurred. Define meaningful progress as at least one successfully placed piece; erasing that piece never clears the run's progress flag. If the active run has progress, confirm before discarding it. After game over, New Run starts without redundant confirmation. A confirmed restart disposes/ends the old host session, initializes a fresh run, and starts it using the existing lifecycle.

Only final Game Over or a voluntary End Run signals lifecycle completion. Level Complete and Recovery remain internal game modes; neither completes the host lifecycle. Dispose all listeners, observers, timers, and any selection UI through the existing resource scope.

## 14. Best score and storage

Persist the best score and explicit game preferences only. Use the existing `context.storage` scoped game-storage service; do not duplicate it or access `localStorage` directly.

- Use the `progress` area, key `best-score`, schema version `1`, and a non-negative safe integer. The existing scoped service resolves this to the `game:classic-block-puzzle:progress` namespace.
- Read during new-run initialization. Missing or malformed data uses 0; surface any available warning through the existing storage result mechanism.
- Write only when a placement makes the run score exceed the loaded best. Erase never reduces best score.
- Persist an explicit Light or Dark theme in the `preferences` area as key `theme`, schema version `1`. Missing theme preference uses the system `prefers-color-scheme`.
- Persist the shared effects-enabled and music-enabled preferences and independent effects/music volumes through the existing SettingsManager and shared settings storage. Theme and audio changes never mutate run state.
- Never persist the board, placement ownership/colors, tray, seed, bag/PRNG state, current level/objectives/progress, ability charges, transformed piece geometry, or personal/cloud data. These are session-only.
- If storage is unavailable or a write fails/quota is exceeded, continue with an in-memory best for the current page/session and use the shared warning behavior. Storage failure must not interrupt a run.
- Reset a saved best score by clearing the browser's VYRELM site data/storage. There is no in-game best-score reset control.

## 15. Technical model

- `Board`: fixed-length 64-cell owner array plus a parallel color array; `0` is empty and positive owner IDs map each occupied cell to one stable placement. Color values map to the five piece colors in §5.
- `PieceTemplate`: immutable ID and exact normalized integer `(column,row)` offsets from §4, plus its descriptive size band.
- `PieceInstance`: unique run-local tray ID, template ID, seeded color, current normalized cell offsets, and available/consumed state. Initial offsets exactly match the template. Never mutate template data.
- `Tray`: three distinct instances with stable identities until all three have been placed. Transformations update only the selected instance's current geometry.
- `PlacedPieceRecord`: unique monotonically increasing placement ID, source template/instance identity, and enough metadata to label the piece. Keep the record while any board cell owns that ID; line-cleared cells lose ownership, but surviving cells remain associated with the same instance. Remove the record when no cells survive or the instance is erased. Never reuse an ID.
- `AbilityInventory`: integer `rotate`, `reverse`, and `erase` charges, each validated as a non-negative safe integer with no fixed upper charge cap.
- `LevelState`: current level, generated color targets and cleared-cell progress, next-level transition data, and internal mode.
- `RunState`: board ownership/colors, current tray, placed-piece records, score, best score, seed, generator versions and independent shape/color/objective/reward RNG states, bag orders/draw indices, next IDs, transformed geometry, ability inventory, objective progress, and meaningful-progress flag. UI selection/preview is transient and never mutates committed board state.

Implement pure/testable operations for initial template geometry, independent seeded shape/color/objective/reward generation, bounded objective difficulty, clockwise transform, horizontal mirror, normalized geometry comparison, placement validation, atomic placement, unique colored-cell counting across simultaneous lines, owner/color cleanup, score calculation, tray refill, objective transitions, every-10-level rewards, every-50-level independent reward RNG, Erase candidate discovery/highlighting/removal, Recovery eligibility, and game-over determination.

Ability operations validate mode, target instance/ownership, actual geometry change where applicable, and positive charge before mutation. Consume exactly one charge in the same commit that changes geometry or erases cells. For ERASE, revalidate the selected owner and surviving cells on confirmation before clearing all cells for that ID.

The level-completion transition is atomic and idempotent: update objective progress once, apply a milestone reward at most once, and enter Level Complete. Continue alone advances the level, generates new objectives, and draws a tray only if none of the prior tray's pieces remain. Recovery checks current-orientation placements and whether any charged, meaningful ability action is possible; it must not treat a symmetry no-op as a recovery option.

The line search inspects 8 rows and 8 columns of 8 cells. At most 64 board cells change during a line clear or one Erase action. A normal placement legality search checks at most three unused pieces × 64 origins × five cells per candidate; current geometry is already transformed, so it does not enumerate free rotations. Recovery ability checks examine at most three tray pieces per transform and the surviving placement IDs for Erase.

Render only on initialization, resize, selection/preview change, placement/clear, ability action, level/mode transition, and state change. Do not run a permanent animation loop. Register event listeners, `ResizeObserver`, and any short-lived presentation timer with `context.resources`; use `context.signal` to stop asynchronous initialization when disposed.

## 16. Edge cases

- A template is never initially rotated or mirrored; every transform requires a positive charge and changes only the selected unused tray instance.
- Rotate or Reverse yields a symmetric/no-op geometry: report no effect, consume no charge, and leave the deterministic state unchanged.
- A transformed bounding box changes size: normalize before preview, validation, placement, and recovery search.
- Two rapid transformation/placement inputs target one instance: serialize the transaction and reject the second if the first already consumed or changed the target.
- A row and column complete together: detect both before clearing; clear their shared cell once and score both lines.
- A line clear removes some cells from a placed piece: keep its original placement ID on every surviving cell so Erase still targets the whole surviving instance.
- A line clear removes all cells from a placed piece: remove it from Erase candidates; never reuse its placement ID.
- Erase is canceled, stale, out of charges, or its target has no surviving cells: change nothing and consume no charge.
- Erase confirms after a piece's cells or charge have changed: revalidate, reject stale selection, and do not partially clear.
- Erasing a placed piece does not refund score, tray availability, objective progress, or other charges.
- Tray exhaustion deals the next tray but never advances a level. Objective completion may happen before the current tray is exhausted.
- A placement clears cells at a row/column intersection once for objectives, but counts both completed lines for score.
- Newly placed cells count toward objectives only if they are removed by a line clear in that same placement.
- Excess color progress is clamped to its target and discarded when Continue generates the next level's objectives.
- If objectives complete on the third placement, award any milestone once, keep the exhausted tray until Continue, and preserve the board.
- No current piece fits but a meaningful charged ability action exists: remain in Recovery and do not signal game over.
- Recovery action changes geometry/board but still leaves no legal placement: remain in Recovery if another usable ability remains; otherwise enter Game Over.
- A charge is positive but every applicable transformation is a no-op and no Erase target remains: the charge is not usable and does not prevent game over.
- Player selects End Run in Recovery: end immediately without spending a charge or changing score.
- Pause occurs in Recovery or Level Complete: resume the same internal mode and screen without dealing a tray or reapplying a reward.
- Restart occurs during initialization, a placement, ability confirmation, level transition, or game over: the shell disposes/ends the old session before creating the new run.
- Storage is blocked, malformed, or full: play continues with the best-score fallback; level and ability state remain memory-only.
- Reduced motion is enabled: skip optional line-clear presentation without changing board ownership, score, level, or tray results.
- Pointer is canceled or released outside the board: do not place; leave the piece selected for tap/click placement.
- Resize or device rotation changes the canvas: redraw the same logical cells and ownership IDs; keep all eight columns square and the board uncropped.

## 17. Testable acceptance criteria

| Area | Acceptance criterion |
|---|---|
| Board bounds | New run creates exactly 64 empty cells. Every legal origin and cell is within 8 × 8; any out-of-bounds offset rejects the entire move. |
| Piece templates | Exactly the 14 IDs, names, size bands, and occupied offsets in §4 remain intact. No template is added, removed, or altered. |
| Initial orientation | Every dealt piece begins with exactly its template offsets. Normal selection, preview, placement, or keyboard input cannot rotate or mirror it without a charge. |
| Rotate | A valid ROTATE action changes only one unused selected tray piece clockwise by 90 degrees, consumes exactly one charge, and does not redraw the tray or change the bag. Zero-charge, stale, used-piece, and no-effect attempts change nothing. |
| Reverse | REVERSE yields the normalized left-to-right horizontal mirror, not a 180-degree rotation. It consumes one charge only when the occupied-cell set changes. |
| Transformation determinism | Same seed and ordered Rotate/Reverse/player actions produce identical transformed geometries, charge inventories, bag state, and run state. |
| Ownership | Every occupied board cell names exactly one stable placement ID. A cleared cell becomes empty; surviving cells from a partially cleared piece retain its one ID. IDs are never reused in a run. |
| Erase | Confirming Erase clears every surviving cell of exactly the selected placement ID and no other cell. All such cells are highlighted before confirmation. Cancel and invalid/stale selection change nothing. |
| Erase accounting | Erase refunds no score, tray piece, objective progress, or charge. A placement with zero surviving cells is not selectable. |
| Scoring | A 1-, 2-, 3-, and 4-line clear yields bonuses 10, 30, 60, and 100. Total equals placed-cell count plus bonus; invalid actions, abilities, and level completion add no points. |
| Simultaneous clear | Full row and column sets are found from the same post-placement board; their union is cleared once, with every completed line counted for score. |
| Shuffle bag | Each bag cycle contains every one of the 14 IDs exactly once. Fixed seeds produce exact repeatable orders across bag refills. Abilities do not advance or reshuffle the bag. |
| Piece colors | Every piece uses one color for all its cells. Fixed seeds reproduce colors; the color RNG is independent from shape, objective, and reward streams. Each balanced color bag contains all five colors exactly once. |
| Objective generation | Fixed seeds reproduce three-to-five distinct objective colors and allocations. Every color can be generated for pieces, and the exact total increases by three each level without decreases. |
| Objective progress | Only occupied cells removed by a line clear count. A row/column intersection counts once; line score counts both. Erase and placed-but-surviving cells add no progress. |
| Objective completion | Every target is required. Progress is clamped at target; excess is discarded. Completion stops gameplay input, preserves board/score/tray/RNG/charges, and does not award same-clear progress to the next level. |
| Level transition | Continue advances one level, creates new objectives, resets only their progress, preserves unused tray pieces, and deals a new tray only when the previous tray was exhausted. |
| Tray stability | A tray retains all three piece instances and colors until each has been placed. Transforms do not redraw; Erase never returns a piece to the tray. |
| Milestone rewards | The first standard reward occurs only after level 10. Every completed multiple of 10 adds one charge of each ability. Every completed multiple of 50 additionally awards two independent random ability charges; duplicate selections are valid. Charges have no fixed maximum and safe-integer overflow is rejected. Each milestone is processed once. |
| Across-level state | Board and score do not reset between levels. Line clears and score do not independently advance a level. |
| Recovery entry | If no unused piece in its current orientation can fit, enter Recovery and block ordinary placements. A legal piece returns the run to Playing. |
| Recovery abilities | A usable charged transformation or Erase action prevents automatic game over. After every successful ability action, recalculate placement legality and return to Playing as soon as one piece fits. |
| Recovery end | Game over occurs only when no legal placement and no meaningful charged ability action remain, or when the player explicitly chooses End Run in Recovery. |
| New run | A new run begins at level 1 with an empty board, score 0, a new deterministic seed stream, and zero charges of all three abilities. Best score remains loaded. |
| Best-score storage | Only scoped `progress`/`best-score` version 1 persists. Validate non-negative safe integers; persist improvements only; storage failure does not stop play. Clearing site data resets the saved best. |
| Pause/resume | Pause blocks board and ability input while preserving board ownership/colors, score, level/objective state, seed and RNG streams, transformed pieces, and charges. Resume restores the same prior mode, including Recovery. |
| Restart | Restart is immediate before meaningful progress and after game over; after any placement it requires confirmation. Cancel preserves the run; confirm starts fresh with zero abilities. |
| Responsive layout | At 320 × 568, 390 × 844, 768 × 1024, and 1440 × 900, the active game route has no vertical or horizontal overflow; the board remains square, and objectives, tray, abilities, and theme/sound/pause controls remain visible. |
| Accessibility | Ability availability/reasons and Erase ownership are conveyed with text/labels and visible focus, not color alone. Erase confirmation is keyboard and touch accessible. |
| Reduced motion | Reduced motion skips optional animation; board ownership, score, charge, tray, and progression results remain identical. |
| Lifecycle/resource safety | Natural game over signals completion once; pause/resume and host-driven disposal use the existing lifecycle; listeners, observers, and timers are released through the existing resource scope. |
| Accessibility | Objectives provide a color swatch, readable color name, count, and progress bar. Piece colors also use subtle shape markers and accessible names; color alone is not the only signal. |
| Tray shortcuts | A/S/D select only an available piece from the corresponding slot, match mouse selection, ignore repeats/modifiers/editable controls, and are removed with the game resource scope. |
| Audio settings | Music starts only from a trusted gesture, pauses/resumes without duplicate scheduling, responds to context suspension, disposes voices/timers on completion, and preserves independent music/effects settings. |
| One-screen route | Only the active game route constrains page overflow. `100dvh`/fallback and safe areas are respected; dialogs remain within the viewport and canvas redraws on resize. |

## 18. Deferred playtesting questions

Keep the rules above fixed unless a separately reviewed design change is made. Defer balance decisions to playtesting: early-run solvability while all abilities begin at zero; whether generated objective targets feel fair; how often Rotate, Reverse, and Erase are useful; whether random bonus frequencies feel balanced; bag variety and perceived piece difficulty; how often Recovery occurs; scoring pace across long runs; preview/highlight clarity; 8×8 board spacing; theme contrast; sound volume; and objective-feedback clarity.

Do not resolve these questions with hidden free transformations, bonus scoring, or unannounced charge grants.

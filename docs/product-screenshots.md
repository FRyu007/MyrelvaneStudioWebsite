# Product screenshot provenance

Every image published under `public/assets/` must be traceable to an
authentic source. This file records where each one came from and exactly what
was done to it.

**Nothing in `public/` may contain internal machine paths.** That is why this
note lives in `docs/` rather than beside the images: files in `public/` are
copied verbatim into `dist/` and served publicly.

---

## `game-settings-kit-1080.webp` / `game-settings-kit-640.webp`

**Product:** Myrelvane Game Settings Kit, version 1.0.1

**Source (read-only, never modified):**

```
C:\MYRELVANE_TOOLS\game-settings-kit\tests\_logs\v1.0.1-release-review\1280x720-display.png
```

This is an official capture from the project's own `v1.0.1-release-review`
evidence set, so it depicts the shipped release rather than a development
build.

**Verified unmodified.** The source file's SHA-256 was recorded before and
after the copy step and was identical:

```
0CD6F8872582BA7BE5164CE5DA4C0B1CEF2E122AA066CF71746E0C27440D1448
```

### Transformations applied

| Step | Detail |
| --- | --- |
| Crop | 21px left, 21px right, 14px top, 13px bottom |
| Resize | 1080px and 640px wide (from 1238px) |
| Format | WebP, quality 82 / 80 |

The crop removed only **uniform flat window chrome**. Each edge was measured
pixel-by-pixel first and confirmed to be a single flat colour before cropping,
so no product content was cut. After cropping, the image is 1238x693.

The alpha channel was verified uniformly opaque (255..255), confirming the
capture is a plain opaque window grab with nothing meaningful in alpha.

### Deliberately NOT done

No AI reconstruction or upscaling. No UI inserted, removed or repositioned. No
labels, settings or values changed. Nothing painted over the product. The
product's appearance is exactly what the tool renders.

### Resulting size

| File | Dimensions | Size | Saving vs source PNG |
| --- | --- | --- | --- |
| `game-settings-kit-1080.webp` | 1080x605 | 22,296 B | 80.3% |
| `game-settings-kit-640.webp` | 640x358 | 11,138 B | 90.2% |

Source PNG was 113,160 B.

---

## `lan-lobby-kit-1080.webp` / `lan-lobby-kit-640.webp`

**Product:** Myrelvane LAN Lobby Kit, version 1.0.0

### Why this capture is authentic

This was **not** a workspace leftover. The released UI had no capture anywhere,
so one was produced by rendering the release read-only:

- The repository was at commit
  `6bc13fafd68907dd985afb98c97516eaec942f0e`, which is **exactly** the commit
  `v1.0.0^{commit}` resolves to (annotated tag object
  `b018d8c32245a5ed162edc061b8216ec41ce2a96`). The working tree was clean, the
  `VERSION` file read `1.0.0`, and no commits existed after the tag. The tree
  rendered was therefore the shipped release, not a development build.
- Engine: Godot 4.6.2 stable
  (`Godot_v4.6.2-stable_win64_console.exe`).
- One host and three client Godot processes ran the project's own
  `tests/_ui_probe.gd` over a real host-authoritative lobby on
  `127.0.0.1:7891`. Every peer instantiated the real `res://demo/main.tscn`, so
  the frames show shipped scene, theme and components rather than a mock-up.
- The host was rendered through Godot's MovieWriter at a fixed 10 fps virtual
  clock, which captures the render buffer directly. No screen grab, no window
  chrome, no desktop compositing.

**The repository was never modified.** After the run `git status --porcelain`
was empty and `HEAD` was unchanged. The only writes inside the project were to
Godot's own gitignored `.godot/` import cache. Frames, logs and the
cross-process barrier were written outside the repository entirely.

### Source (read-only, never modified)

```
C:\MYRELVANE_TOOLS\lan-lobby-kit   @ 6bc13faf (== v1.0.0)
  rendered frame host00000070.png  1280x720, 102,545 B
```

Retained unmodified at `review/phase2/lan-lobby-kit-source-1280x720.png`
(`review/` is gitignored, so the source stays out of the repository).

**Verified unmodified.** The source SHA-256 was recorded before and after the
copy step and was identical:

```
C63FA53806D39B18D9A14D151AFAE78059B1E34349BEFA972954E1D21481D1DF
```

### The captured state

The frame shows the host lobby with the session open and **not** started, which
is the state that best represents the product:

- The top accent bar is still the cyan `ACCENT` token, i.e. the lobby is open
  and the session has not begun. Frames 83 and later were rejected because the
  bar flips to the green `SUCCESS` token once the session starts.
- All **four** roster rows are present and every one is marked ready: exactly
  four `SUCCESS`-coloured ready-marker clusters were measured, evenly spaced at
  y = 219, 302, 385 and 468 — one per row.
- `Start` is enabled and carries the accent as the single highlighted action,
  with `Ready` stepped back, which is the product's intended button hierarchy
  once everyone is ready.
- The amber "waiting" block-reason line is absent, matching the released
  behaviour that clears the reason once Start becomes enabled.

Frame 70 was chosen from the middle of the longest visually stable plateau
(66–73), clear of the earlier layout ramp and of the developer-log toggle that
follows.

All four peers also passed the project's own showcase validation in the same
run — host 581 checks, each client 381, zero failures and zero script errors —
so the captured pixels are a state the release genuinely renders.

### Transformations applied

| Step | Detail |
| --- | --- |
| Crop | **None** |
| Resize | 1080px and 640px wide (from 1280px) |
| Format | WebP, quality 82 / 80 |

No crop was taken because the MovieWriter captures the render buffer, so there
is no window chrome to trim, and the source is already exactly 16:9 — the same
aspect as the product card's fixed media box. Cropping to remove the 25px strip
of uniform background at the bottom would have made the image wider than 16:9
and forced `object-fit: cover` to cut product content instead.

The alpha channel is absent: the capture is a plain opaque render.

### Deliberately NOT done

No AI reconstruction or upscaling. No UI inserted, removed or repositioned. No
players, names, badges, ready states or controls faked, added or removed to
improve the shot. Nothing painted over the product. The four-player roster and
the highlighted `Start` control are exactly what the release renders under its
own test drive, and no frame was composited from more than one run.

### Resulting size

| File | Dimensions | Size | Saving vs source PNG |
| --- | --- | --- | --- |
| `lan-lobby-kit-1080.webp` | 1080x608 | 26,234 B | 74.4% |
| `lan-lobby-kit-640.webp` | 640x360 | 11,998 B | 88.3% |

Source PNG was 102,545 B.

---

## Note on superseded captures

Earlier drafts of this site carried no LAN Lobby Kit screenshot, because the
only captures in the workspace were from **Phase 4B** while the shipped release
is **v1.0.0**. Phase 4C changed lobby states, component hierarchy, the
responsive window layout, the started state, the button hierarchy and added the
motion system, so a Phase 4B image would have misrepresented the product. Those
Phase 4B frames were **not** used here, and the capture above was taken from the
release instead.

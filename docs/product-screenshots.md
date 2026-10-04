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

## LAN Lobby Kit — no screenshot published

The Myrelvane LAN Lobby Kit card uses a designed text panel instead of an
image. This was a deliberate decision, not an oversight.

Workspace captures of the lobby UI do exist, but all of them are from
**Phase 4B**. The shipped release is **v1.0.0**, which includes the Phase 4C
rework — per the project's own changelog, Phase 4C changed lobby states,
component hierarchy, the responsive window layout, the started state, the
button hierarchy and added the whole motion system.

The Phase 4C visual-review folder retained its capture *logs* but no images,
so no capture of the released UI exists anywhere in the workspace.

Publishing a Phase 4B capture as v1.0.0 would therefore misrepresent the
product. Under the Phase 1 rules, a well-designed text panel is the correct
choice until authentic captures of the current build exist.

**When captures of the released build become available,** add them to
`public/assets/tools/`, set `image` on the `lan-lobby-kit` record in
`src/data/products.ts`, and record the provenance here.

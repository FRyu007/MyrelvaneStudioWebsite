# Brand asset provenance

Ownership audit for the brand marks shipped in `public/`. The rule is the same
one that governs product screenshots: nothing is published unless it is clearly
Myrelvane-owned.

**Nothing in this file is deployed.** `docs/` is never copied into `dist/`, so
these findings stay internal while the assets they describe are public.

---

## `public/favicon.svg` — RETAINED, ownership established

**Decision: kept unchanged. No replacement was necessary.**

### What the audit found

The repository's history matters here, because the file has two distinct
versions and the first one was **not** ours:

| Commit | Date | Favicon content |
| --- | --- | --- |
| `c16fa5e` `chore(foundation)` | 2026-10-04 | **Astro's default scaffold logo** — a single 128x128 path, black with a `prefers-color-scheme: dark` white override |
| `a9b1ddc` `feat(home)` | 2026-10-04 | The current Myrelvane mark — two rounded rects and one stroked polyline |

So the scaffold shipped Astro's trademark as the favicon, and commit `a9b1ddc`
replaced it. The audit's substantive finding is therefore not about the current
file but about confirming the current file is genuinely the replacement and not
a derivative of the artwork it replaced. There is no shared geometry, no shared
viewBox, and no shared colour between the two versions.

### Basis for the ownership conclusion

1. **Authored in this repository.** The file was created by commit `a9b1ddc`,
   authored by `FRyu007 <96279794+FRyu007@users.noreply.github.com>`, the
   repository owner. It was not copied in from an external location: the file's
   only other appearances on this machine are this repository's own working copy
   and a Kilo agent worktree of the same repository.
2. **Trivially original geometry.** The entire mark is three primitives: two
   `rect` elements and one `path` consisting of four straight line segments with
   round caps. The path data is a symmetric zig-zag, which is the most generic
   construction available and carries no distinctive shape.
3. **Colours are this project's own tokens.** Every colour in the file is a
   literal already declared in `src/styles/tokens.css`:

   | Value | Token |
   | --- | --- |
   | `#0b0e14` | `--color-background` |
   | `#141a24` | `--color-surface` |
   | `#4cc9f0` | `--color-accent` |

   The accent value is the same cyan used by the header wordmark's square
   (`background-color: var(--color-accent)` in `SiteHeader.astro`), so the
   favicon is built from the site's own visual language rather than an outside
   palette.
4. **No third-party dependencies.** No icon pack, no font glyph, no embedded
   bitmap, no external reference or `@font-face`, and no copied logo. There is
   no licence obligation attached to the file.
5. **It is the only SVG in `public/`.** A scan of the published directory found
   no other vector asset that could carry unattributed artwork. The remaining
   published images are the two product screenshots, whose provenance is
   recorded separately in [`product-screenshots.md`](product-screenshots.md).
6. **Documented as ours at the time.** `README.md` records the swap as
   "a Myrelvane-branded favicon, replacing the default Astro branding", and
   `BaseLayout.astro` states that the bundled `.ico` was the off-brand Astro
   logo. The current SVG is referenced as the only icon, with no legacy `.ico`
   fallback carried.

### Stated limitation

The evidence is Git history plus the file's own construction. There is no
separate signed authorship attestation or dated provenance record, because a
solo-owned repository has no external registry to hold one. For this repository,
the commit trail authored by the owner is the authoritative record, and it is
consistent and complete: the file was authored here, it is trivial geometry, and
it is built from the project's own tokens.

### Verification

Current file: 722 bytes, SHA-256
`F9E684C222B8C40AA496D004BF0873E656C51265B78A1833328D65E0C6031A5A`.

Re-run this audit if the file is ever replaced, if the project gains a second
brand asset, or before any licence-sensitive use such as a trademark filing.

---

## Brand marks that deliberately do not exist

- **No logo lockup file.** The wordmark is live text (`SITE_NAME` in
  `src/data/site.ts`) set in the system font stack, so there is no separate logo
  artwork to own or license.
- **No `og:image`.** Deferred until a domain exists, because a share image
  requires an absolute URL to be useful. It will need the same audit before it
  ships.
- **No webfont.** Typography uses the system font stack, so there is no font file
  and no font licensing question.
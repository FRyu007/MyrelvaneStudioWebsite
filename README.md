# Myrelvane Studio Website

Official website for **Myrelvane Studio** — original games and reusable
developer tools.

Static-first [Astro](https://astro.build) site, deployed to **Cloudflare
Workers Static Assets**. No server runtime, no database, no auth.

---

## Status: Phase 1 — Brand and real homepage

The site now has a real public front page. It is **built and validated but not
deployed** — there is no Cloudflare account, no domain, and no GitHub remote.

What Phase 1 added:

- A real homepage: hero, featured tools, and teasers for Games, Devlog and
  Support
- The studio wordmark and a Myrelvane-branded favicon, replacing the default
  Astro branding
- A centralised product catalogue (`src/data/products.ts`) describing the two
  publicly released tools, rendered on both the homepage and `/tools` so the
  two can never disagree
- An authentic product screenshot for Myrelvane Game Settings Kit, cropped and
  compressed from the project's own release-review evidence
- Real About, Games, Support and Devlog pages

**Still not true:** no X account, no games announced, no devlog posts, no
support or payment options. Those are stated plainly on the site rather than
filled with placeholders.

The itch.io store links are live: the official studio page in the footer, and a
per-tool "View on itch.io" CTA on both released products on the homepage and
`/tools`.

### Public-content policy

This site is public-facing. Only information already intended to be public
belongs in `src/data/` or in page copy. Never add internal roadmap items,
financial targets, hardware notes, repository paths, unpublished milestones, or
AI/coding workflow details. Automated checks in CI should enforce this — see
[Validation](#validation).

### Screenshots must be authentic

Only real product screenshots may be published, and every one must be recorded
in [`docs/product-screenshots.md`](docs/product-screenshots.md) with its source
path and the exact transformations applied. A tool with no authentic capture of
its **released** build gets a designed text panel instead of an image — never a
fabricated, reconstructed or superseded capture. The LAN Lobby Kit is currently
in that state; the reasoning is documented.

## Stack

| Concern | Choice | Why |
| --- | --- | --- |
| Framework | Astro 7 (static output) | Ships zero JS by default; content collections later |
| Language | TypeScript (`astro/tsconfigs/strict`) | Type safety across components and data |
| Styling | Plain CSS + custom properties | No framework, no build step, full design control |
| Client JS | One small inline script (mobile nav toggle only) | Everything else is static HTML |
| Images | WebP, hand-optimised once at authoring time | No runtime image pipeline needed |
| Hosting | Cloudflare Workers Static Assets | Static upload of `dist/`; no Worker runtime needed |
| Package manager | npm | Generates and commits `package-lock.json` |

Deliberately **not** used: React, Vue, Svelte, Tailwind, any UI framework, any
runtime dependency beyond Astro itself, any database, any server-side auth.

## Requirements

- **Node.js** >= 22.12.0 (developed against 24.x LTS)
- **npm** >= 10

## Local setup

```bash
npm install
```

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Dev server at `http://localhost:4321` with hot reload |
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Serve the built `dist/` locally to verify output |
| `npm run check` | `astro check` — TypeScript and Astro diagnostics |
| `npm run cf:dry-run` | Validate the Wrangler config and asset upload **without deploying** |
| `npm run cf:deploy` | Deploy to Cloudflare. **Never run — not published.** |
| `npm run cf:dev` | Wrangler's local Workers runtime for asset testing |

Run `npm run check` before committing — it is the project's type gate.

## Project structure

```
.
├─ docs/
│  └─ product-screenshots.md   # Provenance for every published image
├─ public/
│  ├─ assets/tools/            # Optimised product screenshots (WebP)
│  └─ favicon.svg              # Myrelvane mark
├─ review/                     # Local validation screenshots (gitignored)
├─ src/
│  ├─ components/              # SiteHeader, SiteFooter, PageHeader,
│  │                           #   ProductCard, SectionHead│  ├─ layouts/                 # BaseLayout — the one global document shell
│  ├─ pages/                   # File-based routes
│  ├─ styles/                  # tokens.css (variables) + global.css (reset + primitives)
│  └─ data/                    # site.ts, navigation.ts, products.ts
├─ astro.config.mjs
├─ wrangler.jsonc
├─ package.json
└─ package-lock.json
```

**`public/` vs `src/`:** files in `public/` are copied verbatim into `dist/`
with no hashing or processing — use it only when a stable URL matters
(favicons, downloads, `robots.txt`). Anything that should be bundled or
fingerprinted belongs in `src/` and gets imported by a component.

**Never put internal paths or notes in `public/`.** Everything there is served
publicly. Provenance notes belong in `docs/`.

## Routes

| Route | Page |
| --- | --- |
| `/` | Home |
| `/games` | Games |
| `/tools` | Developer Tools |
| `/devlog` | Devlog |
| `/support` | Support Myrelvane |
| `/about` | About |

Navigation is driven by `src/data/navigation.ts`. Adding a route means adding
one entry there and one file in `src/pages/` — the header, mobile menu, and
active-state highlighting all follow automatically.

## Styling system

Two layers, imported once in `src/layouts/BaseLayout.astro`:

1. **`src/styles/tokens.css`** — the single source of truth. Every colour,
   spacing step, radius, content width, type size, shadow and motion duration
   is declared here as a CSS custom property.
2. **`src/styles/global.css`** — reset, base element defaults, and shared
   primitives (`.container`, `.section`, `.button`, `.panel`, `.eyebrow`,
   `.skip-link`).

**Convention: no arbitrary values.** If a page needs a colour, size or spacing
step that does not exist, add a semantic token to `tokens.css` first. Hardcoded
literals in components are the thing to avoid.

Colours are the exact Myrelvane palette shared with our Godot products
(`MyrelvanePalette`), so the site reads as the same studio as the tools and
games: deep navy-charcoal base, lifted surfaces, cyan primary accent,
restrained violet secondary, soft off-white text. Accents are used sparingly
and there is no glow — it should read as a professional indie studio, not
cyberpunk.

Typography uses a **system font stack**. No webfonts are downloaded or bundled,
so there is no licensing question and no font payload.

### Breakpoints

| Query | Behaviour |
| --- | --- |
| base (mobile first) | Menu collapsed behind a toggle button; cards stack |
| `min-width: 40em` (640px) | Product cards go two-up |
| `min-width: 52em` (832px) | Inline horizontal navigation, toggle hidden |
| `max-width: 40em` | Product card CTAs grow to a 44px touch target |
| `max-width: 30em` (480px) | Footer stacks to a single column |
| `max-width: 26em` (416px) | Home hero buttons go full-width and stack |

Fluid `clamp()` type sizes, a single fluid `--gutter`, and
`repeat(auto-fit, minmax(min(100%, 24rem), 1fr))` for the card grid handle
everything between those points, so there is no per-breakpoint spacing to
maintain.

### Type scale

One role per tier, so meaning stays consistent across pages:

| Role | Token | Desktop | Mobile |
| --- | --- | --- | --- |
| Hero heading | `--text-hero` | 60px | 37px |
| Page title | `--text-title` | 40px | 28px |
| Section heading (`h2`) | `--text-heading` | 24px | 20px |
| Card title (`h3`) | `--text-subheading` | 17px | 17px |
| Body | `--text-body` | 16px | 16px |
| Small | `--text-small` | 14px | 14px |
| Brand label / eyebrow | `--text-brand` | 13px | 13px |

`h1 > h2 > h3` is a strict visual decrease, verified in a real browser rather
than assumed.

## Accessibility baseline

- Semantic landmarks: `header`, `nav`, `main`, `footer`, with the nav labelled
- Skip link to `#main-content` as the first focusable element
- One consistent `:focus-visible` ring on every interactive element
- Active route marked with `aria-current="page"` **and** a visible underline,
  so state is never communicated by colour alone
- Heading hierarchy: one `<h1>` per page, then `h2`/`h3` in order, with no
  skipped levels
- Product status is a text label plus a shape, never colour alone
- Every `<img>` has descriptive alt text and explicit `width`/`height`, so a
  screenshot is described for screen readers and cannot cause layout shift
- The text panel used in place of a missing screenshot carries `role="img"` and
  an `aria-label`, so it is not read as an unlabelled gap
- Mobile menu is a real `<button>` with `aria-expanded` / `aria-controls`,
  closes on `Escape` and returns focus to the toggle, and uses `display: none`
  when closed so links leave the tab order
- Every interactive target is at least 24x24 CSS px; primary mobile targets are
  44px
- Reduced-motion honoured globally via `prefers-reduced-motion`
- Contrast verified against WCAG: body text `#e6edf5` on `#0b0e14` is 16.4:1,
  secondary text `#9fb0c4` is 8.7:1, muted text `#8296ac` is 6.4:1, and every
  text pair clears the 4.5:1 AA threshold. Interactive control boundaries use
  `--color-border-interactive` (`#51698c`) at 3.45:1, clearing the 3:1
  non-text requirement of WCAG 1.4.11

Layout is built mobile-first with fluid `clamp()` sizing and a single fluid
gutter, so no fixed width can overflow a narrow viewport.

## Validation

Phase 1 closed the "no browser available" gap from Phase 0. **Brave Browser is
already installed on the studio machine**, so real rendering validation runs
against it — no browser is downloaded and the real Brave profile, extensions
and bookmarks are never touched (Playwright launches Brave with its own
throwaway profile).

Three suites are run against a local `astro preview` build:

| Suite | What it proves |
| --- | --- |
| Responsive / a11y | No horizontal overflow at 1920x1080, 1280x720, 960x540, 390x844; mobile menu opens, closes on `Escape`, returns focus, and does not overflow when open; keyboard tab order and focus rings; tap-target sizes; zero console errors |
| Design audit | Reads the *computed* styles and geometry of the live page: type scale ordering, brand colours actually applied, grid column counts, 16:9 media ratios, image load state, card footer alignment, gradient restraint, no running animations |
| Content / SEO | No local paths, workspace names or internal class names in built HTML; no invented outbound links; no payment provider; no fabricated metrics or testimonials; one `h1` and no heading-level jumps per route; alt text and image dimensions; title/description/OG tags |

Screenshots land in `review/` (gitignored) and are regenerated on demand.
`npm run check` plus `npm run build` remain the type and build gates.

## SEO

`BaseLayout.astro` centralises metadata: `lang="en"`, a site-wide title and
description default, Open Graph and Twitter tags, and a `head` slot for
page-specific additions.

**No domain is configured yet.** `site` in `astro.config.mjs` is deliberately
empty, so the canonical and `og:url` tags are *omitted* rather than pointing at
a URL we do not own. Setting `site` to the real origin in `astro.config.mjs`
enables them with no template changes.

### Outbound links

Every external URL lives in `src/data/` — never in a template. There are
exactly three, all supplied by the studio:

| URL | Where it renders |
| --- | --- |
| `https://myrelvanestudio.itch.io/` | Footer, on every page |
| `https://myrelvanestudio.itch.io/myrelvane-lan-lobby-kit` | "View on itch.io" CTA on the LAN Lobby card |
| `https://myrelvanestudio.itch.io/myrelvane-game-settings-kit` | "View on itch.io" CTA on the Game Settings card |

All three open in a new tab with `rel="noopener noreferrer"` (the footer link
additionally carries `rel="me"`). Store CTA accessible names are made unique by
appending the product name, so "View on itch.io" is never ambiguous when both
cards are on the same page.

**X is intentionally still unset** because the studio has not supplied a
handle. It renders as inert text, never as a link. Do not guess one.

Adding a link means adding an entry to `src/data/site.ts` or
`src/data/products.ts`; a `null` URL always degrades to plain text rather than
emitting a dead anchor.

## Deployment (Cloudflare Workers Static Assets)

`wrangler.jsonc` configures a static-assets-only Worker:

```jsonc
{
  "name": "myrelvane-studio",
  "compatibility_date": "2026-10-04",
  "assets": { "directory": "./dist" }
}
```

There is **no `main` entry**, so no Worker runtime script is required. The build
output in `dist/` is uploaded as static assets.

```bash
npm run build
npm run cf:dry-run    # validates config + assets, uploads nothing
npm run cf:deploy     # actual deployment
```

**The site has never been deployed.** No Cloudflare account has been
authenticated or created. Before the first real deploy you will need to
authenticate (`wrangler login` or a `CLOUDFLARE_API_TOKEN` environment
variable) and decide on a domain. Never commit credentials — `.env` and
`.env.*` are gitignored.

## Performance

The whole site is static HTML plus one stylesheet and one small inline module
script for the mobile menu. There is **no framework runtime, no external
JavaScript bundle, and no client hydration**.

Current production build:

| Asset | Size |
| --- | --- |
| `_astro/*.css` (one stylesheet) | ~11.9 KB |
| Inline module script | ~0.5 KB |
| `game-settings-kit-1080.webp` | 22.3 KB |
| `game-settings-kit-640.webp` | 11.1 KB |
| `favicon.svg` | 0.7 KB |

Total shipped payload is roughly 45 KB. No analytics, no trackers, no cookies,
and therefore no cookie banner. Images are `loading="lazy"` and carry explicit
dimensions.

## Future sections

Planned, in rough priority order:

1. **X account** — supply the real handle; it stays unset until then
2. **Devlog content collection** — real posts as Markdown with dates; this is
   the case where a content collection earns its keep
3. **Authentic LAN Lobby screenshot** — capture the released v1.0.0 UI and
   replace the text panel
4. **Games content** — only once something is genuinely ready to announce
5. **Open Graph image** — a real share card, once the domain exists
6. **Domain and deployment** — buy a domain, set `site`, add `sitemap.xml` and
   `robots.txt`, then the first deployment
7. **Optional** — webfont, dark/light toggle, localisation

## License

Not yet declared. Add a `LICENSE` file before publishing.

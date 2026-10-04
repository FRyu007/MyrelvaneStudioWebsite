# Myrelvane Studio Website

Official website for **Myrelvane Studio** — original games and reusable
developer tools.

Static-first [Astro](https://astro.build) site, deployed to **Cloudflare
Workers Static Assets**. No server runtime, no database, no auth.

---

## Status: Phase 0 — Foundation

This repository is currently at **Phase 0**. That means the site is a
structural and visual foundation only: a working shell, a design token system,
navigation, and placeholder pages. **There is no real content yet** — no games
listed, no tools listed, no devlog posts, no support options, and no social
links. Placeholder pages say so plainly rather than showing invented content.

Do not treat any page copy here as final.

## Stack

| Concern | Choice | Why |
| --- | --- | --- |
| Framework | Astro 7 (static output) | Ships zero JS by default; content collections later |
| Language | TypeScript (`astro/tsconfigs/strict`) | Type safety across components and data |
| Styling | Plain CSS + custom properties | No framework, no build step, full design control |
| Client JS | One small inline script (mobile nav toggle only) | Everything else is static HTML |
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
| `npm run cf:deploy` | Deploy to Cloudflare. **Not run in Phase 0.** |
| `npm run cf:dev` | Wrangler's local Workers runtime for asset testing |

Run `npm run check` before committing — it is the project's type gate.

## Project structure

```
.
├─ public/
│  ├─ assets/            # Unprocessed static files, served from site root
│  ├─ favicon.ico
│  └─ favicon.svg
├─ src/
│  ├─ components/        # SiteHeader, SiteFooter, PageHeader, PlaceholderPanel
│  ├─ layouts/           # BaseLayout — the one global document shell
│  ├─ pages/             # File-based routes
│  ├─ styles/            # tokens.css (variables) + global.css (reset + primitives)
│  └─ data/              # site.ts (metadata, socials) + navigation.ts (nav links)
├─ astro.config.mjs
├─ wrangler.jsonc
├─ package.json
└─ package-lock.json
```

**`public/` vs `src/`:** files in `public/` are copied verbatim into `dist/`
with no hashing or processing — use it only when a stable URL matters
(favicons, downloads, `robots.txt`). Anything that should be bundled or
fingerprinted belongs in `src/` and gets imported by a component.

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
| base (mobile first) | Menu collapsed behind a toggle button |
| `min-width: 52em` (832px) | Inline horizontal navigation, toggle hidden |
| `max-width: 30em` (480px) | Footer stacks to a single column |
| `max-width: 26em` (416px) | Home hero buttons go full-width and stack |

Fluid `clamp()` type sizes and a single fluid `--gutter` handle everything
between those points, so there is no per-breakpoint spacing to maintain.

## Accessibility baseline

- Semantic landmarks: `header`, `nav`, `main`, `footer`, with the nav labelled
- Skip link to `#main-content` as the first focusable element
- One consistent `:focus-visible` ring on every interactive element
- Active route marked with `aria-current="page"` **and** a visible underline,
  so state is never communicated by colour alone
- Heading hierarchy: one `<h1>` per page, then `h2`/`h3` in order
- Mobile menu is a real `<button>` with `aria-expanded` / `aria-controls`,
  closes on `Escape` and returns focus to the toggle, and uses `display: none`
  when closed so links leave the tab order
- Reduced-motion honoured globally via `prefers-reduced-motion`
- Contrast verified against WCAG: body text `#e6edf5` on `#0b0e14` is 16.4:1,
  secondary text `#9fb0c4` is 8.7:1, muted text `#8296ac` is 6.4:1, and every
  text pair clears the 4.5:1 AA threshold. Interactive control boundaries use
  `--color-border-interactive` (`#51698c`) at 3.45:1, clearing the 3:1
  non-text requirement of WCAG 1.4.11

Layout is built mobile-first with fluid `clamp()` sizing and a single fluid
gutter, so no fixed width can overflow a narrow viewport.

## SEO

`BaseLayout.astro` centralises metadata: `lang="en"`, a site-wide title and
description default, Open Graph and Twitter tags, and a `head` slot for
page-specific additions.

**No domain is configured yet.** `site` in `astro.config.mjs` is deliberately
empty, so the canonical and `og:url` tags are *omitted* rather than pointing at
a URL we do not own. Setting `site` to the real origin in `astro.config.mjs`
enables them with no template changes.

Social links in `src/data/site.ts` are `null`. The footer renders them as plain
text instead of links, so there are no dead or invented outbound URLs.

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

**Phase 0 has not deployed, and no Cloudflare account has been authenticated or
created.** Before the first real deploy you will need to authenticate
(`wrangler login` or a `CLOUDFLARE_API_TOKEN` environment variable) and decide
on a domain. Never commit credentials — `.env` and `.env.*` are gitignored.

## Future sections

Planned, in rough priority order:

1. **Real Games content** — game entries with screenshots, platform, and
   store links; likely as a content collection
2. **Real Developer Tools content** — each tool with purpose, supported Godot
   version, and a download source
3. **Devlog** — needs Astro content collections with a post schema
4. **Support page** — real options only; no payment provider is integrated
5. **About page** — studio background and current focus
6. **Social links** — itch.io and X, once those accounts exist
7. **SEO completion** — domain, `sitemap.xml`, `robots.txt`, Open Graph image
8. **Optional** — webfont, dark/light toggle, localisation

## License

Not yet declared. Add a `LICENSE` file before publishing.

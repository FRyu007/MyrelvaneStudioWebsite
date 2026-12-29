# MYRELVANE STUDIO + VYRELM

This static Astro website serves the MYRELVANE STUDIO site at `/` and the
VYRELM browser game portal at `/vyrelm/`. The VYRELM catalog is informational;
its listed games are not playable yet.

## Run locally

Requires Node.js 22.12.0 or newer and npm.

```sh
npm install
npm run dev
```

Astro prints the local address in the terminal. Use `npm run check` for
Astro/TypeScript diagnostics and `npm run build` to generate the static site in
`dist/`.

## Routes

- Studio: `/`, `/games/`, `/tools/`, `/about/`, `/support/`, and `/devlog/`
- VYRELM: `/vyrelm/`, `/vyrelm/games/`, and `/vyrelm/about/`

The Studio Devlog uses Astro content collections. VYRELM game records are kept
in `src/data/games.ts`; its catalog search and category filters run in the
browser without a frontend framework.

The dependency audit and unresolved development-tooling advisories are
documented in [`docs/dependency-audit.md`](docs/dependency-audit.md).

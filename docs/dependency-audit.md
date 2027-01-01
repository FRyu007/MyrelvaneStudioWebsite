# Dependency security audit

Fresh audit of the production-branch lockfile on 2027-01-01, after
`npm ci`, using npm 11.17.0 and Node.js 24.19.0. Astro remains pinned at
7.5.4.

```text
npm audit             8 vulnerable package nodes: 3 moderate, 5 high
npm audit --omit=dev  0 vulnerabilities
```

The eight-node total is npm's dependency-node summary, not the number of
distinct advisories. The full report contains 13 GHSA advisories affecting
three leaf packages; the other five flagged nodes inherit those findings
through their dependency paths.

## Advisory details

| Advisory | Affected package and installed version | Severity | Vulnerable range | Patched version | Dependency path and application use |
|---|---|---:|---|---|---|
| [GHSA-4x64-245j-54h4](https://github.com/advisories/GHSA-4x64-245j-54h4) — raw CSS structural delimiters in selectors | `css-what@7.0.0` | Moderate | `>=3.0.0 <8.1.0` | `8.1.0` | Astro → SVGO → css-select → css-what; build tooling only. |
| [GHSA-2xp8-p559-r942](https://github.com/advisories/GHSA-2xp8-p559-r942) — deeply nested selector parser stack overflow | `css-what@7.0.0` | Moderate | `>=2.0.0 <8.1.0` | `8.1.0` | Astro → SVGO → css-select → css-what; build tooling only. |
| [GHSA-9j36-46c5-8qff](https://github.com/advisories/GHSA-9j36-46c5-8qff) — deeply nested selector serialization stack overflow | `css-what@7.0.0` | Moderate | `>=3.0.0 <8.1.0` | `8.1.0` | Astro → SVGO → css-select → css-what; build tooling only. |
| [GHSA-42h4-gpjh-8xhf](https://github.com/advisories/GHSA-42h4-gpjh-8xhf) — excessive CPU in `removeSubsets()` | `domutils@3.2.2` | High | `>=1.3.0 <=4.0.2` | `4.1.0` | Astro → SVGO → css-select → domutils; build tooling only. |
| [GHSA-qx47-vpjg-465w](https://github.com/advisories/GHSA-qx47-vpjg-465w) — quadratic `find()`/`findAll()` on nested documents | `domutils@3.2.2` | Moderate | `>=3.1.0 <=4.0.2` | `4.1.0` | Astro → SVGO → css-select → domutils; build tooling only. |
| [GHSA-f3vc-4w2g-4762](https://github.com/advisories/GHSA-f3vc-4w2g-4762) — text extraction stack overflow on nested documents | `domutils@3.2.2` | Moderate | `>=1.1.0 <=4.0.2` | `4.1.0` | Astro → SVGO → css-select → domutils; build tooling only. |
| [GHSA-5pwf-qwq7-cwxj](https://github.com/advisories/GHSA-5pwf-qwq7-cwxj) — stack overflow in `findOne()`, `existsOne()` and `getElementById()` | `domutils@3.2.2` | Moderate | `>=1.0.0 <=4.0.2` | `4.1.0` | Astro → SVGO → css-select → domutils; build tooling only. |
| [GHSA-pvqx-4ghw-x6gp](https://github.com/advisories/GHSA-pvqx-4ghw-x6gp) — quadratic position comparison on nested nodes | `domutils@3.2.2` | Moderate | `>=1.5.0 <=4.0.2` | `4.1.0` | Astro → SVGO → css-select → domutils; build tooling only. |
| [GHSA-67qx-9g9r-35qr](https://github.com/advisories/GHSA-67qx-9g9r-35qr) — nested feed items multiply media objects | `domutils@3.2.2` | High | `>=2.8.0 <=4.0.2` | `4.1.0` | Astro → SVGO → css-select → domutils; build tooling only. The site has no feed-processing service. |
| [GHSA-rx28-c24h-x234](https://github.com/advisories/GHSA-rx28-c24h-x234) — retained WebSocket buffers can exhaust memory | `ws@8.23.1` | High | `>=8.0.0 <8.23.2` | `8.23.2` | Wrangler → Miniflare → ws; local Worker tooling only. |
| [GHSA-w7p6-25gg-jppr](https://github.com/advisories/GHSA-w7p6-25gg-jppr) — WebSocket frame parsing can throw an uncaught `TypeError` | `ws@8.23.1` | High | `>=8.0.0 <8.23.2` | `8.23.2` | Wrangler → Miniflare → ws; local Worker tooling only. |
| [GHSA-8862-65x6-997w](https://github.com/advisories/GHSA-8862-65x6-997w) — decompression may continue after payload limit is exceeded | `ws@8.23.1` | High | `>=8.0.0 <8.23.4` | `8.23.4` | Wrangler → Miniflare → ws; local Worker tooling only. |
| [GHSA-25qv-j4h4-x525](https://github.com/advisories/GHSA-25qv-j4h4-x525) — WebSocket frame parsing can block the event loop | `ws@8.23.1` | High | `>=8.0.0 <8.23.4` | `8.23.4` | Wrangler → Miniflare → ws; local Worker tooling only. |

## Dependency nodes and exposure

All eight flagged nodes are development dependencies; none is part of the
production dependency graph or generated static assets. `npm explain` confirmed
these installed paths:

| Flagged package node | Installed version | npm severity | Dependency path |
|---|---:|---:|---|
| `astro` | `7.5.4` | Moderate | Root development dependency; inherits the SVGO findings below. |
| `css-select` | `6.0.0` | High | Astro → SVGO → css-select; inherits css-what and domutils findings. |
| `css-what` | `7.0.0` | Moderate | Astro → SVGO → css-select → css-what. |
| `domutils` | `3.2.2` | High | Astro → SVGO → css-select → domutils. |
| `miniflare` | `5.20261217.1` | High | Wrangler → Miniflare; inherits the ws findings below. |
| `svgo` | `4.1.0` | Moderate | Astro → SVGO; inherits css-select/css-what findings. |
| `wrangler` | `4.177.0` | High | Root development dependency; inherits the Miniflare/ws findings. |
| `ws` | `8.23.1` | High | Wrangler → Miniflare → ws. |

The application source does not import these packages directly and contains no
WebSocket service. Its two SVG favicons are in `public/`, so Astro copies them
as static assets. The dependency graph establishes potential use by the Astro
build and local Wrangler/Miniflare tooling; this audit did not establish that
the specific vulnerable routines execute during the current build. These
findings remain relevant to the development/build environment even though
visitors cannot invoke them through the deployed static site.

## Remediation status

No dependency or lockfile change was made. The affected parents constrain
`css-what` to `^7.0.0`, `domutils` to `^3.2.2`, and Miniflare pins `ws` to
`8.23.1`. The audited fix suggestions require downgrading Astro from 7.5.4 to
5.15.9 or Wrangler from 4.177.0 to 3.107.3, both major downgrades. No compatible
lockfile-only fix was identified; no overrides, framework downgrade, or forced
audit fix was used.

The production-only audit returned zero findings, but the development/build
toolchain findings remain unresolved. Do not interpret the production-only
result as an all-dependencies security clearance.

`npm ci` warned that the `workerd@1.20261217.1` postinstall script is not
allow-listed by the existing `allowScripts` configuration. It was not
authorized. No deployment was performed during this audit.

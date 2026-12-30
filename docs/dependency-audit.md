# Dependency security audit

The unified install was audited after generating the single `package-lock.json`
with Astro pinned to 7.5.4. The installed versions in the affected chain are:

```text
astro@7.5.4
└─ svgo@4.1.0
   └─ css-select@6.0.0
      ├─ css-what@7.0.0
      └─ domutils@3.2.2
```

`npm audit` reports five affected package nodes (three moderate and two high)
and nine advisory entries. The advisory IDs apply to `css-what` and `domutils`;
Astro, SVGO, and css-select appear in the report because they lead to those
transitive packages, not because this audit identified separate advisories for
those parent packages.

| Advisory | Affected package and installed version | Severity | Affected range | Patched version exists | Safe npm fix | Exposure |
|---|---|---:|---|---|---|---|
| [GHSA-4x64-245j-54h4](https://github.com/advisories/GHSA-4x64-245j-54h4) — selector delimiter injection in consumers | Transitive `css-what@7.0.0` | Moderate | `>=3.0.0 <8.1.0` | `css-what@8.1.0` | No; npm only offers Astro 5.15.9, a major downgrade | Build-time selector processing; no affected package is shipped to visitors. |
| [GHSA-2xp8-p559-r942](https://github.com/advisories/GHSA-2xp8-p559-r942) — deeply nested selectors can overflow the parser stack | Transitive `css-what@7.0.0` | Moderate | `>=2.0.0 <8.1.0` | `css-what@8.1.0` | No; npm only offers Astro 5.15.9, a major downgrade | Build-time selector parsing; no affected package is shipped to visitors. |
| [GHSA-9j36-46c5-8qff](https://github.com/advisories/GHSA-9j36-46c5-8qff) — deeply nested selector AST serialization can exhaust the stack | Transitive `css-what@7.0.0` | Moderate | `>=3.0.0 <8.1.0` | `css-what@8.1.0` | No; npm only offers Astro 5.15.9, a major downgrade | Build-time selector serialization; no affected package is shipped to visitors. |
| [GHSA-42h4-gpjh-8xhf](https://github.com/advisories/GHSA-42h4-gpjh-8xhf) — excessive CPU in `removeSubsets()` with many nodes | Transitive `domutils@3.2.2` | High | `>=1.3.0 <=4.0.2` | `domutils@4.1.0` | No; npm only offers Astro 5.15.9, a major downgrade | Build-time document processing; requires crafted input to reach the affected function. |
| [GHSA-qx47-vpjg-465w](https://github.com/advisories/GHSA-qx47-vpjg-465w) — quadratic `find()`/`findAll()` on deeply nested documents | Transitive `domutils@3.2.2` | Moderate | `>=3.1.0 <=4.0.2` | `domutils@4.1.0` | No; npm only offers Astro 5.15.9, a major downgrade | Build-time document processing; requires crafted input to reach the affected function. |
| [GHSA-f3vc-4w2g-4762](https://github.com/advisories/GHSA-f3vc-4w2g-4762) — text extraction can overflow on deeply nested documents | Transitive `domutils@3.2.2` | Moderate | `>=1.1.0 <=4.0.2` | `domutils@4.1.0` | No; npm only offers Astro 5.15.9, a major downgrade | Build-time document processing; requires crafted input to reach the affected function. |
| [GHSA-5pwf-qwq7-cwxj](https://github.com/advisories/GHSA-5pwf-qwq7-cwxj) — stack overflow in `findOne()`, `existsOne()`, and `getElementById()` | Transitive `domutils@3.2.2` | Moderate | `>=1.0.0 <=4.0.2` | `domutils@4.1.0` | No; npm only offers Astro 5.15.9, a major downgrade | Build-time document processing; requires crafted input to reach the affected function. |
| [GHSA-pvqx-4ghw-x6gp](https://github.com/advisories/GHSA-pvqx-4ghw-x6gp) — quadratic position comparison for deeply nested nodes | Transitive `domutils@3.2.2` | Moderate | `>=1.5.0 <=4.0.2` | `domutils@4.1.0` | No; npm only offers Astro 5.15.9, a major downgrade | Build-time document processing; requires crafted input to reach the affected function. |
| [GHSA-67qx-9g9r-35qr](https://github.com/advisories/GHSA-67qx-9g9r-35qr) — nested feed items can multiply media objects | Transitive `domutils@3.2.2` | High | `>=2.8.0 <=4.0.2` | `domutils@4.1.0` | No; npm only offers Astro 5.15.9, a major downgrade | Build-time dependency; the site does not implement a feed-processing service. |

The patched transitive versions are outside the installed parents' declared
dependency ranges (`css-select@6.0.0` requires `css-what@^7.0.0` and
`domutils@^3.2.2`). No overrides or major framework downgrade were applied.
`npm audit --omit=dev` reports zero vulnerabilities. The affected chain is
development/build tooling and is not included in the generated static assets;
there is no server-side request path for visitors to exercise it. As with any
build tool, crafted source assets could matter if they reach an affected
operation during a build.

The install also warned that the `workerd@1.20261217.1` postinstall script is
not permitted by the existing `allowScripts` list. That script
(`node install.js`) was not authorized or executed. The platform binary was
already present, so Wrangler's local dry run and `wrangler dev` routing checks
succeeded without changing the script allowlist. No deployment was performed.

// @ts-check
import { defineConfig } from 'astro/config';

// https://astro.build/config
export default defineConfig({
  // Static output only. Phase 0 has no server runtime, no API routes and no
  // on-demand rendering, which keeps the Cloudflare deployment a pure
  // Static Assets upload.
  output: 'static',

  // `site` is intentionally unset: we do not own a domain yet. Leaving it
  // empty means BaseLayout omits the canonical and og:url tags rather than
  // emitting a URL we would have to correct later. Set it to the real origin
  // (e.g. 'https://myrelvane.studio') once the domain is purchased; no layout
  // change will be needed.
  // site: 'https://example.invalid',

  build: {
    // Emit `/games/index.html` rather than `/games.html`. Works out of the box
    // with Cloudflare Workers Static Assets and keeps URLs extension-free.
    format: 'directory',
  },

  devToolbar: {
    // Keep the dev server payload lean; Phase 0 does not need it.
    enabled: false,
  },
});

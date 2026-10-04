/**
 * Content collections.
 *
 * Astro 7 content-layer configuration. Verified against the installed
 * Astro 7.3.5: collections live in `src/content.config.ts` (the legacy
 * `src/content/config.ts` location is now an error), each collection requires an
 * explicit `loader`, and `glob` is exported from `astro/loaders`.
 *
 * One collection only. The devlog is authored prose with a date and a body,
 * which is exactly what a collection is for; the released-tool catalogue is
 * structured data rendered into two pages and stays in `src/data/products.ts`.
 *
 * `z` is imported from `astro/zod`, not from `astro:content`: Astro 7.3.5
 * deprecates the `astro:content` re-export and removes it in Astro 8.
 */
import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const devlog = defineCollection({
  loader: glob({ base: './src/content/devlog', pattern: '**/*.md' }),
  schema: z.object({
    /** Post title. Used as the entry's `<h1>` and in link text. */
    title: z.string(),
    /** One or two truthful sentences, reused as the meta description. */
    description: z.string(),
    /**
     * Publication date. Coerced from the ISO string in frontmatter so the value
     * is a real `Date` and cannot silently drift to a string at build time.
     */
    publishDate: z.coerce.date(),
    /** Optional edit date. Omitted when a post has not been revised. */
    updatedDate: z.coerce.date().optional(),
    /** Short topic labels shown on the index. */
    tags: z.array(z.string()).default([]),
    /**
     * Id of a record in `src/data/products.ts` this post is about. The article
     * route resolves it against the catalogue to render the store link, so the
     * official itch.io URL stays defined in exactly one place and is never
     * duplicated in Markdown or in a template.
     */
    productId: z.string().optional(),
    /**
     * Draft posts are excluded from the index and generate no route. The build
     * prints a loud warning if a draft is ever published by accident, which is
     * the intent: nothing ships half-written.
     */
    draft: z.boolean().default(false),
  }),
});

export const collections = { devlog };
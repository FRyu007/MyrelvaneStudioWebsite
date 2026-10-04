/**
 * Site-level configuration.
 *
 * PUBLIC-CONTENT POLICY
 * ---------------------
 * Compiled into public HTML. Keep everything here to information already
 * intended to be public. Never add internal roadmap items, financial targets,
 * hardware notes, repository paths, or workflow details.
 *
 * `url` is deliberately still empty: the site must not point at a domain we do
 * not yet own. It is filled in once the production domain is confirmed.
 *
 * Social and store links are only ever added here once the account actually
 * exists, so the footer never emits a link to a page that is not there. A
 * profile left `null` degrades to inert text instead of a dead link.
 */

/** Origin of the deployed site, without a trailing slash. Empty until owned. */
export const SITE_URL = '';

/** Studio name, used for the wordmark and the default document title. */
export const SITE_NAME = 'Myrelvane Studio';

/** Short studio descriptor, used under the wordmark where space allows. */
export const SITE_TAGLINE = 'Games & Developer Tools';

/** Title for the home page. Interior pages get their own, suffixed. */
export const HOME_TITLE = 'Myrelvane Studio — Games & Developer Tools';

/** Default meta description for pages that do not override it. */
export const SITE_DESCRIPTION =
  'Myrelvane Studio is an independent studio creating original games and practical tools for game developers.';

/**
 * The studio's itch.io page, where the released developer tools are sold.
 *
 * Declared once here and reused by the footer and the Support page so the
 * storefront URL is never written out in more than one place. Individual
 * product pages live in `src/data/products.ts`.
 */
export const STOREFRONT_URL = 'https://myrelvanestudio.itch.io/';

/**
 * External profiles. `null` means "not confirmed yet" and the footer renders a
 * plain, non-interactive label rather than a dead link.
 *
 * Every entry here is a real, confirmed account. Do not add a profile for an
 * account the studio has not created, and do not guess a handle.
 */
export interface SocialProfile {
  /** Visible label. */
  readonly label: string;
  /**
   * Absolute URL, or `null` when not confirmed. A `null` renders as inert text
   * so the site can never contain a dead link.
   */
  readonly url: string | null;
  /**
   * Extra context appended to the link's accessible name. Two entries reading
   * only "itch.io" would otherwise be indistinguishable to a screen reader.
   */
  readonly accessibleSuffix?: string;
}

export const SOCIAL_PROFILES: readonly SocialProfile[] = [
  {
    label: 'itch.io',
    url: STOREFRONT_URL,
    accessibleSuffix: ' — Myrelvane Studio store page',
  },
  {
    label: 'X',
    url: 'https://x.com/myrelvanestudio',
    /* "X" on its own gives a screen reader nothing to distinguish it from any
       other single-letter destination, so name the account. */
    accessibleSuffix: ' — Myrelvane Studio on X',
  },
];

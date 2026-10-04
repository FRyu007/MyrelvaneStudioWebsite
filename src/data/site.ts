/**
 * Site-level configuration.
 *
 * PUBLIC-CONTENT POLICY
 * ---------------------
 * Compiled into public HTML. Keep everything here to information already
 * intended to be public. Never add internal roadmap items, financial targets,
 * hardware notes, repository paths, or workflow details.
 *
 * Phase 1 deliberately leaves `url` empty and every social/store link unset.
 * The site must not point at a domain we do not yet own, and must not emit a
 * link to an account or store page that does not exist. Both are filled in
 * once real values are confirmed; the layout and footer degrade safely until
 * then.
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
 * External profiles. `null` means "not confirmed yet" and the footer renders a
 * plain, non-interactive label rather than a dead link.
 *
 * The X handle is unknown and must stay null until the studio supplies it.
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
    url: 'https://myrelvanestudio.itch.io/',
    accessibleSuffix: ' — Myrelvane Studio store page',
  },
  // The studio's X account has not been supplied, so this stays `null` and
  // renders as plain text. Do not guess a handle.
  { label: 'X', url: null },
];

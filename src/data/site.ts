/**
 * Site-level configuration.
 *
 * Phase 0 deliberately leaves `url` empty and every social link unset. The
 * site must not point at a domain we do not yet own, and must not emit links
 * to accounts that do not exist. Both are configured in Phase 1+ when the real
 * values are known; until then the layout degrades safely (see SiteFooter).
 */

/** Origin of the deployed site, without a trailing slash. Empty until owned. */
export const SITE_URL = '';

/** Studio name, used for the brand label and the default document title. */
export const SITE_NAME = 'Myrelvane Studio';

/** Default meta description, used on any page that does not override it. */
export const SITE_DESCRIPTION =
  'Independent game studio creating original games and reusable tools for game developers.';

/**
 * External profiles. A value of `null` or `''` means "not configured yet" and
 * the footer renders a plain, non-interactive label instead of a dead link.
 */
export interface SocialProfile {
  /** Label shown to the user. */
  readonly label: string;
  /** Absolute URL. Null or empty until the account exists. */
  readonly url: string | null;
}

export const SOCIAL_PROFILES: readonly SocialProfile[] = [
  { label: 'itch.io', url: null },
  { label: 'X', url: null },
];

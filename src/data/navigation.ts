/**
 * Primary site navigation.
 *
 * One ordered list drives both the desktop nav, the mobile menu and the
 * `aria-current` active-state check in SiteHeader, so a route can never be
 * listed in one and missing from the other.
 */

export interface NavItem {
  /** Visible navigation label. */
  readonly label: string;
  /** Root-relative route. Must start with `/`. */
  readonly href: string;
  /** Marks the link to the companion VYRELM game portal. */
  readonly kind?: 'portal';
}

export const NAV_ITEMS: readonly NavItem[] = [
  { label: 'Home', href: '/' },
  { label: 'Games', href: '/games' },
  { label: 'Developer Tools', href: '/tools' },
  { label: 'Devlog', href: '/devlog' },
  { label: 'Support', href: '/support' },
  { label: 'About', href: '/about' },
  { label: 'VYRELM', href: '/vyrelm/', kind: 'portal' },
];

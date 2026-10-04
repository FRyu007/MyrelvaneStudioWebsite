/**
 * Public product catalogue.
 *
 * This is the single source of truth for released Myrelvane developer tools.
 * The homepage and `/tools` both render from this array, so a product is
 * described in exactly one place and can never drift between pages.
 *
 * PUBLIC-CONTENT POLICY
 * ---------------------
 * This module is compiled into public HTML. It must contain only information
 * that is already intended to be public. Never add internal roadmap items,
 * financial targets, hardware notes, repository paths, unpublished
 * milestones, or AI/coding workflow details.
 *
 * A typed data module is used rather than a content collection on purpose:
 * there are only two released products, and a collection would add schema
 * machinery without buying anything. Devlog posts, which are authored content
 * with dates and bodies, are the right place for a collection later.
 */

/** Where a product can be obtained. */
export type Availability = 'available' | 'coming-soon';

export interface ProductImage {
  /** Path under `public/`. */
  readonly src: string;
  /** `srcset` candidates, largest last. */
  readonly srcset?: string;
  /**
   * Describes the image for assistive technology and for anyone who cannot
   * see it. Must describe what the screenshot actually shows.
   */
  readonly alt: string;
  readonly width: number;
  readonly height: number;
}

export interface Product {
  /** Stable identifier, used for anchors and keys. */
  readonly id: string;
  /** Product name as sold. */
  readonly name: string;
  /** Short category label shown above the title. */
  readonly category: string;
  /** Released version, or null when not yet released. */
  readonly version: string | null;
  /** One or two sentences, factual and modest. */
  readonly description: string;
  /** Bullet points of what the tool actually does. */
  readonly highlights: readonly string[];
  /** Engine and target the tool is built for. */
  readonly engine: string;
  readonly availability: Availability;
  /**
   * Exact public store URL, or `null` when none is confirmed. A `null` renders
   * as plain text with no link, so the site can never contain a dead or
   * invented outbound link. Only ever set this to a URL the studio has
   * supplied — never a guessed slug.
   */
  readonly storeUrl: string | null;
  /** Store label used in the CTA and footer. */
  readonly storeLabel: string;
  /**
   * Screenshot of the real product. `null` when no authentic capture of the
   * released build exists — the card then renders a designed text panel
   * instead. Never substitute a fabricated or superseded capture.
   */
  readonly image: ProductImage | null;
  /** Alternative text for the text-only panel. */
  readonly textPanelNote?: string;
}

export const PRODUCTS: readonly Product[] = [
  {
    id: 'lan-lobby-kit',
    name: 'Myrelvane LAN Lobby Kit',
    category: 'Godot 4 Developer Tool',
    version: '1.0.0',
    description:
      'A host-authoritative lobby layer for local-network and direct-IP multiplayer sessions in Godot. Handles hosting, joining, the player roster, ready state, kicking, starting and teardown.',
    highlights: [
      'Host, join and clean leave over ENet',
      'Authoritative roster with sanitised, de-duplicated names',
      'Ready state, host-only kick and an explicit start decision',
      'A themed, responsive lobby UI with its own motion system',
    ],
    engine: 'Godot 4.6.x · Compatibility renderer · GDScript',
    availability: 'available',
    storeUrl: 'https://myrelvanestudio.itch.io/myrelvane-lan-lobby-kit',
    storeLabel: 'itch.io',
    // Authentic capture of the released v1.0.0 UI, rendered read-only from the
    // tagged release commit: a real four-process host lobby with every player
    // ready and Start lit as the single accent action. Source hash, capture
    // method and the exact transformations are recorded in
    // docs/product-screenshots.md.
    image: {
      src: '/assets/tools/lan-lobby-kit-1080.webp',
      srcset:
        '/assets/tools/lan-lobby-kit-640.webp 640w, /assets/tools/lan-lobby-kit-1080.webp 1080w',
      alt: 'The Myrelvane LAN Lobby Kit host view, showing a four-player lobby with every player marked ready and the Start control lit as the single highlighted action, in the kit’s dark navy interface.',
      width: 1080,
      height: 608,
    },
    // Retained as a graceful fallback: the card only reaches for this note when
    // `image` is null, which is no longer the case.
    textPanelNote:
      'Lobby flow: host a session, share an address, fill the roster, then start.',
  },
  {
    id: 'game-settings-kit',
    name: 'Myrelvane Game Settings Kit',
    category: 'Godot 4 Developer Tool',
    version: '1.0.1',
    description:
      'A production-oriented settings toolkit for Godot games: settings data, persistence, runtime application services, input rebinding and a ready-to-use settings panel.',
    highlights: [
      'Display modes, resolution and VSync handling',
      'Music and SFX volume across configurable audio buses',
      'Graphics quality presets and explicit viewport targeting',
      'Keyboard, mouse, joypad button and axis rebinding',
      'Versioned ConfigFile persistence with v1-to-v2 migration',
      'Staged Apply, Cancel and Reset, with rollback if applying fails',
    ],
    engine: 'Godot 4.6.2 · Compatibility renderer',
    availability: 'available',
    storeUrl: 'https://myrelvanestudio.itch.io/myrelvane-game-settings-kit',
    storeLabel: 'itch.io',
    image: {
      src: '/assets/tools/game-settings-kit-1080.webp',
      srcset:
        '/assets/tools/game-settings-kit-640.webp 640w, /assets/tools/game-settings-kit-1080.webp 1080w',
      alt: 'The Myrelvane Game Settings Kit display tab, showing a fullscreen toggle, a resolution dropdown and a VSync switch in the kit’s dark navy panel.',
      width: 1080,
      height: 605,
    },
  },
];

/** Products ordered as they should appear: newest release first. */
export const FEATURED_PRODUCTS: readonly Product[] = PRODUCTS;

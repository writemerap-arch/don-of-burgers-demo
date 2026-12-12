/**
 * The contract between the shared template and each client.
 * Every client folder exports one `ClientConfig` (clients/<slug>/config.ts).
 */

export type ThemeName = 'mafia-street' | 'fine-dining' | 'fresh-cafe';

export interface ThemeTokens {
  colors: {
    bg: string; // page background
    bg2: string; // alternate section background
    surface: string; // cards
    ink: string; // main text
    ink2: string; // muted text
    primary: string; // brand colour
    onPrimary: string; // text on brand colour
    accent: string; // tags, stamps, highlights
    highlight: string; // secondary bright
    line: string; // hairlines
  };
  fonts: {
    display: string; // big wordmark-style headings
    heading: string;
    body: string;
    mono: string; // labels / "typewriter" details
    headingWeight: number;
  };
  radius: string;
  grain: number; // 0–0.15 film grain overlay
  /** Loads the font files this theme needs (fontsource CSS imports). */
  loadFonts: () => Promise<unknown>;
}

export interface MenuItem {
  id: string;
  name: string;
  price: number;
  /** Short line under the name, e.g. "a.k.a. The Boss". */
  alias?: string;
  desc?: string;
  /** Resolved URL of the item's photo (cards, Family polaroids and the close-up viewer). */
  photo?: string;
  /** Small label on the photo, e.g. 'Stand-in photo · Pexels'. Use while a photo isn't the restaurant's own. */
  photoCredit?: string;
  tags?: string[];
  /** 0–3 chillies. */
  heat?: number;
  featured?: boolean;
  /** Mark details we guessed and must confirm with the client (shown with ?review). */
  verify?: string;
}

export interface MenuCategory {
  id: string;
  name: string;
  blurb?: string;
  /** 'cards' = big feature cards, 'list' = compact price list. */
  layout: 'cards' | 'list';
  items: MenuItem[];
}

export interface Callout {
  /** Vertical position on the video frame (0 = top, 1 = bottom). */
  y: number;
  side: 'left' | 'right';
  title: string;
  note: string;
}

/** Scroll-scrubbed video (see scripts/video-to-frames.mjs). */
export interface SequenceConfig {
  desktop: string[];
  mobile: string[];
  /** Share of the clip played while scrolling out of the hero (rest plays in the pinned anatomy). */
  heroShare?: number;
  /** Shown small under the video, e.g. footage credit. */
  credit?: string;
  verify?: string;
}

export interface BuilderOption {
  id: string;
  label: string;
  price: number;
  /** max 3 patties in total across 'patty' options */
  slot: 'patty' | 'cheese' | 'topping' | 'sauce';
  max: number;
}

export interface BuilderConfig {
  kicker: string;
  title: string;
  sub: string;
  base: { name: string; desc: string; price: number; photo?: string };
  options: BuilderOption[];
  verify?: string;
}

export type SectionId = 'hero' | 'anatomy' | 'signatures' | 'showcase' | 'menu' | 'reviews' | 'visit';

/** One menu item shown as a real 3D model (photogrammetry scan), with labels and phone AR. */
export interface ShowcaseConfig {
  /** menu item id: name, price, description and Add-to-order come from the menu */
  item: string;
  /** GLB url, modelled at real-world size in metres so AR shows it life-size */
  model: string;
  kicker: string;
  title: string;
  sub?: string;
  /** labels pinned to the model: position "x y z" (metres) and surface normal "x y z" */
  hotspots: { pos: string; normal: string; title: string; note?: string }[];
  /** CC BY models must credit the author */
  credit?: { text: string; url: string };
  verify?: string;
}

export interface ClientConfig {
  slug: string;
  name: string;
  theme: ThemeName;
  themeOverrides?: Partial<ThemeTokens['colors']>;
  meta: { title: string; description: string };
  logo: { svg?: string; src?: string; alt: string };
  /** Optional decorative mascot (inline SVG). */
  mascot?: string;
  currency: string;
  hashtags: string[];
  sections: SectionId[];
  sequence?: SequenceConfig;
  showcase?: ShowcaseConfig;

  hero: {
    eyebrow: string;
    headline: string[]; // one entry per line
    sub: string;
    ctas: { label: string; href: string; style?: 'solid' | 'ghost' }[];
    /** Menu item featured in the hero (its photo is the fallback if there's no video). */
    burger: string;
    marquee: string[];
  };
  anatomy: { kicker: string; title: string; sub: string; callouts: Callout[] };
  signatures: { kicker: string; title: string; ids: string[]; navLabel?: string };
  menu: {
    kicker: string;
    title: string;
    sub: string;
    categories: MenuCategory[];
    footnote?: string;
    builder?: BuilderConfig;
  };
  ordering: {
    mode: 'call' | 'whatsapp';
    phone: string; // display form
    tel: string; // dialable, e.g. +92533520525
    note?: string;
  };
  reviews: { kicker: string; title: string; items: { quote: string; author: string }[] };
  visit: {
    kicker: string;
    title: string;
    address: string[];
    mapQuery: string;
    phones: { label: string; display: string; tel: string; verify?: string }[];
    hours: { day: string; open: string; close: string }[];
    services: string[];
  };
  demo: { by: string; contact: string; note: string };
}

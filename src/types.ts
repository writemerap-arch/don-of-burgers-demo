/**
 * The contract between the shared template and each client.
 * Every client folder exports one `ClientConfig` (clients/<slug>/config.ts).
 */

/** Ingredient layers the 3D burger builder knows how to make (bottom → top). */
export type LayerKind =
  | 'bun-bottom'
  | 'bun-top'
  | 'beef'
  | 'chicken'
  | 'cheese'
  | 'lettuce'
  | 'tomato'
  | 'onion'
  | 'onion-ring'
  | 'jalapeno'
  | 'pickle'
  | 'mushroom'
  | 'nachos'
  | 'sauce';

/** A layer is a kind, or `sauce:<name|#hex>` for a coloured sauce (e.g. `sauce:bbq`). */
export type Layer = LayerKind | `sauce:${string}`;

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
  /** Resolved URL of a real photo, if we have one. */
  photo?: string;
  /** If present the item gets a generated 3D model (bottom → top). */
  build?: Layer[];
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
  /** patty/cheese get interleaved, toppings sit on top, sauces spread between */
  slot: 'patty' | 'cheese' | 'topping' | 'sauce';
  layer: Layer;
  max: number;
}

export interface BuilderConfig {
  kicker: string;
  title: string;
  sub: string;
  base: { name: string; desc: string; price: number; patty: Layer; cheese: number; sauce: Layer };
  options: BuilderOption[];
  verify?: string;
}

export type SectionId = 'hero' | 'anatomy' | 'signatures' | 'menu' | 'reviews' | 'visit';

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

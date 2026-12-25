/**
 * The contract between the shared template and each client.
 * Every client folder exports one `ClientConfig` (clients/<slug>/config.ts).
 */

import type { Content, ModifierGroup, PrivateSettings, StoreSettings } from './shop/types';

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
  /** option groups (menu.groups ids) the customer can pick from: extras, sauces, drink… */
  groups?: string[];
  /** CMS: shown greyed out, can't be ordered */
  soldOut?: boolean;
  /** CMS: not shown at all */
  hidden?: boolean;
  /** CMS: old price, shown struck through (deals) */
  was?: number;
}

export interface MenuCategory {
  id: string;
  name: string;
  blurb?: string;
  /** CMS: not shown on the site (its items can still be option groups' source) */
  hidden?: boolean;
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
  /** scroll position (0–1) when it appears; only for `sequence.build` */
  at?: number;
}

/** Scroll-scrubbed video (see scripts/video-to-frames.mjs). */
/** A short silent loop, in two formats so every phone can play one. */
export interface FilmClip {
  webm: string;
  mp4: string;
  /** the still that matches it (shown until it plays) */
  photo?: string;
}

export interface SequenceConfig {
  desktop: string[];
  mobile: string[];
  /** Share of the clip played while scrolling out of the hero (rest plays in the pinned anatomy). */
  heroShare?: number;
  /** A looping video for the hero, instead of scrubbing the first part of the frames. */
  hero?: FilmClip;
  /** The frames are a burger being built on a transparent background: labels appear at their callout's `at`. */
  build?: boolean;
  /** Shown small under the video, e.g. footage credit. */
  credit?: string;
  verify?: string;
}

/** "Build it your way": a big, playful editor for one menu item's option groups. */
export interface BuilderConfig {
  kicker: string;
  title: string;
  sub: string;
  /** menu item id; its option groups are the builder's choices */
  item: string;
  /** last line of the printed ticket */
  ticketFoot?: string;
  verify?: string;
}

/** Online ordering, order management and CMS defaults (see docs/ORDERING-AND-ADMIN-PLAN.md). */
export interface ShopConfig {
  /** demo = data lives in the browser (pitching); php = real orders in the MySQL database (server/api) */
  backend: { kind: 'demo' | 'php' };
  /** first-run settings; the admin can change all of them */
  store: Omit<StoreSettings, 'hours' | 'phone' | 'tel'> & Partial<Pick<StoreSettings, 'hours' | 'phone' | 'tel'>>;
  content: Content;
  private: PrivateSettings;
  /** demo mode only: the admin passcode (real logins are in the database: Admin → Settings → Staff logins) */
  demoPin?: string;
}

export type SectionId = 'hero' | 'anatomy' | 'signatures' | 'showcase' | 'menu' | 'reviews' | 'visit';

/**
 * One menu item in 3D, rebuilt from a single photo (scripts/photo-to-3d.py):
 * a scroll sequence turns it, splits it into labelled layers and puts it back together.
 */
export interface ShowcaseConfig {
  /** menu item id: name, price, description and Add-to-order come from the menu */
  item: string;
  /** the files photo-to-3d.py writes: cut-out colour, depth map, and its json */
  relief: { color: string; depth: string; meta: { aspect: number; zmax: number; cuts: number[][][] } }; // from scripts/photo-to-3d.py
  /** one label per layer, top to bottom (as many as the json has cuts + 1) */
  layers: { title: string; note?: string }[];
  kicker: string;
  title: string;
  sub?: string;
  /** where the photo came from */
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
  /** menu item id → its film, played over the photo on the menu card */
  films?: Record<string, FilmClip>;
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
  signatures: { kicker: string; title: string; ids: string[]; navLabel?: string; /** word before each photo's number (Exhibit) */ photoLabel?: string; /** text of the close-up button */ photoButton?: string; /** top line of each card: 'File' Nº 01 … 'Classified' */ cardLabel?: string; stamp?: string };
  menu: {
    kicker: string;
    title: string;
    sub: string;
    categories: MenuCategory[];
    footnote?: string;
    builder?: BuilderConfig;
    /** option groups items can use (extras, sauces, drinks…) */
    groups?: ModifierGroup[];
  };
  ordering: {
    mode: 'call' | 'whatsapp';
    phone: string; // display form
    tel: string; // dialable, e.g. +92530000000
    note?: string;
  };
  reviews: { kicker: string; title: string; items: { quote: string; author: string }[] };
  visit: {
    kicker: string;
    title: string;
    address: string[];
    /** what to search on Google Maps; empty shows a sample map instead */
    mapQuery: string;
    phones: { label: string; display: string; tel: string; verify?: string }[];
    hours: { day: string; open: string; close: string }[];
    services: string[];
  };
  demo: { by: string; contact: string; note: string };
  /** online ordering + admin; without it the site keeps the simple call-to-order tray */
  shop?: ShopConfig;
}

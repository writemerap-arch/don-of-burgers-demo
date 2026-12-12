import type { ClientConfig } from '../../src/types';
import logo from './assets/logo.svg?raw';

/**
 * __NAME__ (new client)
 * 1. Replace the logo in ./assets/logo.svg (SVG keeps it sharp and lets it be inlined)
 * 2. Drop food photos into ./assets/photos/<item-id>.jpg and reference them with photo('<item-id>')
 * 3. Pick a theme: 'mafia-street' | 'fine-dining' | 'fresh-cafe', then fine-tune colours in themeOverrides
 * 4. Fill in the menu. Items without a photo show a styled monogram tile until you add one
 * 5. Optional scroll video: make a clip (see AI-VIDEO.md), then `npm run frames -- __SLUG__ clip.mp4`
 * 6. Run with: CLIENT=__SLUG__ npm run dev   (add ?review to the URL to see everything marked `verify`)
 */

const photos = import.meta.glob('./assets/photos/*.jpg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const photo = (name: string): string | undefined => photos[`./assets/photos/${name}.jpg`];
// Scroll video frames (empty until you run `npm run frames`; the page falls back to photos)
const frames = (size: 'desktop' | 'mobile') =>
  Object.entries(import.meta.glob('./assets/sequence/*/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>)
    .filter(([k]) => k.includes(`/${size}/`))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, v]) => v);

const config: ClientConfig = {
  slug: '__SLUG__',
  name: '__NAME__',
  theme: '__THEME__',
  themeOverrides: {},
  meta: { title: '__NAME__', description: 'TODO: one-line description for search/social previews.' },
  logo: { svg: logo, alt: '__NAME__' },
  currency: 'PKR',
  hashtags: ['#__HASHTAG__'],
  sections: ['hero', 'anatomy', 'signatures', 'menu', 'reviews', 'visit'],
  sequence: { desktop: frames('desktop'), mobile: frames('mobile'), heroShare: 0.16 },
  // One item in 3D: build its assets from one photo with scripts/photo-to-3d.py, add 'showcase'
  // to sections after 'signatures', then fill this in (README → 3D showcase).
  // import itemMeta from './assets/3d/item.json';
  // import itemColor from './assets/3d/item-color.webp';
  // import itemDepth from './assets/3d/item-depth.png';
  // showcase: {
  //   item: 'item-id',
  //   relief: { color: itemColor, depth: itemDepth, meta: itemMeta },
  //   layers: [{ title: 'Top bun', note: 'TODO' }, { title: 'TODO' }], // one per layer, top first
  //   kicker: 'In 3D', title: 'Take it apart',
  // },

  hero: {
    eyebrow: 'TODO: Area · City',
    headline: ['TODO big', 'headline in', 'three lines.'],
    sub: 'TODO: one or two sentences about the food.',
    ctas: [
      { label: 'See the menu', href: '#menu', style: 'solid' },
      { label: 'Call to order', href: 'tel:+920000000000', style: 'ghost' },
    ],
    burger: 'signature',
    marquee: ['#__HASHTAG__', 'Dine-in · Takeaway · Delivery'],
  },
  anatomy: {
    kicker: 'Exhibit A',
    title: 'Anatomy of the Signature',
    sub: 'TODO: what makes the signature special.',
    // y = height on the video frame (0 top → 1 bottom). Tune after rendering frames.
    callouts: [
      { y: 0.22, side: 'left', title: 'The crown', note: 'Toasted sesame bun' },
      { y: 0.55, side: 'left', title: 'The patty', note: 'TODO' },
      { y: 0.8, side: 'left', title: 'House sauce', note: 'TODO' },
    ],
  },
  signatures: { kicker: 'Signatures', title: 'The ones to order', ids: ['signature', 'classic'] },
  menu: {
    kicker: 'Menu',
    title: 'The full menu',
    sub: 'TODO',
    footnote: 'Prices may change. Please confirm with the restaurant.',
    categories: [
      {
        id: 'burgers',
        name: 'Burgers',
        layout: 'cards',
        items: [
          {
            id: 'signature', name: 'The Signature', price: 0, alias: 'TODO', desc: 'TODO', photo: photo('signature'), verify: 'Fill in',
          },
          { id: 'classic', name: 'The Classic', price: 0, desc: 'TODO', verify: 'Fill in' },
        ],
      },
      { id: 'sides', name: 'Sides', layout: 'list', items: [{ id: 'fries', name: 'Fries', price: 0 }] },
    ],
  },
  ordering: { mode: 'call', phone: '000-0000000', tel: '+920000000000' },
  reviews: { kicker: 'Reviews', title: 'What people say', items: [{ quote: 'TODO', author: 'TODO' }] },
  visit: {
    kicker: 'Visit',
    title: 'Come by',
    address: ['TODO street', 'TODO city'],
    mapQuery: '__NAME__',
    phones: [{ label: 'Orders', display: '000-0000000', tel: '+920000000000' }],
    hours: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((day) => ({ day, open: '12:00 PM', close: '12:00 AM' })),
    services: ['Dine-in', 'Takeaway', 'Delivery'],
  },
  demo: { by: 'Your Studio', contact: 'mailto:hello@yourstudio.com', note: 'Concept website made for __NAME__. This is not the official site.' },
};

export default config;

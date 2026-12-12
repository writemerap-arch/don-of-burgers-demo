import type { ClientConfig } from '../../src/types';
import logo from './assets/logo.svg?raw';
import mascot from './assets/mascot.svg?raw';

/**
 * DON OF BURGERS · Gujrat, Pakistan
 * Research sources and the list of things to confirm with the owner: ./research.md
 * Open the site with ?review to highlight every field marked `verify`.
 */

const photos = import.meta.glob('./assets/photos/*.jpg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const photo = (name: string) => photos[`./assets/photos/${name}.jpg`];
// Stand-in stock photos (see assets/stock/CREDITS.md) until the restaurant supplies their own
const stocks = import.meta.glob('./assets/stock/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const stock = (name: string) => stocks[`./assets/stock/${name}.webp`];
import godfatherModel from './assets/3d/godfather.glb?url';
// Scroll video frames, made with: npm run frames -- don-of-burgers <video.mp4>
const frames = (size: 'desktop' | 'mobile') =>
  Object.entries(import.meta.glob('./assets/sequence/*/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>)
    .filter(([k]) => k.includes(`/${size}/`))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, v]) => v);

const config: ClientConfig = {
  slug: 'don-of-burgers',
  name: 'Don of Burgers',
  theme: 'mafia-street',
  // Sampled from their logo + menu posters
  themeOverrides: { primary: '#faac14', accent: '#db131e', highlight: '#ffe14d' },
  meta: {
    title: 'Don of Burgers · #TheRealBurgers · Gujrat',
    description: 'Stacked-high beef and crispy chicken burgers on Old GT Road, Gujrat. The Godfather, Don of Zingoo, Smokey Brando and the rest of the Family.',
  },
  logo: { svg: logo, alt: 'Don of Burgers (DOB)' },
  mascot,
  currency: 'PKR',
  hashtags: ['#TheRealBurgers', '#SupportYourLocalBusiness'],
  sections: ['hero', 'anatomy', 'signatures', 'showcase', 'menu', 'reviews', 'visit'],
  showcase: {
    item: 'the-godfather',
    model: godfatherModel,
    kicker: 'Exhibit B · In 3D',
    title: 'Inspect the Boss',
    sub: 'Turn it, zoom in, check every layer. On your phone, put it on your table at real size.',
    // Anchors are points on the scan's surface (metres), found by raycasting in the browser.
    // A new model needs new anchors: see "3D showcase" in the README.
    hotspots: [
      { pos: '0.0338 0.1019 0.0281', normal: '0.11 0.94 0.31', title: 'Sesame crown', note: 'Soft, toasted, seeded' },
      { pos: '0.0402 0.0619 0.0468', normal: '0.61 0.54 0.58', title: 'Melted cheddar', note: 'Draped while it’s hot' },
      { pos: '0.0265 0.0357 0.0511', normal: '0.62 -0.08 0.78', title: 'Double beef', note: 'Seared, juicy middle' },
      { pos: '0.0258 0.0057 0.0484', normal: '0.41 -0.32 0.85', title: 'Toasted heel', note: 'Holds the line' },
    ],
    credit: { text: '3D scan: “Burgereeeee” by Pelicula 360 · CC BY 4.0', url: 'https://sketchfab.com/3d-models/3b3c48751a3d423f80585d38c55b3f97' },
    verify: 'Stand-in 3D scan of a similar burger. Scan their real Godfather (see assets/3d/CREDITS.md)',
  },
  sequence: {
    desktop: frames('desktop'),
    mobile: frames('mobile'),
    heroShare: 0.16,
    credit: 'Stand-in footage: Ron Lach / Pexels',
    verify: 'Stand-in stock clip. Replace with their own burger (see AI-VIDEO.md) and remove this credit',
  },

  hero: {
    eyebrow: 'Old GT Road · Gujrat',
    headline: ['An offer', 'your hunger', "can't refuse."],
    sub: 'Stacked-high beef, crispy Zingoo chicken and sauces made the Don’s way. Every burger comes with fries. Respect the Family.',
    ctas: [
      { label: 'See the menu', href: '#menu', style: 'solid' },
      { label: 'Call to order', href: 'tel:+92533520525', style: 'ghost' },
    ],
    burger: 'the-godfather',
    marquee: ['#TheRealBurgers', 'Every burger served with fries', '#SupportYourLocalBusiness', 'Dine-in · Takeaway · Delivery', 'Open till 12:30 AM'],
  },

  anatomy: {
    kicker: 'Exhibit A',
    title: 'Every Don has a code',
    sub: 'Scroll to turn it. Glossy brioche, real cheddar, seared beef. No shortcuts, no excuses.',
    callouts: [
      { y: 0.2, side: 'left', title: 'Sesame brioche', note: 'Egg-washed, toasted, glossy' },
      { y: 0.42, side: 'left', title: 'Baked soft', note: 'Holds together to the last bite' },
      { y: 0.6, side: 'left', title: 'Melted cheddar', note: 'Draped while it’s hot' },
      { y: 0.73, side: 'left', title: 'Seared beef', note: 'Juicy middle, crusted edge' },
      { y: 0.86, side: 'left', title: 'Toasted heel', note: 'Holds the sauce, holds the line' },
    ],
  },

  signatures: {
    kicker: 'Meet the Family',
    navLabel: 'The Family',
    title: 'Six names you need to know',
    ids: ['the-godfather', 'don-of-zingoo', 'smokey-brando', 'don-montana', 'juicy-joe', 'premium-zingoo'],
  },

  menu: {
    kicker: 'The Books',
    title: 'The full menu',
    sub: 'Every burger comes with fries. Tap the magnifier for a close-up, then build your order and call it in.',
    builder: {
      kicker: 'Make your own Don',
      title: 'Build it your way',
      sub: 'Start with a Chota Don and stack it up. Every extra is priced from the menu, and your ticket prints as you go.',
      base: { name: 'Chota Don', desc: 'Bun, beef patty, cheese, house sauce', price: 400, photo: stock('chota-don') },
      options: [
        { id: 'beef', label: 'Extra beef patty', price: 299, slot: 'patty', max: 3 },
        { id: 'chicken', label: 'Crispy chicken patty', price: 299, slot: 'patty', max: 3 },
        { id: 'cheese', label: 'Cheese slice', price: 70, slot: 'cheese', max: 3 },
        { id: 'jalapeno', label: 'Jalapeños', price: 70, slot: 'topping', max: 2 },
        { id: 'garlic', label: 'Garlic mayo', price: 70, slot: 'sauce', max: 1 },
        { id: 'bbq', label: 'Smokey BBQ', price: 70, slot: 'sauce', max: 1 },
        { id: 'dynamite', label: 'Dynamite sauce', price: 70, slot: 'sauce', max: 1 },
        { id: 'italian', label: 'Italian cheese sauce', price: 150, slot: 'sauce', max: 1 },
      ],
      verify: 'Built from their Extras prices on top of the Chota Don. Confirm they accept custom builds',
    },
    footnote: 'Prices in PKR. Prices and availability may change. Please confirm with the restaurant.',
    categories: [
      {
        id: 'burgers',
        name: 'Burgers',
        blurb: 'All burgers served with fries',
        layout: 'cards',
        items: [
          {
            id: 'the-godfather', name: 'The Godfather', alias: 'The boss of the family', price: 850, featured: true, heat: 1,
            desc: 'Double beef patties, double cheese, crispy onion ring, nacho crunch, lettuce, tomato and house cheese sauce.',
            photo: stock('the-godfather'), photoCredit: 'Stand-in photo · Pexels', tags: ['Best seller', 'Beef'],
            verify: 'Ingredients read from their poster photo; confirm the exact recipe. Photo is a stock stand-in: replace with theirs',
          },
          {
            id: 'don-of-zingoo', name: 'Don of Zingoo', alias: 'The heavyweight', price: 850, featured: true, heat: 2,
            desc: 'Two crispy zinger fillets stacked with cheese, jalapeños, lettuce and spicy mayo.',
            photo: stock('don-of-zingoo'), photoCredit: 'Stand-in photo · Pexels', tags: ['Chicken', 'Double'],
            verify: 'Ingredients read from their poster photo; confirm the exact recipe. Photo is a stock stand-in: replace with theirs',
          },
          {
            id: 'the-django', name: 'The Django', alias: 'Unchained', price: 1099, heat: 2,
            desc: 'The biggest order on the books: crispy chicken, double cheese, onion ring, jalapeños and smokey BBQ sauce.',
            photo: stock('the-django'), photoCredit: 'Stand-in photo · Pexels', tags: ['Chicken', 'XL'],
            verify: 'No photo or description found online; one directory lists it as chicken. Get the recipe and a photo. Photo is a stock stand-in: replace with theirs',
          },
          {
            id: 'smokey-brando', name: 'Smokey Brando', alias: 'Makes you an offer', price: 650, featured: true, heat: 1,
            desc: 'Beef patty, cheese, fresh tomato and a crispy onion ring, finished with smokey BBQ sauce.',
            photo: stock('smokey-brando'), photoCredit: 'Stand-in photo · Pexels', tags: ['Beef', 'Smokey'],
            verify: 'Ingredients read from their poster photo; confirm the exact recipe. Photo is a stock stand-in: replace with theirs',
          },
          {
            id: 'don-montana', name: 'Don Montana', alias: 'Say hello to my little jalapeño', price: 650, featured: true, heat: 3,
            desc: 'Beef patty and cheese under a pile of jalapeños, with garlic mayo and a BBQ drizzle.',
            photo: stock('don-montana'), photoCredit: 'Stand-in photo · Unsplash', tags: ['Beef', 'Hot'],
            verify: 'Ingredients read from their poster photo; confirm the exact recipe. Photo is a stock stand-in: replace with theirs',
          },
          {
            id: 'don-carlo', name: 'Don Carlo', alias: 'The smooth operator', price: 699, heat: 0,
            desc: 'Beef patty, melted cheese, sautéed mushrooms and Italian cheese sauce.',
            photo: stock('don-carlo'), photoCredit: 'Stand-in photo · Pexels', tags: ['Beef', 'Mushroom'],
            verify: 'Description is a placeholder (no details online). Get the real recipe and a photo. Photo is a stock stand-in: replace with theirs',
          },
          {
            id: 'juicy-joe', name: 'Juicy Joe', alias: 'Talks with his mouth full', price: 650, featured: true, heat: 1,
            desc: 'Beef patty, cheese, tomato, a crispy fried topper and creamy garlic mayo, finished with a jalapeño on top.',
            photo: stock('juicy-joe'), photoCredit: 'Stand-in photo · Pexels', tags: ['Beef'],
            verify: 'Ingredients read from their poster photo; confirm the exact recipe. Photo is a stock stand-in: replace with theirs',
          },
          {
            id: 'premium-zingoo', name: 'Premium Zingoo', alias: 'The made man', price: 570, featured: true, heat: 2,
            desc: 'Crispy zinger fillet, cheese, lettuce and spicy mayo.',
            photo: stock('premium-zingoo'), photoCredit: 'Stand-in photo · Pexels', tags: ['Chicken'],
            verify: 'Ingredients read from their poster photo; confirm the exact recipe. Photo is a stock stand-in: replace with theirs',
          },
          {
            id: 'chota-don', name: 'Chota Don', alias: 'The little boss', price: 400, heat: 0,
            desc: 'The Don’s junior: a single beef patty, cheese and house sauce.',
            photo: stock('chota-don'), photoCredit: 'Stand-in photo · Pexels', tags: ['Beef', 'Value'],
            verify: 'Description is a placeholder. Confirm the recipe. Photo is a stock stand-in: replace with theirs',
          },
        ],
      },
      {
        id: 'chicken',
        name: 'Chicken',
        layout: 'list',
        items: [
          { id: 'chicken-wings', name: 'Chicken Wings', price: 350 },
          { id: 'chicken-nuggets', name: 'Chicken Nuggets', desc: 'With regular fries', price: 450 },
        ],
      },
      {
        id: 'fries',
        name: 'Fries',
        layout: 'list',
        items: [
          { id: 'regular-fries', name: 'Regular Fries', price: 199 },
          { id: 'large-fries', name: 'Large Fries', price: 380 },
          { id: 'smokey-fries', name: 'Smokey Fries', price: 420 },
          { id: 'garlic-mayo-fries', name: 'Garlic Mayo Fries', price: 420 },
          { id: 'dynamite-fries', name: 'Dynamite Fries', price: 420, heat: 2 },
          { id: 'dons-loaded-fries', name: "Don's Loaded Fries", price: 499, tags: ['Loaded'] },
        ],
      },
      {
        id: 'siders',
        name: 'Side jobs',
        blurb: 'Siders',
        layout: 'list',
        items: [
          { id: 'jalapeno-cheese-balls', name: 'Jalapeño Cheese Balls', price: 399, photo: photo('jalapeno-cheese-balls'), heat: 1 },
          { id: 'chicken-tender-shots', name: 'Chicken Tender Shots', price: 399 },
          { id: 'nuggets-fries-6', name: 'Nuggets & Fries (6 pc)', price: 450 },
          { id: 'nuggets-fries-12', name: 'Nuggets & Fries (12 pc)', price: 699 },
          { id: 'onion-rings', name: 'Onion Rings', price: 299 },
        ],
      },
      {
        id: 'extras',
        name: 'Extras',
        layout: 'list',
        items: [
          { id: 'extra-patty', name: 'Beef / Chicken Patty', price: 299 },
          { id: 'extra-cheese', name: 'Cheese Slice', price: 70 },
          { id: 'extra-jalapenos', name: 'Jalapeños', price: 70 },
        ],
      },
      {
        id: 'sauces',
        name: 'Sauces',
        layout: 'list',
        items: [
          { id: 'dynamite-sauce', name: 'Dynamite Sauce', price: 70 },
          { id: 'garlic-mayo-sauce', name: 'Garlic Mayo Sauce', price: 70 },
          { id: 'italian-cheese-sauce', name: 'Italian Cheese Sauce', price: 150 },
          { id: 'smokey-bbq-sauce', name: 'Smokey BBQ Sauce', price: 70 },
          { id: 'spicy-mayo-sauce', name: 'Spicy Mayo Sauce', price: 70 },
        ],
      },
      {
        id: 'drinks',
        name: 'Drinks',
        layout: 'list',
        items: [
          { id: 'soft-drink', name: 'Soft Drink', price: 130 },
          { id: 'mineral-water', name: 'Mineral Water', price: 90 },
        ],
      },
    ],
  },

  ordering: {
    mode: 'call',
    phone: '053-3520525',
    tel: '+92533520525',
    note: 'Takeaway and delivery orders by phone',
  },

  reviews: {
    kicker: 'Word on the street',
    title: 'The family talks',
    items: [
      { quote: 'I tried almost the entire menu… the taste is outstanding. The Godfather and Don of Zingoo are just wow.', author: 'Asad W.' },
      { quote: 'Good burgers with very good presentation. One of the best burgers in town.', author: 'Saad D.' },
      { quote: 'Food and price won our hearts!', author: 'Awais A.' },
      { quote: 'The Godfather was a bit much for a normal person to finish.', author: 'Ibsaam A.' },
      { quote: 'Prices are rising but it is still worth it.', author: 'Saad D.' },
    ],
  },

  visit: {
    kicker: 'The hideout',
    title: 'Come see the Don',
    address: ['Old GT Road, opp. Servis Industries', 'Near Service Colony, next to Faran Marriage Hall', 'Gujrat, Punjab 50700'],
    mapQuery: 'Don Of Burgers, Old GT Road, Servis Industries, Gujrat',
    phones: [
      { label: 'Orders & bookings', display: '053-3520525', tel: '+92533520525', verify: 'From their menu posters (2019)' },
      { label: 'Alt. number', display: '053-3724744', tel: '+92533724744', verify: 'From an online directory; confirm which number is current' },
    ],
    hours: [
      { day: 'Monday', open: '1:00 PM', close: '12:30 AM' },
      { day: 'Tuesday', open: '1:00 PM', close: '12:30 AM' },
      { day: 'Wednesday', open: '1:00 PM', close: '12:30 AM' },
      { day: 'Thursday', open: '1:00 PM', close: '12:30 AM' },
      { day: 'Friday', open: '2:00 PM', close: '12:30 AM' },
      { day: 'Saturday', open: '1:00 PM', close: '12:30 AM' },
      { day: 'Sunday', open: '1:00 PM', close: '12:30 AM' },
    ],
    services: ['Dine-in', 'Takeaway', 'Delivery', 'Halal', 'Late night', 'Family friendly', 'Free parking'],
  },

  demo: {
    by: 'Your Studio',
    contact: 'mailto:hello@yourstudio.com',
    note: 'Concept website made for Don of Burgers. This is not the official site.',
  },
};

export default config;

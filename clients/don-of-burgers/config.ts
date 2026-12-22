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
import godfatherRelief from './assets/3d/godfather.json';
import godfatherColor from './assets/3d/godfather-color.webp';
import godfatherDepth from './assets/3d/godfather-depth.png';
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
    // built from one photo with scripts/photo-to-3d.py (README → 3D showcase)
    relief: { color: godfatherColor, depth: godfatherDepth, meta: godfatherRelief },
    layers: [
      { title: 'Brioche crown', note: 'Toasted, soft, glazed gold' },
      { title: 'Crispy onion ring', note: 'Fried to a crunch' },
      { title: 'Double cheese', note: 'Melted right over the beef' },
      { title: 'Double beef', note: 'Two seared patties' },
      { title: 'House sauce & heel', note: 'Toasted to hold it all' },
    ],
    kicker: 'Exhibit B · In 3D',
    title: 'Take the Boss apart',
    sub: 'Scroll and it comes apart, layer by layer. Drag it to turn it around.',
    credit: { text: '3D built from a stand-in photo · Pexels', url: 'https://www.pexels.com/photo/burger-with-stir-fried-rolls-17313799/' },
    verify: 'Built from a stand-in photo, not their burger. Photograph their Godfather and rebuild it (README → 3D showcase)',
  },
  sequence: {
    desktop: frames('desktop'),
    mobile: frames('mobile'),
    heroShare: 0.16,
    credit: 'Stand-in footage: Ron Lach / Pexels',
    verify: 'Stand-in stock clip. Replace with their own burger (see AI-VIDEO.md) and remove this credit',
  },

  hero: {
    eyebrow: 'Don of Burgers · Gujrat',
    headline: ['An offer', 'your hunger', "can't refuse."],
    sub: 'Stacked-high beef, crispy Zingoo chicken and sauces made the Don’s way. Every burger comes with fries. Respect the Family.',
    ctas: [
      { label: 'Order online', href: '#menu', style: 'solid' },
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
    sub: 'Every burger comes with fries. Tap a burger to add extras and sauces, then order online for delivery or pickup. Cash on delivery.',
    builder: {
      kicker: 'Make your own Don',
      title: 'Build it your way',
      sub: 'Start with a Chota Don and stack it up. Every extra is priced from the menu, and your ticket prints as you go.',
      item: 'chota-don',
      verify: 'Built from their Extras prices on top of the Chota Don. Confirm they accept custom builds',
    },
    // Options a customer can add to an item. Prices are from their Extras, Sauces and Drinks lists.
    groups: [
      {
        id: 'patties', name: 'Extra patty', min: 0, max: 3,
        options: [
          { id: 'beef', name: 'Beef patty', price: 299, max: 3 },
          { id: 'chicken', name: 'Crispy chicken patty', price: 299, max: 3 },
        ],
      },
      {
        id: 'extras', name: 'Extras', min: 0, max: 5,
        options: [
          { id: 'cheese', name: 'Cheese slice', price: 70, max: 3 },
          { id: 'jalapenos', name: 'Jalapeños', price: 70, max: 2 },
        ],
      },
      {
        id: 'sauces', name: 'Sauces', min: 0, max: 3,
        options: [
          { id: 'dynamite', name: 'Dynamite sauce', price: 70 },
          { id: 'garlic-mayo', name: 'Garlic mayo', price: 70 },
          { id: 'smokey-bbq', name: 'Smokey BBQ', price: 70 },
          { id: 'spicy-mayo', name: 'Spicy mayo', price: 70 },
          { id: 'italian-cheese', name: 'Italian cheese sauce', price: 150 },
        ],
      },
      {
        id: 'drink', name: 'Add a drink', min: 0, max: 4,
        options: [
          { id: 'soft-drink', name: 'Soft drink', price: 130, max: 4 },
          { id: 'water', name: 'Mineral water', price: 90, max: 4 },
        ],
      },
    ],
    footnote: 'Prices in PKR. Prices and availability may change. Please confirm with the restaurant.',
    categories: [
      {
        id: 'burgers',
        name: 'Burgers',
        blurb: 'All burgers served with fries',
        layout: 'cards',
        items: [
          {
            id: 'the-godfather', name: 'The Godfather', alias: 'The boss of the family', price: 850, featured: true, heat: 1, groups: ['patties', 'extras', 'sauces', 'drink'],
            desc: 'Double beef patties, double cheese, crispy onion ring, nacho crunch, lettuce, tomato and house cheese sauce.',
            photo: stock('the-godfather'), photoCredit: 'Stand-in photo · Pexels', tags: ['Best seller', 'Beef'],
            verify: 'Ingredients read from their poster photo; confirm the exact recipe. Photo is a stock stand-in: replace with theirs',
          },
          {
            id: 'don-of-zingoo', name: 'Don of Zingoo', alias: 'The heavyweight', price: 850, featured: true, heat: 2, groups: ['patties', 'extras', 'sauces', 'drink'],
            desc: 'Two crispy zinger fillets stacked with cheese, jalapeños, lettuce and spicy mayo.',
            photo: stock('don-of-zingoo'), photoCredit: 'Stand-in photo · Pexels', tags: ['Chicken', 'Double'],
            verify: 'Ingredients read from their poster photo; confirm the exact recipe. Photo is a stock stand-in: replace with theirs',
          },
          {
            id: 'the-django', name: 'The Django', alias: 'Unchained', price: 1099, heat: 2, groups: ['patties', 'extras', 'sauces', 'drink'],
            desc: 'The biggest order on the books: crispy chicken, double cheese, onion ring, jalapeños and smokey BBQ sauce.',
            photo: stock('the-django'), photoCredit: 'Stand-in photo · Pexels', tags: ['Chicken', 'XL'],
            verify: 'No photo or description found online; one directory lists it as chicken. Get the recipe and a photo. Photo is a stock stand-in: replace with theirs',
          },
          {
            id: 'smokey-brando', name: 'Smokey Brando', alias: 'Makes you an offer', price: 650, featured: true, heat: 1, groups: ['patties', 'extras', 'sauces', 'drink'],
            desc: 'Beef patty, cheese, fresh tomato and a crispy onion ring, finished with smokey BBQ sauce.',
            photo: stock('smokey-brando'), photoCredit: 'Stand-in photo · Pexels', tags: ['Beef', 'Smokey'],
            verify: 'Ingredients read from their poster photo; confirm the exact recipe. Photo is a stock stand-in: replace with theirs',
          },
          {
            id: 'don-montana', name: 'Don Montana', alias: 'Say hello to my little jalapeño', price: 650, featured: true, heat: 3, groups: ['patties', 'extras', 'sauces', 'drink'],
            desc: 'Beef patty and cheese under a pile of jalapeños, with garlic mayo and a BBQ drizzle.',
            photo: stock('don-montana'), photoCredit: 'Stand-in photo · Unsplash', tags: ['Beef', 'Hot'],
            verify: 'Ingredients read from their poster photo; confirm the exact recipe. Photo is a stock stand-in: replace with theirs',
          },
          {
            id: 'don-carlo', name: 'Don Carlo', alias: 'The smooth operator', price: 699, heat: 0, groups: ['patties', 'extras', 'sauces', 'drink'],
            desc: 'Beef patty, melted cheese, sautéed mushrooms and Italian cheese sauce.',
            photo: stock('don-carlo'), photoCredit: 'Stand-in photo · Pexels', tags: ['Beef', 'Mushroom'],
            verify: 'Description is a placeholder (no details online). Get the real recipe and a photo. Photo is a stock stand-in: replace with theirs',
          },
          {
            id: 'juicy-joe', name: 'Juicy Joe', alias: 'Talks with his mouth full', price: 650, featured: true, heat: 1, groups: ['patties', 'extras', 'sauces', 'drink'],
            desc: 'Beef patty, cheese, tomato, a crispy fried topper and creamy garlic mayo, finished with a jalapeño on top.',
            photo: stock('juicy-joe'), photoCredit: 'Stand-in photo · Pexels', tags: ['Beef'],
            verify: 'Ingredients read from their poster photo; confirm the exact recipe. Photo is a stock stand-in: replace with theirs',
          },
          {
            id: 'premium-zingoo', name: 'Premium Zingoo', alias: 'The made man', price: 570, featured: true, heat: 2, groups: ['patties', 'extras', 'sauces', 'drink'],
            desc: 'Crispy zinger fillet, cheese, lettuce and spicy mayo.',
            photo: stock('premium-zingoo'), photoCredit: 'Stand-in photo · Pexels', tags: ['Chicken'],
            verify: 'Ingredients read from their poster photo; confirm the exact recipe. Photo is a stock stand-in: replace with theirs',
          },
          {
            id: 'chota-don', name: 'Chota Don', alias: 'The little boss', price: 400, heat: 0, groups: ['patties', 'extras', 'sauces', 'drink'],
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
          { id: 'chicken-wings', name: 'Chicken Wings', price: 350, groups: ['sauces', 'drink'] },
          { id: 'chicken-nuggets', name: 'Chicken Nuggets', desc: 'With regular fries', price: 450, groups: ['sauces', 'drink'] },
        ],
      },
      {
        id: 'fries',
        name: 'Fries',
        layout: 'list',
        items: [
          { id: 'regular-fries', name: 'Regular Fries', price: 199, groups: ['sauces', 'drink'] },
          { id: 'large-fries', name: 'Large Fries', price: 380, groups: ['sauces', 'drink'] },
          { id: 'smokey-fries', name: 'Smokey Fries', price: 420, groups: ['sauces', 'drink'] },
          { id: 'garlic-mayo-fries', name: 'Garlic Mayo Fries', price: 420, groups: ['sauces', 'drink'] },
          { id: 'dynamite-fries', name: 'Dynamite Fries', price: 420, groups: ['sauces', 'drink'], heat: 2 },
          { id: 'dons-loaded-fries', name: "Don's Loaded Fries", price: 499, groups: ['sauces', 'drink'], tags: ['Loaded'] },
        ],
      },
      {
        id: 'siders',
        name: 'Side jobs',
        blurb: 'Siders',
        layout: 'list',
        items: [
          { id: 'jalapeno-cheese-balls', name: 'Jalapeño Cheese Balls', price: 399, groups: ['sauces', 'drink'], photo: photo('jalapeno-cheese-balls'), heat: 1 },
          { id: 'chicken-tender-shots', name: 'Chicken Tender Shots', price: 399, groups: ['sauces', 'drink'] },
          { id: 'nuggets-fries-6', name: 'Nuggets & Fries (6 pc)', price: 450, groups: ['sauces', 'drink'] },
          { id: 'nuggets-fries-12', name: 'Nuggets & Fries (12 pc)', price: 699, groups: ['sauces', 'drink'] },
          { id: 'onion-rings', name: 'Onion Rings', price: 299, groups: ['sauces', 'drink'] },
        ],
      },
      {
        id: 'extras',
        name: 'Extras',
        layout: 'list',
        // extras are now added to each burger (option groups above); kept for the admin
        hidden: true,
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

  // Online ordering + admin (/admin/). Everything here is a starting point the owner edits in the admin.
  // backend 'demo' keeps orders in the browser for pitching; see docs/GO-LIVE.md for real orders.
  shop: {
    backend: { kind: 'demo' },
    demoPin: '1234',
    store: {
      status: 'open',
      // the demo takes orders around the clock; switch on in Admin → Settings to follow the hours below
      useHours: false,
      timezone: 'Asia/Karachi',
      orderTypes: { delivery: true, pickup: true },
      prepMins: 20,
      busyExtraMins: 15,
      // areas, fees and minimums are placeholders: confirm with the owner (research.md)
      zones: [
        { id: 'gt-road', name: 'GT Road & Servis Colony', fee: 100, minOrder: 500, etaMins: 15 },
        { id: 'kutchery', name: 'Kutchery Chowk & Rehman Shaheed Road', fee: 150, minOrder: 700, etaMins: 20 },
        { id: 'model-town', name: 'Model Town', fee: 150, minOrder: 700, etaMins: 20 },
        { id: 'shadman', name: 'Shadman Colony', fee: 150, minOrder: 700, etaMins: 20 },
        { id: 'bhimber-road', name: 'Bhimber Road', fee: 200, minOrder: 900, etaMins: 25 },
        { id: 'jalalpur-road', name: 'Jalalpur Jattan Road', fee: 200, minOrder: 1000, etaMins: 30 },
        { id: 'uog', name: 'University of Gujrat (Hafiz Hayat)', fee: 250, minOrder: 1000, etaMins: 35 },
      ],
      freeDeliveryOver: 3000,
      tax: { label: 'GST', rate: 0, inclusive: true },
      payments: {
        cod: true,
        wallet: true,
        // demo accounts: the owner puts the real numbers and QR codes in Admin → Settings
        accounts: [
          { id: 'jazzcash', provider: 'JazzCash', title: 'Don of Burgers (demo)', number: '0000 0000000' },
          { id: 'easypaisa', provider: 'Easypaisa', title: 'Don of Burgers (demo)', number: '0000 0000000' },
        ],
        walletTimeoutMins: 30,
      },
      // empty until the owner gives a WhatsApp number (no link is shown without one)
      whatsapp: '',
    },
    content: {
      upsell: ['soft-drink', 'regular-fries', 'jalapeno-cheese-balls'],
      announcement: 'Cash on delivery across Gujrat · JazzCash and Easypaisa accepted',
      banners: [
        { id: 'godfather', title: 'The Godfather', sub: 'Double beef, double cheese, a crispy onion ring. The boss of the family.', image: stock('the-godfather'), itemId: 'the-godfather', cta: 'Order the boss', active: true },
        { id: 'build', title: 'Make your own Don', sub: 'Stack patties, cheese and sauces on a Chota Don.', image: stock('chota-don'), itemId: 'chota-don', cta: 'Start building', active: true },
        { id: 'late', title: 'Open till 12:30 AM', sub: 'Late-night cravings, delivered across Gujrat.', image: stock('don-montana'), active: true },
      ],
    },
    private: {
      blockedPhones: [],
      coupons: [{ code: 'DON10', kind: 'percent', value: 10, minSubtotal: 1500, cap: 300, active: true, maxUses: 0, used: 0 }],
      riders: ['Rider 1', 'Rider 2'],
    },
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
    by: 'Abdullah Khan',
    contact: 'https://writemerap-arch.github.io/portfolio/#contact',
    note: 'Concept website made for Don of Burgers. This is not the official site.',
  },
};

export default config;

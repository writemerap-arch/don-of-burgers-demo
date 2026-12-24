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
// 3D renders of each burger, modelled from their 2019 posters or the menu description (scripts/burger-film)
const renders = import.meta.glob('./assets/film/*.{webp,webm,mp4}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const render = (name: string) => renders[`./assets/film/${name}.webp`];
const film = (name: string) => ({ webm: renders[`./assets/film/${name}.webm`], mp4: renders[`./assets/film/${name}.mp4`], photo: render(name) });
import godfatherRelief from './assets/3d/godfather.json';
import godfatherColor from './assets/3d/godfather-color.webp';
import godfatherDepth from './assets/3d/godfather-depth.png';
// Scroll film: the Godfather building itself, layer by layer (scripts/burger-film)
const frames = (size: 'desktop' | 'mobile') =>
  Object.entries(import.meta.glob('./assets/sequence/*/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>)
    .filter(([k]) => k.includes(`/${size}/`))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, v]) => v);

// The Hostinger build takes real orders (npm run build:hostinger, docs/GO-LIVE.md); every other build is the demo.
const live = import.meta.env.VITE_BACKEND === 'php';

const config: ClientConfig = {
  slug: 'don-of-burgers',
  name: 'Doctor of Burgers',
  theme: 'mafia-street',
  // Sampled from their logo + menu posters
  themeOverrides: { primary: '#faac14', accent: '#db131e', highlight: '#ffe14d' },
  meta: {
    title: 'Doctor of Burgers · #TheRealBurgers · Gujrat',
    description: 'Stacked-high beef and crispy chicken burgers on Old GT Road, Gujrat. The Chief Surgeon, the Double Dose Zinger, Dr. Smokey and the rest of the staff.',
  },
  logo: { svg: logo, alt: 'Doctor of Burgers (DOB)' },
  mascot,
  currency: 'PKR',
  hashtags: ['#TheRealBurgers', '#SupportYourLocalBusiness'],
  sections: ['hero', 'anatomy', 'signatures', 'showcase', 'menu', 'reviews', 'visit'],
  showcase: {
    item: 'the-godfather',
    // exported from the same 3D model as the films (scripts/burger-film/film.py relief)
    relief: { color: godfatherColor, depth: godfatherDepth, meta: godfatherRelief },
    layers: [
      { title: 'Golden bun', note: 'Toasted, soft, glazed' },
      { title: 'Nachos, cheese, beef', note: 'The crunch on top' },
      { title: 'Lettuce & onion ring', note: 'Fried crisp, stacked fresh' },
      { title: 'Cheese & beef', note: 'The second patty' },
      { title: 'Tomato, sauce & bun', note: 'Toasted to hold it all' },
    ],
    kicker: 'Chart B · In 3D',
    title: 'Open up the Chief',
    sub: 'Scroll and it comes apart, layer by layer. Drag it to turn it around.',
    verify: 'A 3D render based on their Godfather poster. Check the layers and their order with the owner',
  },
  sequence: {
    desktop: frames('desktop'),
    mobile: frames('mobile'),
    hero: film('hero'),
    build: true,
    credit: '3D render, built from the menu recipe',
    verify: 'A 3D render based on their Godfather poster, not footage. Replace with a real clip when the owner films one (AI-VIDEO.md)',
  },
  films: Object.fromEntries(
    ['the-godfather', 'don-of-zingoo', 'the-django', 'smokey-brando', 'don-montana', 'don-carlo', 'juicy-joe', 'premium-zingoo', 'chota-don'].map((id) => [id, film(id)]),
  ),

  hero: {
    eyebrow: 'Doctor of Burgers · Gujrat',
    headline: ['The Doctor', 'will feed', 'you now.'],
    sub: 'Stacked-high beef, crispy zinger chicken and sauces made the Doctor’s way. Every burger comes with fries. Doctor’s orders.',
    ctas: [
      { label: 'Order online', href: '#menu', style: 'solid' },
      { label: 'Call to order', href: 'tel:+92533520525', style: 'ghost' },
    ],
    burger: 'the-godfather',
    marquee: ['#TheRealBurgers', 'Every burger served with fries', '#SupportYourLocalBusiness', 'Dine-in · Takeaway · Delivery', 'Open till 12:30 AM'],
  },

  anatomy: {
    kicker: 'Chart A',
    title: 'How the Doctor operates',
    sub: 'Scroll to build The Chief Surgeon, one layer at a time. No shortcuts, no excuses.',
    // y = height on the finished burger, at = scroll position where that layer lands (both printed by film.py)
    callouts: [
      { y: 0.83, at: 0.09, side: 'left', title: 'Bun & house sauce', note: 'Toasted, sauced, lettuce on top' },
      { y: 0.71, at: 0.26, side: 'left', title: 'Tomato, then beef', note: 'The first of two patties' },
      { y: 0.615, at: 0.43, side: 'left', title: 'Crispy onion ring', note: 'Right through the middle' },
      { y: 0.515, at: 0.685, side: 'left', title: 'Double beef, double cheese', note: 'Because he’s the chief' },
      { y: 0.435, at: 0.77, side: 'left', title: 'Nacho crunch', note: 'The bit you hear' },
      { y: 0.32, at: 0.86, side: 'left', title: 'Golden bun', note: 'And it’s ready to serve' },
    ],
  },

  signatures: {
    kicker: 'Meet the staff',
    navLabel: 'The Staff',
    photoLabel: 'File',
    photoButton: 'Take a closer look',
    title: 'Six names you need to know',
    ids: ['the-godfather', 'don-of-zingoo', 'smokey-brando', 'don-montana', 'juicy-joe', 'premium-zingoo'],
  },

  menu: {
    kicker: 'The prescription pad',
    title: 'The full menu',
    sub: 'Every burger comes with fries. Tap a burger to add extras and sauces, then order online for delivery or pickup. Cash on delivery.',
    builder: {
      kicker: 'Write your own prescription',
      title: 'Build it your way',
      sub: 'Start with The Intern and stack it up. Every extra is priced from the menu, and your ticket prints as you go.',
      item: 'chota-don',
      ticketFoot: 'Doctor’s orders',
      verify: 'Built from their Extras prices on top of The Intern (their Chota Don). Confirm they accept custom builds',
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
          // ids stay as they were: orders, photos and films are filed under them
          {
            id: 'the-godfather', name: 'The Chief Surgeon', alias: 'Head of the burger ward', price: 850, featured: true, heat: 1, groups: ['patties', 'extras', 'sauces', 'drink'],
            desc: 'Double beef patties, double cheese, crispy onion ring, nacho crunch, lettuce, tomato and house cheese sauce.',
            photo: render('the-godfather'), photoCredit: '3D render', tags: ['Best seller', 'Beef'],
            verify: 'Ingredients read from their poster photo; confirm the exact recipe. Photo and video are 3D renders: replace with real ones',
          },
          {
            id: 'don-of-zingoo', name: 'Double Dose Zinger', alias: 'Twice the crunch', price: 850, featured: true, heat: 2, groups: ['patties', 'extras', 'sauces', 'drink'],
            desc: 'Two crispy zinger fillets stacked with cheese, jalapeños, lettuce and spicy mayo.',
            photo: render('don-of-zingoo'), photoCredit: '3D render', tags: ['Chicken', 'Double'],
            verify: 'Ingredients read from their poster photo; confirm the exact recipe. Photo and video are 3D renders: replace with real ones',
          },
          {
            id: 'the-django', name: 'The Emergency', alias: 'Code red hunger', price: 1099, heat: 2, groups: ['patties', 'extras', 'sauces', 'drink'],
            desc: 'The biggest order on the menu: crispy chicken, double cheese, onion ring, jalapeños and smokey BBQ sauce.',
            photo: render('the-django'), photoCredit: '3D render', tags: ['Chicken', 'XL'],
            verify: 'No photo or description found online; one directory lists it as chicken. Get the recipe and a photo. Photo and video are 3D renders: replace with real ones',
          },
          {
            id: 'smokey-brando', name: 'Dr. Smokey', alias: 'Smooth bedside manner', price: 650, featured: true, heat: 1, groups: ['patties', 'extras', 'sauces', 'drink'],
            desc: 'Beef patty, cheese, fresh tomato and a crispy onion ring, finished with smokey BBQ sauce.',
            photo: render('smokey-brando'), photoCredit: '3D render', tags: ['Beef', 'Smokey'],
            verify: 'Ingredients read from their poster photo; confirm the exact recipe. Photo and video are 3D renders: replace with real ones',
          },
          {
            id: 'don-montana', name: 'Jalapeño Jab', alias: 'You’ll feel a little sting', price: 650, featured: true, heat: 3, groups: ['patties', 'extras', 'sauces', 'drink'],
            desc: 'Beef patty and cheese under a pile of jalapeños, with garlic mayo and a BBQ drizzle.',
            photo: render('don-montana'), photoCredit: '3D render', tags: ['Beef', 'Hot'],
            verify: 'Ingredients read from their poster photo; confirm the exact recipe. Photo and video are 3D renders: replace with real ones',
          },
          {
            id: 'don-carlo', name: 'The Specialist', alias: 'Mushrooms, by referral only', price: 699, heat: 0, groups: ['patties', 'extras', 'sauces', 'drink'],
            desc: 'Beef patty, melted cheese, sautéed mushrooms and Italian cheese sauce.',
            photo: render('don-carlo'), photoCredit: '3D render', tags: ['Beef', 'Mushroom'],
            verify: 'Description is a placeholder (no details online). Get the real recipe and a photo. Photo and video are 3D renders: replace with real ones',
          },
          {
            id: 'juicy-joe', name: 'Juicy Checkup', alias: 'Open wide', price: 650, featured: true, heat: 1, groups: ['patties', 'extras', 'sauces', 'drink'],
            desc: 'Beef patty, cheese, tomato, a crispy fried topper and creamy garlic mayo, finished with a jalapeño on top.',
            photo: render('juicy-joe'), photoCredit: '3D render', tags: ['Beef'],
            verify: 'Ingredients read from their poster photo; confirm the exact recipe. Photo and video are 3D renders: replace with real ones',
          },
          {
            id: 'premium-zingoo', name: 'Zinger Prescription', alias: 'Take one with fries', price: 570, featured: true, heat: 2, groups: ['patties', 'extras', 'sauces', 'drink'],
            desc: 'Crispy zinger fillet, cheese, lettuce and spicy mayo.',
            photo: render('premium-zingoo'), photoCredit: '3D render', tags: ['Chicken'],
            verify: 'Ingredients read from their poster photo; confirm the exact recipe. Photo and video are 3D renders: replace with real ones',
          },
          {
            id: 'chota-don', name: 'The Intern', alias: 'Small, but learning fast', price: 400, heat: 0, groups: ['patties', 'extras', 'sauces', 'drink'],
            desc: 'The Doctor’s junior: a single beef patty, cheese and house sauce.',
            photo: render('chota-don'), photoCredit: '3D render', tags: ['Beef', 'Value'],
            verify: 'Description is a placeholder. Confirm the recipe. Photo and video are 3D renders: replace with real ones',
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
          { id: 'dons-loaded-fries', name: 'Doctor’s Loaded Fries', price: 499, groups: ['sauces', 'drink'], tags: ['Loaded'] },
        ],
      },
      {
        id: 'siders',
        name: 'Sides',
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
  // Made-up demo values (wallet numbers, promo code, riders) are left out of the live build.
  shop: {
    backend: { kind: live ? 'php' : 'demo' },
    demoPin: '1234',
    store: {
      status: 'open',
      // the demo takes orders around the clock; real orders follow the opening hours below
      useHours: live,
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
        // off in the live build until the owner adds the real accounts in Admin → Settings
        wallet: !live,
        accounts: live ? [] : [
          { id: 'jazzcash', provider: 'JazzCash', title: 'Doctor of Burgers (demo)', number: '0000 0000000' },
          { id: 'easypaisa', provider: 'Easypaisa', title: 'Doctor of Burgers (demo)', number: '0000 0000000' },
        ],
        walletTimeoutMins: 30,
      },
      // empty until the owner gives a WhatsApp number (no link is shown without one)
      whatsapp: '',
    },
    content: {
      upsell: ['soft-drink', 'regular-fries', 'jalapeno-cheese-balls'],
      announcement: live ? 'Cash on delivery across Gujrat' : 'Cash on delivery across Gujrat · JazzCash and Easypaisa accepted',
      banners: [
        { id: 'godfather', title: 'The Chief Surgeon', sub: 'Double beef, double cheese, a crispy onion ring. Head of the burger ward.', image: render('the-godfather'), itemId: 'the-godfather', cta: 'Order the Chief', active: true },
        { id: 'build', title: 'Write your own prescription', sub: 'Stack patties, cheese and sauces on The Intern.', image: render('chota-don'), itemId: 'chota-don', cta: 'Start building', active: true },
        { id: 'late', title: 'Open till 12:30 AM', sub: 'Late-night cravings, delivered across Gujrat.', image: render('don-montana'), active: true },
      ],
    },
    private: {
      blockedPhones: [],
      coupons: live ? [] : [{ code: 'DOC10', kind: 'percent', value: 10, minSubtotal: 1500, cap: 300, active: true, maxUses: 0, used: 0 }],
      riders: live ? [] : ['Rider 1', 'Rider 2'],
    },
  },

  reviews: {
    kicker: 'Word on the street',
    title: 'What people say',
    items: [
      // two more named burgers by their old names; left out rather than changing people's words
      { quote: 'Good burgers with very good presentation. One of the best burgers in town.', author: 'Saad D.' },
      { quote: 'Food and price won our hearts!', author: 'Awais A.' },
      { quote: 'Prices are rising but it is still worth it.', author: 'Saad D.' },
    ],
  },

  visit: {
    kicker: 'The clinic',
    title: 'Come see the Doctor',
    address: ['Old GT Road, opp. Servis Industries', 'Near Service Colony, next to Faran Marriage Hall', 'Gujrat, Punjab 50700'],
    mapQuery: 'Old GT Road, Servis Industries, Gujrat',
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
    note: 'Concept website made for Doctor of Burgers. This is not the official site.',
  },
};

export default config;

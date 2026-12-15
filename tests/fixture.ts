/** A small menu and store used by the pricing tests (TypeScript and SQL). */
import type { Catalog, Coupon, PrivateSettings, StoreSettings } from '../src/shop/types';

export const catalog: Catalog = {
  groups: [
    { id: 'patties', name: 'Extra patties', min: 0, max: 3, options: [{ id: 'beef', name: 'Beef patty', price: 299, max: 3 }, { id: 'chicken', name: 'Chicken patty', price: 299, max: 3 }] },
    { id: 'toppings', name: 'Toppings', min: 0, max: 5, options: [{ id: 'cheese', name: 'Cheese slice', price: 70, max: 3 }, { id: 'jalapeno', name: 'Jalapeños', price: 70, max: 2, soldOut: false }] },
    { id: 'sauce', name: 'Sauce', min: 1, max: 1, options: [{ id: 'bbq', name: 'Smokey BBQ', price: 0 }, { id: 'italian', name: 'Italian cheese', price: 80 }, { id: 'gone', name: 'Gone sauce', price: 10, soldOut: true }] },
  ],
  categories: [
    {
      id: 'burgers',
      name: 'Burgers',
      layout: 'cards',
      items: [
        { id: 'godfather', name: 'The Godfather', price: 850, groups: ['patties', 'toppings'] },
        { id: 'chota', name: 'Chota Don', price: 400, groups: ['patties', 'toppings', 'sauce'] },
        { id: 'carlo', name: 'Don Carlo', price: 699, soldOut: true },
        { id: 'secret', name: 'Secret', price: 999, hidden: true },
      ],
    },
    { id: 'sides', name: 'Sides', layout: 'list', items: [{ id: 'fries', name: 'Fries', price: 199 }, { id: 'drink', name: 'Soft drink', price: 130 }] },
    { id: 'old', name: 'Old', layout: 'list', hidden: true, items: [{ id: 'oldie', name: 'Oldie', price: 100 }] },
  ],
};

export const store: StoreSettings = {
  status: 'open',
  useHours: false,
  timezone: 'Asia/Karachi',
  hours: [],
  orderTypes: { delivery: true, pickup: true },
  prepMins: 20,
  busyExtraMins: 15,
  zones: [
    { id: 'near', name: 'Near', fee: 100, minOrder: 500, etaMins: 15 },
    { id: 'far', name: 'Far', fee: 200, minOrder: 1500, etaMins: 30 },
  ],
  freeDeliveryOver: 3000,
  tax: { label: 'GST', rate: 0, inclusive: true },
  payments: { cod: true, wallet: true, accounts: [{ id: 'jc', provider: 'JazzCash', title: 'Don', number: '03000000000' }], walletTimeoutMins: 30 },
  phone: '053-0000000',
  tel: '+92530000000',
  whatsapp: '923000000000',
};

const cp = (c: Partial<Coupon> & Pick<Coupon, 'code' | 'kind' | 'value'>): Coupon => ({ minSubtotal: 0, cap: 0, active: true, maxUses: 0, used: 0, ...c });

export const priv: PrivateSettings = {
  blockedPhones: ['0311 1111111'],
  riders: ['Ali'],
  coupons: [
    cp({ code: 'TEN', kind: 'percent', value: 10, cap: 150 }),
    cp({ code: 'FLAT', kind: 'fixed', value: 100, minSubtotal: 1000 }),
    cp({ code: 'OLD', kind: 'fixed', value: 100, to: '2020-01-01' }),
    cp({ code: 'USED', kind: 'fixed', value: 100, maxUses: 2, used: 2 }),
    cp({ code: 'HUGE', kind: 'fixed', value: 99999 }),
  ],
};

/**
 * Shared cases: same input → same totals in TypeScript and in SQL.
 * Each expects either totals or an error containing `error`.
 */
export const vectors: {
  name: string;
  type: 'delivery' | 'pickup';
  zone?: string;
  coupon?: string;
  tax?: { rate: number; inclusive: boolean };
  lines: { itemId: string; qty: number; opts?: Record<string, number>; note?: string }[];
  expect: { subtotal: number; discount: number; delivery: number; tax: number; total: number } | { error: string };
}[] = [
  { name: 'plain pickup', type: 'pickup', lines: [{ itemId: 'godfather', qty: 2 }, { itemId: 'fries', qty: 1 }], expect: { subtotal: 1899, discount: 0, delivery: 0, tax: 0, total: 1899 } },
  {
    name: 'extras priced per burger, times qty',
    type: 'pickup',
    lines: [{ itemId: 'godfather', qty: 2, opts: { 'patties:beef': 1, 'toppings:cheese': 2 } }],
    expect: { subtotal: 2 * (850 + 299 + 140), discount: 0, delivery: 0, tax: 0, total: 2578 },
  },
  { name: 'delivery fee by zone', type: 'delivery', zone: 'near', lines: [{ itemId: 'godfather', qty: 1 }], expect: { subtotal: 850, discount: 0, delivery: 100, tax: 0, total: 950 } },
  { name: 'free delivery over threshold', type: 'delivery', zone: 'far', lines: [{ itemId: 'godfather', qty: 4 }], expect: { subtotal: 3400, discount: 0, delivery: 0, tax: 0, total: 3400 } },
  { name: 'below zone minimum', type: 'delivery', zone: 'far', lines: [{ itemId: 'godfather', qty: 1 }], expect: { error: 'Minimum order for Far' } },
  { name: 'percent coupon floors', type: 'pickup', coupon: 'ten', lines: [{ itemId: 'fries', qty: 1 }], expect: { subtotal: 199, discount: 19, delivery: 0, tax: 0, total: 180 } },
  { name: 'percent coupon capped', type: 'pickup', coupon: 'TEN', lines: [{ itemId: 'godfather', qty: 2 }], expect: { subtotal: 1700, discount: 150, delivery: 0, tax: 0, total: 1550 } },
  { name: 'fixed coupon minimum', type: 'pickup', coupon: 'FLAT', lines: [{ itemId: 'fries', qty: 1 }], expect: { error: 'Spend 1,000 or more' } },
  { name: 'fixed coupon never below zero', type: 'pickup', coupon: 'HUGE', lines: [{ itemId: 'fries', qty: 1 }], expect: { subtotal: 199, discount: 199, delivery: 0, tax: 0, total: 0 } },
  { name: 'expired coupon', type: 'pickup', coupon: 'OLD', lines: [{ itemId: 'fries', qty: 1 }], expect: { error: 'expired' } },
  { name: 'used-up coupon', type: 'pickup', coupon: 'USED', lines: [{ itemId: 'fries', qty: 1 }], expect: { error: 'used up' } },
  { name: 'unknown coupon', type: 'pickup', coupon: 'NOPE', lines: [{ itemId: 'fries', qty: 1 }], expect: { error: 'isn’t valid' } },
  { name: 'tax on top, after discount', type: 'pickup', coupon: 'FLAT', tax: { rate: 16, inclusive: false }, lines: [{ itemId: 'godfather', qty: 2 }], expect: { subtotal: 1700, discount: 100, delivery: 0, tax: 256, total: 1856 } },
  { name: 'tax rounds half up', type: 'pickup', tax: { rate: 5, inclusive: false }, lines: [{ itemId: 'drink', qty: 1 }], expect: { subtotal: 130, discount: 0, delivery: 0, tax: 7, total: 137 } },
  { name: 'tax included adds nothing', type: 'pickup', tax: { rate: 16, inclusive: true }, lines: [{ itemId: 'fries', qty: 1 }], expect: { subtotal: 199, discount: 0, delivery: 0, tax: 0, total: 199 } },
  { name: 'required group missing', type: 'pickup', lines: [{ itemId: 'chota', qty: 1 }], expect: { error: 'choose sauce' } },
  { name: 'required group met', type: 'pickup', lines: [{ itemId: 'chota', qty: 1, opts: { 'sauce:italian': 1 } }], expect: { subtotal: 480, discount: 0, delivery: 0, tax: 0, total: 480 } },
  { name: 'group max', type: 'pickup', lines: [{ itemId: 'godfather', qty: 1, opts: { 'patties:beef': 2, 'patties:chicken': 2 } }], expect: { error: 'up to 3' } },
  { name: 'option max', type: 'pickup', lines: [{ itemId: 'godfather', qty: 1, opts: { 'toppings:jalapeno': 3 } }], expect: { error: 'at most 2' } },
  { name: 'option not in item groups', type: 'pickup', lines: [{ itemId: 'godfather', qty: 1, opts: { 'sauce:bbq': 1 } }], expect: { error: 'no longer available' } },
  { name: 'sold-out option', type: 'pickup', lines: [{ itemId: 'chota', qty: 1, opts: { 'sauce:gone': 1 } }], expect: { error: 'sold out' } },
  { name: 'sold-out item', type: 'pickup', lines: [{ itemId: 'carlo', qty: 1 }], expect: { error: 'sold out' } },
  { name: 'hidden item', type: 'pickup', lines: [{ itemId: 'secret', qty: 1 }], expect: { error: 'no longer on the menu' } },
  { name: 'item in hidden category', type: 'pickup', lines: [{ itemId: 'oldie', qty: 1 }], expect: { error: 'no longer on the menu' } },
  { name: 'unknown item', type: 'pickup', lines: [{ itemId: 'nope', qty: 1 }], expect: { error: 'no longer on the menu' } },
  { name: 'qty is clamped and whole', type: 'pickup', lines: [{ itemId: 'fries', qty: 2.7 }], expect: { subtotal: 398, discount: 0, delivery: 0, tax: 0, total: 398 } },
  { name: 'empty order', type: 'pickup', lines: [], expect: { error: 'empty' } },
];

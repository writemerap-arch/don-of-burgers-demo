/**
 * Ordering, order management and CMS data model.
 * Money is always whole rupees (integers); nothing here is ever a float.
 */
import type { MenuCategory } from '../types';

/* ---------------- catalog (CMS: Menu) ---------------- */

export interface ModifierOption {
  id: string;
  name: string;
  price: number;
  /** how many of this one option a customer can pick (default 1) */
  max?: number;
  soldOut?: boolean;
}

export interface ModifierGroup {
  id: string;
  name: string;
  /** shown under the name, e.g. "Up to 3 in total" (generated when empty) */
  hint?: string;
  /** min = 1 makes the group required */
  min: number;
  /** most options in total across the group */
  max: number;
  options: ModifierOption[];
}

export interface Catalog {
  categories: MenuCategory[];
  groups: ModifierGroup[];
}

/* ---------------- content (CMS: Posters) ---------------- */

export interface Banner {
  id: string;
  title: string;
  sub?: string;
  /** image URL (uploaded poster) */
  image?: string;
  /** button opens this item */
  itemId?: string;
  cta?: string;
  active: boolean;
  /** ISO dates (inclusive), optional */
  from?: string;
  to?: string;
}

export interface Content {
  announcement: string;
  banners: Banner[];
  /** "Goes well with" suggestions in the order drawer (item ids) */
  upsell: string[];
}

/* ---------------- store settings ---------------- */

export interface Zone {
  id: string;
  name: string;
  fee: number;
  minOrder: number;
  etaMins: number;
}

export interface WalletAccount {
  id: string;
  /** JazzCash, Easypaisa, Raast, Bank… */
  provider: string;
  title: string;
  number: string;
  /** QR image URL */
  qr?: string;
}

export interface StoreSettings {
  /** manual switch. 'busy' keeps taking orders but adds busyExtraMins to every ETA */
  status: 'open' | 'busy' | 'closed';
  /** also close outside opening hours */
  useHours: boolean;
  timezone: string;
  hours: { day: string; open: string; close: string }[];
  orderTypes: { delivery: boolean; pickup: boolean };
  prepMins: number;
  busyExtraMins: number;
  zones: Zone[];
  /** 0 = off */
  freeDeliveryOver: number;
  tax: { label: string; rate: number; inclusive: boolean };
  payments: { cod: boolean; wallet: boolean; accounts: WalletAccount[]; walletTimeoutMins: number };
  phone: string;
  tel: string;
  whatsapp: string;
}

export interface Coupon {
  code: string;
  kind: 'percent' | 'fixed';
  value: number;
  minSubtotal: number;
  /** most a percent coupon can take off (0 = no cap) */
  cap: number;
  active: boolean;
  from?: string;
  to?: string;
  /** 0 = unlimited */
  maxUses: number;
  used: number;
}

/** staff-only settings */
export interface PrivateSettings {
  blockedPhones: string[];
  coupons: Coupon[];
  riders: string[];
}

/* ---------------- cart & pricing ---------------- */

/** what the customer picked: option key `${groupId}:${optionId}` → how many */
export interface CartLine {
  key: string;
  itemId: string;
  qty: number;
  opts: Record<string, number>;
  note?: string;
}

export interface PricedMod {
  group: string;
  id: string;
  name: string;
  price: number;
  qty: number;
}

export interface PricedLine {
  key: string;
  itemId: string;
  name: string;
  qty: number;
  /** item price + its options, for one */
  unit: number;
  total: number;
  mods: PricedMod[];
  note?: string;
  error?: string;
}

export type OrderType = 'delivery' | 'pickup';

export interface Quote {
  lines: PricedLine[];
  subtotal: number;
  discount: number;
  delivery: number;
  tax: number;
  total: number;
  /** what still blocks checkout, in plain words */
  errors: string[];
  /** PKR still needed to reach the zone minimum (0 when met) */
  toMinimum: number;
  /** PKR still needed for free delivery (0 when met or off) */
  toFreeDelivery: number;
  coupon?: { code: string; discount: number; error?: string };
}

/* ---------------- orders ---------------- */

export type OrderStatus =
  | 'awaiting_payment' // wallet: waiting for the customer to pay / staff to verify
  | 'new'
  | 'preparing'
  | 'ready'
  | 'out' // out for delivery
  | 'delivered'
  | 'picked_up'
  | 'cancelled';

export type PaymentStatus =
  | 'cod' // cash, to be collected
  | 'collected' // cash collected
  | 'awaiting' // wallet: not paid yet
  | 'claimed' // wallet: customer says paid (TID / screenshot)
  | 'verified'
  | 'rejected';

export interface OrderEvent {
  at: string;
  status: OrderStatus | 'payment';
  by: string;
  note?: string;
}

export interface Customer {
  name: string;
  phone: string;
  zoneId?: string;
  zone?: string;
  address?: string;
  landmark?: string;
}

export interface Order {
  id: string;
  no: number;
  /** secret for the customer's order page */
  token: string;
  createdAt: string;
  updatedAt: string;
  type: OrderType;
  customer: Customer;
  note?: string;
  lines: PricedLine[];
  pricing: { subtotal: number; discount: number; delivery: number; tax: number; total: number; coupon?: string };
  payment: {
    method: 'cod' | 'wallet';
    status: PaymentStatus;
    account?: string;
    tid?: string;
    proof?: string;
    reason?: string;
    by?: string;
    cashCollected?: number;
  };
  status: OrderStatus;
  /** promised ready / delivered time (ISO), set when accepted */
  eta?: string;
  rider?: string;
  cancelReason?: string;
  events: OrderEvent[];
}

export interface PlaceOrderRequest {
  type: OrderType;
  customer: Customer;
  note?: string;
  lines: CartLine[];
  payment: 'cod' | 'wallet';
  coupon?: string;
}

export type PlaceOrderResult = { ok: true; order: Order } | { ok: false; errors: string[] };

export interface ShopData {
  catalog: Catalog;
  content: Content;
  store: StoreSettings;
}

export type StaffRole = 'owner' | 'manager' | 'kitchen';
export interface Staff {
  name: string;
  role: StaffRole;
}

import type { OrderAction } from '../orders';
import type { AllData } from '../seed';
import type { Coupon, Order, PlaceOrderRequest, PlaceOrderResult, ShopData, Staff, StaffRole } from '../types';

export type DataKey = 'catalog' | 'content' | 'store' | 'priv';

/**
 * Everything the storefront and the admin need from "the server".
 * demo.ts keeps it in the browser; supabase.ts is the real thing.
 */
export interface Backend {
  kind: 'demo' | 'supabase';

  /* customers */
  loadShop(): Promise<ShopData>;
  placeOrder(req: PlaceOrderRequest): Promise<PlaceOrderResult>;
  getOrder(id: string, token: string): Promise<Order | null>;
  /** calls back whenever the order changes; returns a stop function */
  watchOrder(id: string, token: string, cb: (o: Order) => void): () => void;
  claimPayment(id: string, token: string, tid: string, proof?: Blob): Promise<Order>;
  /** a promo code's rules (usage counts hidden), or null */
  lookupCoupon(code: string): Promise<Coupon | null>;

  /* staff */
  signIn(c: { email?: string; password: string; name?: string; role?: StaffRole }): Promise<Staff>;
  signOut(): Promise<void>;
  me(): Promise<Staff | null>;
  loadAdmin(): Promise<AllData>;
  save<K extends DataKey>(key: K, value: AllData[K]): Promise<void>;
  listOrders(sinceISO: string): Promise<Order[]>;
  /** new and changed orders; returns a stop function */
  watchOrders(cb: (o: Order) => void): () => void;
  act(id: string, action: OrderAction): Promise<Order>;
  upload(file: Blob, kind: 'menu' | 'proof'): Promise<string>;
  /** a viewable URL for a stored file (payment screenshots are private) */
  mediaUrl(path: string): Promise<string>;
}

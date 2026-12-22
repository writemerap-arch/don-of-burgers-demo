/** First-run data: the client's config is the starting menu, content and settings. */
import type { ClientConfig } from '../types';
import type { Catalog, Content, PrivateSettings, StoreSettings } from './types';

export interface AllData {
  catalog: Catalog;
  content: Content;
  store: StoreSettings;
  priv: PrivateSettings;
}

export function seedFromConfig(cfg: ClientConfig): AllData {
  const shop = cfg.shop!;
  return structuredClone({
    catalog: { categories: cfg.menu.categories, groups: cfg.menu.groups ?? [] },
    content: shop.content,
    store: {
      hours: cfg.visit.hours,
      phone: cfg.ordering.phone,
      tel: cfg.ordering.tel,
      ...shop.store,
    } as StoreSettings,
    priv: shop.private,
  });
}

/** stored menu over the config's: photos imported by Vite get new URLs each build, so keep the config's URL when an item still has its original photo */
export function mergeCatalog(seed: Catalog, saved: Catalog | null | undefined): Catalog {
  if (!saved) return seed;
  const seedPhotos = new Map(seed.categories.flatMap((c) => c.items.map((i) => [i.id, i])));
  for (const c of saved.categories)
    for (const i of c.items) {
      if (i.photo && !i.photo.startsWith('data:') && !/^https?:/.test(i.photo) && seedPhotos.has(i.id)) {
        i.photo = seedPhotos.get(i.id)!.photo;
        i.photoCredit = seedPhotos.get(i.id)!.photoCredit; // the label belongs to the photo
      }
    }
  return saved;
}

/** same for poster images */
export function mergeContent(seed: Content, saved: Content | null | undefined): Content {
  if (!saved) return seed;
  const imgs = new Map(seed.banners.map((b) => [b.id, b.image]));
  for (const b of saved.banners) if (b.image && !b.image.startsWith('data:') && !/^https?:/.test(b.image) && imgs.has(b.id)) b.image = imgs.get(b.id);
  return saved;
}

export const uid = (n = 12) => {
  const a = new Uint8Array(n);
  crypto.getRandomValues(a);
  return [...a].map((b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
};

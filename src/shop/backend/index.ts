import type { ClientConfig } from '../../types';
import { demoBackend } from './demo';
import type { Backend } from './types';

export type { Backend } from './types';

let cached: Promise<Backend> | null = null;

/** the client's backend: demo (browser) or Supabase (loaded only when used) */
export function getBackend(cfg: ClientConfig): Promise<Backend> {
  if (cached) return cached;
  const b = cfg.shop?.backend;
  cached = b?.kind === 'supabase' ? import('./supabase').then((m) => m.supabaseBackend(cfg, b.url, b.anonKey)) : Promise.resolve(demoBackend(cfg));
  return cached;
}

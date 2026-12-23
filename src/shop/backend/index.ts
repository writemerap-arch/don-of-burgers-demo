import type { ClientConfig } from '../../types';
import { demoBackend } from './demo';
import type { Backend } from './types';

export type { Backend } from './types';

let cached: Promise<Backend> | null = null;

/** the client's backend: demo (browser) or the live PHP server (loaded only when used) */
export function getBackend(cfg: ClientConfig): Promise<Backend> {
  if (cached) return cached;
  cached = cfg.shop?.backend.kind === 'php' ? import('./php').then((m) => m.phpBackend(cfg)) : Promise.resolve(demoBackend(cfg));
  return cached;
}

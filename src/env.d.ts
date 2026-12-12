/// <reference types="vite/client" />
declare module '@client' {
  import type { ClientConfig } from './types';
  const config: ClientConfig;
  export default config;
}

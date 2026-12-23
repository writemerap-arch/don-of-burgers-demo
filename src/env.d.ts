/// <reference types="vite/client" />
interface ImportMetaEnv {
  /** 'php' in the Hostinger build (npm run build:hostinger), empty in the demo */
  readonly VITE_BACKEND?: string;
}
declare module '@client' {
  import type { ClientConfig } from './types';
  const config: ClientConfig;
  export default config;
}

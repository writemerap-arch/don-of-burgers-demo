/// <reference types="vite/client" />
declare module '@client' {
  import type { ClientConfig } from './types';
  const config: ClientConfig;
  export default config;
}

// <model-viewer> is a custom element; its attributes are plain HTML in our templates.
declare module '*.glb?url' {
  const url: string;
  export default url;
}

import { defineConfig } from 'vite';
import { existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

// Pick the client with CLIENT=<slug> (defaults to the first demo).
const client = process.env.CLIENT || 'don-of-burgers';
const configPath = resolve(__dirname, 'clients', client, 'config.ts');
if (!existsSync(configPath)) throw new Error(`No client config at clients/${client}/config.ts`);

export default defineConfig({
  base: process.env.BASE || '/',
  resolve: { alias: { '@client': configPath } },
  build: {
    outDir: process.env.OUT_DIR || `dist/${client}`,
    emptyOutDir: true,
    // two pages: the website and its admin (orders + content)
    rollupOptions: { input: { main: resolve(__dirname, 'index.html'), admin: resolve(__dirname, 'admin/index.html') } },
    chunkSizeWarningLimit: 600 /* three.js (3D showcase) is one ~500 kB lazy chunk */ },
  server: { host: true },
});

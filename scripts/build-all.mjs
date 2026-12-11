#!/usr/bin/env node
// Builds every client into dist/<slug>/ so one deploy serves yoursite.com/<slug>/
import { readdirSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const only = process.argv[2];
// Hosting under a sub-path (e.g. GitHub Pages project site: /<repo>) → BASE_PREFIX=/<repo>
const prefix = (process.env.BASE_PREFIX || '').replace(/\/$/, '');
const clients = readdirSync(join(root, 'clients')).filter(
  (d) => !d.startsWith('_') && existsSync(join(root, 'clients', d, 'config.ts')) && (!only || d === only),
);
for (const slug of clients) {
  console.log(`\n▸ building ${slug}`);
  execSync('npx vite build', {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, CLIENT: slug, BASE: `${prefix}/${slug}/`, OUT_DIR: `dist/${slug}` },
  });
}
// No index page on purpose: prospects must not be able to browse each other's demos.
mkdirSync(join(root, 'dist'), { recursive: true });
writeFileSync(join(root, 'dist', 'robots.txt'), 'User-agent: *\nDisallow: /\n');
console.log(`\n✓ built ${clients.length} demo(s) into dist/`);

#!/usr/bin/env node
// Usage: npm run new-client -- "Joe's Pizza" [--theme fine-dining]
import { cpSync, existsSync, readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const themeIdx = args.indexOf('--theme');
const theme = themeIdx >= 0 ? args.splice(themeIdx, 2)[1] : 'mafia-street';
const name = args.join(' ').trim();
if (!name) {
  console.error('Usage: npm run new-client -- "Restaurant Name" [--theme mafia-street|fine-dining|fresh-cafe]');
  process.exit(1);
}
if (!['mafia-street', 'fine-dining', 'fresh-cafe'].includes(theme)) {
  console.error(`Unknown theme "${theme}"`);
  process.exit(1);
}
const slug = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const dest = join(root, 'clients', slug);
if (existsSync(dest)) {
  console.error(`clients/${slug} already exists`);
  process.exit(1);
}
cpSync(join(root, 'clients', '_template'), dest, { recursive: true });

const initials = name.split(/\s+/).map((w) => w[0]?.toUpperCase() ?? '').join('').slice(0, 3);
const hashtag = name.replace(/[^A-Za-z0-9]/g, '');
const swap = (file) => {
  const s = readFileSync(file, 'utf8')
    .replaceAll('__NAME__', name.replace(/'/g, "\\'"))
    .replaceAll('__SLUG__', slug)
    .replaceAll('__THEME__', theme)
    .replaceAll('__INITIALS__', initials)
    .replaceAll('__HASHTAG__', hashtag);
  writeFileSync(file, s);
};
const walk = (dir) =>
  readdirSync(dir).forEach((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(ts|svg|md)$/.test(f)) swap(p);
  });
walk(dest);

console.log(`\n  Created clients/${slug}  (theme: ${theme})\n`);
console.log('  Next:');
console.log(`    1. Edit clients/${slug}/config.ts (menu, colours, copy)`);
console.log(`    2. Replace clients/${slug}/assets/logo.svg and add photos`);
console.log(`    3. CLIENT=${slug} npm run dev\n`);

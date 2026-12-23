#!/usr/bin/env node
/**
 * Builds one client for real orders on Hostinger (or any PHP 8 + MySQL hosting):
 *
 *   npm run build:hostinger -- don-of-burgers
 *
 * → dist-hostinger/<slug>/      the files that go in public_html
 * → dist-hostinger/<slug>.zip   the same, ready to upload and extract there
 * The setup code it prints is needed once, on /api/setup.php (docs/GO-LIVE.md).
 */
import { execFileSync, execSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const slug = process.argv[2] || 'don-of-burgers';
const cfg = join(root, 'clients', slug, 'config.ts');
if (!existsSync(cfg)) throw new Error(`No client at clients/${slug}`);
if (!readFileSync(cfg, 'utf8').includes("'php'")) throw new Error(`clients/${slug}/config.ts has no live mode: copy the \`live\` lines from clients/don-of-burgers/config.ts`);

const out = join(root, 'dist-hostinger', slug);
rmSync(out, { recursive: true, force: true });
// relative addresses, so it works at the domain's root or in a folder
execSync('npx vite build', { cwd: root, stdio: 'inherit', env: { ...process.env, CLIENT: slug, BASE: './', OUT_DIR: `dist-hostinger/${slug}`, VITE_BACKEND: 'php' } });

const secret = (f) => /[\\/](config|setup-code)\.php$/.test(f);
const isUpload = (f) => /[\\/](uploads|private)[\\/].*\.(jpe?g|png|webp)$/.test(f);
cpSync(join(root, 'server', 'api'), join(out, 'api'), { recursive: true, filter: (f) => !secret(f) && !isUpload(f) });
cpSync(join(root, 'server', 'root.htaccess'), join(out, '.htaccess'));

const letters = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const code = [...randomBytes(12)].map((b) => letters[b % letters.length]).join('').replace(/(.{4})(?=.)/g, '$1-');
writeFileSync(join(out, 'api', 'setup-code.php'), `<?php\n// Type this on /api/setup.php, once.\nreturn '${code}';\n`);

const zip = `${out}.zip`;
rmSync(zip, { force: true });
try {
  execFileSync('zip', ['-qr', zip, '.'], { cwd: out });
} catch {
  execFileSync('tar', ['-a', '-cf', zip, '-C', out, '.']); // Windows and macOS: tar can write zip files
}
console.log(`\n✓ dist-hostinger/${slug}.zip is ready to upload\n  setup code: ${code}\n`);

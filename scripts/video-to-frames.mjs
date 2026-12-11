#!/usr/bin/env node
/**
 * Turns a video into the scroll-scrubbed frame sequence a client's site plays.
 *
 *   npm run frames -- <client-slug> <video.mp4> [--frames 120] [--start 0] [--end 22] [--crop w:h:x:y]
 *
 * Writes clients/<slug>/assets/sequence/desktop/0001.webp … and mobile/0001.webp …
 * Needs ffmpeg on the PATH.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return def;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
};
const frames = Number(opt('frames', 120));
const start = Number(opt('start', 0));
let end = opt('end', null);
const crop = opt('crop', null);
const desktopW = Number(opt('desktop', 720));
const mobileW = Number(opt('mobile', 420));
const quality = Number(opt('quality', 70));
const [slug, video] = args;

if (!slug || !video) {
  console.error('Usage: npm run frames -- <client-slug> <video.mp4> [--frames 120] [--start 0] [--end 22] [--crop w:h:x:y]');
  process.exit(1);
}
const clientDir = join(root, 'clients', slug);
if (!existsSync(join(clientDir, 'config.ts'))) {
  console.error(`No client at clients/${slug}`);
  process.exit(1);
}
const src = resolve(video);
if (end === null) {
  end = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', src]).toString().trim());
} else end = Number(end);
const span = end - start;
const fps = frames / span;

for (const [name, width] of [['desktop', desktopW], ['mobile', mobileW]]) {
  const out = join(clientDir, 'assets', 'sequence', name);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const filters = [crop ? `crop=${crop}` : null, `fps=${fps.toFixed(5)}`, `scale=${width}:-2:flags=lanczos`].filter(Boolean).join(',');
  execFileSync(
    'ffmpeg',
    ['-v', 'error', '-y', '-ss', String(start), '-to', String(end), '-i', src, '-vf', filters, '-frames:v', String(frames),
      '-c:v', 'libwebp', '-quality', String(quality), '-compression_level', '6', join(out, '%04d.webp')],
    { stdio: 'inherit' },
  );
  const files = readdirSync(out);
  const kb = files.reduce((a, f) => a + statSync(join(out, f)).size, 0) / 1024;
  console.log(`${name.padEnd(8)} ${files.length} frames · ${(kb / 1024).toFixed(1)} MB total · ~${Math.round(kb / files.length)} KB/frame`);
}
console.log(`\nDone. Frames are in clients/${slug}/assets/sequence/. The config picks them up automatically.`);

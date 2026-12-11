// Dev-only: renders each procedural ingredient and a few full burgers for visual QA. Not part of the build.
import { Viewer } from './three/viewer';
import type { Layer } from './types';
import cfg from '@client';

const shots: { name: string; build: Layer[]; explode?: number; cam?: [number, number, number]; scale?: number }[] = [
  { name: 'bun-top', build: ['bun-top'], cam: [0, 2.6, 5.2] },
  { name: 'bun-bottom', build: ['bun-bottom'], cam: [0, 3.4, 4.6] },
  { name: 'beef', build: ['beef'], cam: [0, 3, 4.8] },
  { name: 'chicken', build: ['chicken'], cam: [0, 3, 4.8] },
  { name: 'cheese on beef', build: ['beef', 'cheese'], cam: [0, 2.4, 5] },
  { name: 'lettuce + tomato', build: ['bun-bottom', 'lettuce', 'tomato'], cam: [0, 3.6, 4.4] },
  { name: 'jalapeno + pickle', build: ['jalapeno', 'pickle'], cam: [0, 3.6, 4.2] },
  { name: 'onion ring + nachos', build: ['onion-ring', 'nachos', 'sauce:bbq'], cam: [0, 3.2, 4.6] },
];
const all = cfg.menu.categories.flatMap((c: { items: import('./types').MenuItem[] }) => c.items).filter((i: import('./types').MenuItem) => i.build);
for (const it of all.slice(0, 6)) shots.push({ name: it.name, build: it.build! });
shots.push({ name: 'exploded ' + all[0].name, build: all[0].build!, explode: 1 });

const c = document.createElement('canvas');
const v = new Viewer(c, { preserve: true, maxDPR: 1, ao: !location.search.includes('noao') });
v.resize(720, 720);
const g = document.getElementById('g')!;
for (const s of shots) {
  v.burger.setBuild(s.build, false, 7);
  v.burger.explode = s.explode ?? 0;
  const cam = s.cam ?? [0, 2.2, 7.6];
  v.camera.position.set(...cam);
  v.camera.lookAt(0, cam[1] > 3 ? -0.15 : -0.05, 0);
  const sc = s.cam ? 1 : Math.min(1.45, (2.3 / Math.max(v.burger.totalHeight, 1.6)) * 1.3);
  v.burger.root.scale.setScalar(s.explode ? 0.85 : sc);
  v.burger.root.rotation.set(0.12, -0.5, 0);
  v.render();
  g.insertAdjacentHTML('beforeend', `<figure><img src="${c.toDataURL('image/png')}"><figcaption>${s.name}</figcaption></figure>`);
}
document.body.dataset.done = '1';

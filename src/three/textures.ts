import * as THREE from 'three';
import { field, rng } from './noise';

/**
 * Canvas-generated surface maps for the procedural burger. Built once on
 * first use and shared by every viewer (inspector, builder, thumbnails).
 */

type RGB = [number, number, number];
const hex = (h: string): RGB => {
  const c = new THREE.Color(h);
  return [c.r * 255, c.g * 255, c.b * 255];
};
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));
const smooth = (a: number, b: number, t: number) => {
  const x = clamp01((t - a) / (b - a));
  return x * x * (3 - 2 * x);
};

function ramp(stops: [number, string][]) {
  const s = stops.map(([t, c]) => [t, hex(c)] as [number, RGB]);
  return (t: number): RGB => {
    if (t <= s[0][0]) return s[0][1];
    for (let i = 1; i < s.length; i++) {
      if (t <= s[i][0]) return mix(s[i - 1][1], s[i][1], (t - s[i - 1][0]) / (s[i][0] - s[i - 1][0]));
    }
    return s[s.length - 1][1];
  };
}

function canvas(size: number) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return c;
}

/** Fill a canvas pixel by pixel. fn returns [r,g,b] (0-255) or [r,g,b,a]. */
function paint(size: number, fn: (u: number, v: number, i: number) => number[]) {
  const c = canvas(size);
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  for (let y = 0, i = 0; y < size; y++) {
    for (let x = 0; x < size; x++, i++) {
      const p = fn((x + 0.5) / size, (y + 0.5) / size, i);
      img.data[i * 4] = p[0];
      img.data[i * 4 + 1] = p[1];
      img.data[i * 4 + 2] = p[2];
      img.data[i * 4 + 3] = p.length > 3 ? p[3] : 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function toTex(c: HTMLCanvasElement, srgb: boolean, repeat = false) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export interface SurfaceMaps {
  map: THREE.Texture;
  bumpMap: THREE.Texture;
  roughnessMap?: THREE.Texture;
}

const cache = new Map<string, unknown>();
function once<T>(key: string, make: () => T): T {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key) as T;
}

// 512px maps on desktop; 256 on phones (4x less main-thread work, still sharp at that screen size)
const S = typeof window !== 'undefined' && window.matchMedia('(max-width: 899px), (pointer: coarse)').matches ? 256 : 512;

/* ---------- brioche crown (planar top-down projection, centre = top of dome) ---------- */
export const bunCrown = () =>
  once('crown', (): SurfaceMaps => {
    const mott = field(S, 5, 5, 11);
    const band = field(S, 9, 3, 12);
    const fine = field(S, 48, 3, 13);
    const blister = field(S, 22, 2, 14, true);
    const col = ramp([[0, '#6e2c0c'], [0.18, '#813811'], [0.3, '#9a4a16'], [0.38, '#b8661f'], [0.425, '#d49445'], [0.452, '#e8bb73'], [0.475, '#f1cf92'], [0.6, '#f3d39a']]);
    const map = paint(S, (u, v, i) => {
      const d = Math.hypot(u - 0.5, v - 0.5) + (band[i] - 0.5) * 0.035;
      const c = col(d);
      const side = smooth(0.38, 0.45, d);
      const k = 0.86 + mott[i] * 0.26 * (1 - side * 0.7) + (fine[i] - 0.5) * 0.08 * (1 - side);
      return [c[0] * k, c[1] * k, c[2] * k];
    });
    const rough = paint(S, (u, v, i) => {
      const d = Math.hypot(u - 0.5, v - 0.5);
      const r = 0.3 + smooth(0.4, 0.47, d) * 0.32 + (mott[i] - 0.5) * 0.12;
      const g = clamp01(r) * 255;
      return [g, g, g];
    });
    const bump = paint(S, (u, v, i) => {
      const side = smooth(0.38, 0.45, Math.hypot(u - 0.5, v - 0.5));
      const h = mott[i] * 0.35 + (fine[i] * 0.35 + Math.pow(blister[i], 6) * 0.3) * (1 - side);
      const g = h * 255;
      return [g, g, g];
    });
    return { map: toTex(map, true), roughnessMap: toTex(rough, false), bumpMap: toTex(bump, false) };
  });

/* ---------- open crumb (cut faces of the bun) ---------- */
export const crumb = () =>
  once('crumb', (): SurfaceMaps => {
    const base = field(S, 10, 4, 21);
    const fine = field(S, 64, 2, 22);
    const toast = field(S, 3, 3, 23);
    const mapC = paint(S, (u, v, i) => {
      const d = Math.hypot(u - 0.5, v - 0.5);
      // toasted (griddled) cut face: golden centre, darker patches, pale rim
      const t = smooth(0.25, 0.48, d);
      const c = mix(mix(hex('#e2ab62'), hex('#c98a45'), toast[i]), hex('#f3dcaa'), t * 0.8);
      const k = 0.9 + base[i] * 0.14 + (fine[i] - 0.5) * 0.08;
      return [c[0] * k, c[1] * k, c[2] * k];
    });
    const bumpC = paint(S, (_u, _v, i) => {
      const g = (0.55 + base[i] * 0.25 + fine[i] * 0.2) * 255;
      return [g, g, g];
    });
    // pores: same random set on colour + height
    const r = rng(77);
    const cm = mapC.getContext('2d')!;
    const cb = bumpC.getContext('2d')!;
    const k = S / 512;
    for (let i = 0, n = Math.round(1400 * k * k); i < n; i++) {
      const x = r() * S, y = r() * S;
      const rx = (1.2 + Math.pow(r(), 2.2) * 7) * Math.max(k, 0.6), ry = rx * (0.45 + r() * 0.5), a = r() * Math.PI;
      cm.save(); cm.translate(x, y); cm.rotate(a); cm.scale(1, ry / rx);
      const g = cm.createRadialGradient(0, 0, 0, 0, 0, rx);
      g.addColorStop(0, 'rgba(120,70,25,0.55)'); g.addColorStop(0.7, 'rgba(150,95,40,0.25)'); g.addColorStop(1, 'rgba(255,240,200,0)');
      cm.fillStyle = g; cm.beginPath(); cm.arc(0, 0, rx, 0, Math.PI * 2); cm.fill(); cm.restore();
      cb.save(); cb.translate(x, y); cb.rotate(a); cb.scale(1, ry / rx);
      cb.fillStyle = 'rgba(0,0,0,0.6)'; cb.beginPath(); cb.arc(0, 0, rx, 0, Math.PI * 2); cb.fill(); cb.restore();
    }
    return { map: toTex(mapC, true), bumpMap: toTex(bumpC, false) };
  });

/* ---------- seared beef ---------- */
export const beef = () =>
  once('beef', (): SurfaceMaps => {
    const big = field(S, 6, 4, 31);
    const grain = field(S, 40, 3, 32, true);
    const char = field(S, 18, 3, 33);
    const fat = field(S, 70, 2, 34);
    const map = paint(S, (_u, _v, i) => {
      let c = mix(hex('#33180b'), hex('#7d4423'), smooth(0.25, 0.75, big[i]));
      c = mix(c, hex('#120703'), smooth(0.58, 0.78, char[i]) * 0.85);
      c = mix(c, hex('#9b6440'), smooth(0.72, 0.9, fat[i]) * 0.55);
      const k = 0.85 + grain[i] * 0.3;
      return [c[0] * k, c[1] * k, c[2] * k];
    });
    const rough = paint(S, (_u, _v, i) => {
      const g = clamp01(0.42 + char[i] * 0.4 - smooth(0.6, 0.85, big[i]) * 0.2) * 255;
      return [g, g, g];
    });
    const bump = paint(S, (_u, _v, i) => {
      const g = (grain[i] * 0.55 + big[i] * 0.25 + (1 - fat[i]) * 0.2) * 255;
      return [g, g, g];
    });
    return { map: toTex(map, true, true), roughnessMap: toTex(rough, false, true), bumpMap: toTex(bump, false, true) };
  });

/* ---------- crunchy breading (zinger, onion ring, nachos) ---------- */
export const breading = () =>
  once('breading', (): SurfaceMaps => {
    const big = field(S, 7, 4, 41);
    const crumbs = field(S, 36, 4, 42, true);
    const dark = field(S, 14, 3, 43);
    const map = paint(S, (_u, _v, i) => {
      let c = mix(hex('#9a4f14'), hex('#e3a24c'), smooth(0.25, 0.8, big[i]));
      c = mix(c, hex('#6a300b'), smooth(0.55, 0.85, dark[i]) * 0.75);
      c = mix(c, hex('#f7cf85'), smooth(0.8, 0.95, crumbs[i]) * 0.7);
      const k = 0.85 + crumbs[i] * 0.28;
      return [c[0] * k, c[1] * k, c[2] * k];
    });
    const bump = paint(S, (_u, _v, i) => {
      const g = (Math.pow(crumbs[i], 1.6) * 0.75 + big[i] * 0.25) * 255;
      return [g, g, g];
    });
    return { map: toTex(map, true, true), bumpMap: toTex(bump, false, true) };
  });

/* ---------- produce cross-sections (drawn with 2D paths) ---------- */
export const tomatoSlice = () =>
  once('tomato', () => {
    const N = 512, c = canvas(N), x = c.getContext('2d')!, r = rng(5);
    const R = N / 2;
    x.translate(R, R);
    x.fillStyle = '#b8160e'; x.beginPath(); x.arc(0, 0, R, 0, 7); x.fill();
    const flesh = x.createRadialGradient(0, 0, R * 0.2, 0, 0, R * 0.95);
    flesh.addColorStop(0, '#ea5a3e'); flesh.addColorStop(0.8, '#d42a18'); flesh.addColorStop(1, '#c0200f');
    x.fillStyle = flesh; x.beginPath(); x.arc(0, 0, R * 0.95, 0, 7); x.fill();
    // radial vascular streaks in the wall
    for (let i = 0; i < 90; i++) {
      const a = r() * Math.PI * 2, r0 = R * (0.2 + r() * 0.3), r1 = R * (0.75 + r() * 0.2);
      x.strokeStyle = `rgba(255,${150 + r() * 60},${110 + r() * 40},${0.08 + r() * 0.12})`;
      x.lineWidth = 1 + r() * 2.5;
      x.beginPath(); x.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); x.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); x.stroke();
    }
    const lobes = 4;
    for (let i = 0; i < lobes; i++) {
      const a = (i / lobes) * Math.PI * 2 + 0.3;
      x.save(); x.rotate(a);
      // locule: jelly chamber with seeds
      const g = x.createRadialGradient(R * 0.5, 0, 4, R * 0.5, 0, R * 0.34);
      g.addColorStop(0, '#f8a070'); g.addColorStop(0.7, '#f27f55'); g.addColorStop(1, '#e8513a');
      x.fillStyle = g;
      x.beginPath(); x.ellipse(R * 0.5, 0, R * 0.3, R * 0.25, 0, 0, 7); x.fill();
      for (let s = 0; s < 9; s++) {
        const sa = r() * Math.PI * 2, sd = Math.sqrt(r()) * R * 0.2;
        x.fillStyle = `rgba(${240 + r() * 15},${205 + r() * 30},${140 + r() * 30},0.9)`;
        x.beginPath(); x.ellipse(R * 0.5 + Math.cos(sa) * sd, Math.sin(sa) * sd, 7, 4.5, sa, 0, 7); x.fill();
      }
      x.restore();
    }
    const core = x.createRadialGradient(0, 0, 0, 0, 0, R * 0.2);
    core.addColorStop(0, '#f9b19a'); core.addColorStop(1, 'rgba(240,110,80,0)');
    x.fillStyle = core; x.beginPath(); x.arc(0, 0, R * 0.22, 0, 7); x.fill();
    return toTex(c, true);
  });

export const jalapenoSlice = () =>
  once('jalapeno', () => {
    const N = 256, c = canvas(N), x = c.getContext('2d')!, r = rng(9);
    const R = N / 2;
    x.translate(R, R);
    x.fillStyle = '#244f14'; x.beginPath(); x.arc(0, 0, R, 0, 7); x.fill();
    x.fillStyle = '#8ab54a'; x.beginPath(); x.arc(0, 0, R * 0.88, 0, 7); x.fill();
    // hollow: transparent where alpha < .5
    x.globalCompositeOperation = 'destination-out';
    x.beginPath(); x.arc(0, 0, R * 0.62, 0, 7); x.fill();
    x.globalCompositeOperation = 'source-over';
    // ribs with seeds
    for (let i = 0; i < 3; i++) {
      x.save(); x.rotate((i / 3) * Math.PI * 2 + 0.4);
      x.fillStyle = '#c9d987'; x.fillRect(R * 0.3, -6, R * 0.36, 12);
      for (let s = 0; s < 4; s++) {
        x.fillStyle = '#f2ecc4'; x.beginPath(); x.ellipse(R * (0.33 + r() * 0.25), (r() - 0.5) * 18, 9, 6, r() * 3, 0, 7); x.fill();
      }
      x.restore();
    }
    x.fillStyle = '#d6e29c'; x.beginPath(); x.arc(0, 0, R * 0.24, 0, 7); x.fill();
    return toTex(c, true);
  });

export const pickleSlice = () =>
  once('pickle', () => {
    const N = 256, c = canvas(N), x = c.getContext('2d')!, r = rng(13);
    const R = N / 2;
    x.translate(R, R);
    x.fillStyle = '#3d5718'; x.beginPath(); x.arc(0, 0, R, 0, 7); x.fill();
    const g = x.createRadialGradient(0, 0, 0, 0, 0, R * 0.9);
    g.addColorStop(0, '#c7c879'); g.addColorStop(0.6, '#a9ad55'); g.addColorStop(1, '#8c9a3c');
    x.fillStyle = g; x.beginPath(); x.arc(0, 0, R * 0.9, 0, 7); x.fill();
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + r() * 0.2;
      x.fillStyle = 'rgba(238,232,190,0.9)';
      x.beginPath(); x.ellipse(Math.cos(a) * R * 0.42, Math.sin(a) * R * 0.42, 9, 5, a, 0, 7); x.fill();
    }
    return toTex(c, true);
  });

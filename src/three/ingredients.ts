import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Layer } from '../types';
import { fbm3, rng } from './noise';
import { beef, breading, bunCrown, crumb, jalapenoSlice, pickleSlice, tomatoSlice } from './textures';

/**
 * Procedural burger ingredients. Each factory returns a Group whose bottom
 * sits at y = 0 plus the height it occupies in the stack. Burger radius ≈ 1.
 * Surfaces get canvas-generated colour, roughness and bump maps (textures.ts),
 * and the meshes are displaced with fractal noise so nothing looks lathe-perfect.
 */

export interface Built {
  object: THREE.Group;
  height: number;
  label: string;
}

/* ---------- helpers ---------- */

const smooth = (a: number, b: number, t: number) => {
  const x = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return x * x * (3 - 2 * x);
};

function lathe(points: [number, number][], segments = 96) {
  return new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), segments);
}

/** Apply a displacement to every vertex, weld the lathe seam and rebuild smooth normals. */
function sculpt(geo: THREE.BufferGeometry, fn: (v: THREE.Vector3) => void) {
  geo.deleteAttribute('uv');
  geo.deleteAttribute('normal');
  const g = mergeVertices(geo, 1e-5);
  geo.dispose();
  const pos = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    fn(v);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/** Top-down projection: centre of the burger → uv (.5, .5). */
function planarUV(geo: THREE.BufferGeometry, scale: number) {
  const pos = geo.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = pos.getX(i) * scale + 0.5;
    uv[i * 2 + 1] = pos.getZ(i) * scale + 0.5;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

function phys(opts: THREE.MeshPhysicalMaterialParameters) {
  return new THREE.MeshPhysicalMaterial({ roughness: 0.7, metalness: 0, ...opts });
}

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], shadows = true) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = shadows;
  m.receiveShadow = true;
  return m;
}

function disc(radius: number, mat: THREE.Material, y: number, down = false, segs = 72) {
  const m = mesh(new THREE.CircleGeometry(radius, segs).rotateX(down ? Math.PI / 2 : -Math.PI / 2), mat, false);
  m.position.y = y;
  return m;
}

/* ---------- sauces ---------- */

const SAUCES: Record<string, string> = {
  bbq: '#4a1708',
  smokey: '#4a1708',
  mayo: '#f1ead2',
  garlic: '#efe8cf',
  spicy: '#ec7a35',
  dynamite: '#f07a3a',
  cheese: '#f7b02a',
  italian: '#f3c64a',
  ketchup: '#a3130c',
  special: '#eea25a',
};

/* ---------- bun ---------- */

const CROWN_R = 1.08;
const CROWN_UV = 0.435; // rad 1.08 → uv distance .47 (pale band in the crown texture)

function crownMaterial() {
  const t = bunCrown();
  return phys({
    map: t.map, roughnessMap: t.roughnessMap, bumpMap: t.bumpMap, bumpScale: 1.4,
    clearcoat: 0.6, clearcoatRoughness: 0.28, sheen: 0.4, sheenColor: new THREE.Color('#ffcf8a'), sheenRoughness: 0.6,
  });
}

function crumbMaterial() {
  const t = crumb();
  return phys({ map: t.map, bumpMap: t.bumpMap, bumpScale: 2.2, roughness: 0.92 });
}

function bunTop(seed: number): Built {
  const pts: [number, number][] = [[0.94, 0], [0.99, 0.012], [1.04, 0.04], [1.07, 0.09], [CROWN_R, 0.14]];
  const N = 30;
  for (let i = 1; i <= N; i++) {
    const a = (i / N) * (Math.PI / 2);
    pts.push([CROWN_R * Math.pow(Math.cos(a), 0.82), 0.14 + 0.58 * Math.pow(Math.sin(a), 0.68)]);
  }
  const shape = (v: THREE.Vector3) => {
    const n = fbm3(v.x * 1.8 + seed, v.y * 1.8, v.z * 1.8, 3, seed);
    const k = 1 + n * 0.03;
    v.x *= k;
    v.z *= k * 0.975;
    v.y += n * 0.03 * smooth(0.1, 0.7, v.y);
  };
  const geo = planarUV(sculpt(lathe(pts, 128), shape), CROWN_UV);
  const g = new THREE.Group();
  g.add(mesh(geo, crownMaterial()));
  g.add(disc(0.95, crumbMaterial(), 0.002, true));

  // Sesame seeds: teardrops, laid flat on the dome, densest on top.
  const r = rng(seed * 7 + 3);
  const sg = new THREE.SphereGeometry(0.026, 12, 8);
  const sp = sg.attributes.position;
  for (let i = 0; i < sp.count; i++) {
    let x = sp.getX(i) * 0.55, y = sp.getY(i) * 0.32;
    const z = sp.getZ(i);
    const taper = 1 - Math.max(0, z / 0.026) * 0.55;
    x *= taper;
    y *= taper;
    sp.setXYZ(i, x, y, z);
  }
  sg.computeVertexNormals();
  const count = 150;
  const seeds = new THREE.InstancedMesh(sg, phys({ color: '#ffffff', roughness: 0.42, clearcoat: 0.3 }), count);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  const prof = (a: number) => new THREE.Vector3(CROWN_R * Math.pow(Math.cos(a), 0.82), 0.14 + 0.58 * Math.pow(Math.sin(a), 0.68), 0);
  const col = new THREE.Color();
  for (let i = 0; i < count; i++) {
    // area-ish weighting toward the crown, keep clear of the lower band
    const a = THREE.MathUtils.lerp(0.42, 1.52, Math.pow(r(), 0.7));
    const phi = r() * Math.PI * 2;
    const p0 = prof(a), p1 = prof(a + 0.01);
    const p = new THREE.Vector3(Math.cos(phi) * p0.x, p0.y, Math.sin(phi) * p0.x);
    const tangent = new THREE.Vector3(Math.cos(phi) * (p1.x - p0.x), p1.y - p0.y, Math.sin(phi) * (p1.x - p0.x)).normalize();
    const around = new THREE.Vector3(-Math.sin(phi), 0, Math.cos(phi));
    const n = new THREE.Vector3().crossVectors(around, tangent).normalize();
    if (n.y < 0) n.negate();
    shape(p);
    p.addScaledVector(n, 0.002);
    q.setFromUnitVectors(up, n);
    q.multiply(new THREE.Quaternion().setFromAxisAngle(up, r() * Math.PI * 2));
    m4.compose(p, q, new THREE.Vector3(1, 1, 1).multiplyScalar(0.85 + r() * 0.3));
    seeds.setMatrixAt(i, m4);
    seeds.setColorAt(i, col.set('#f6e8c4').lerp(new THREE.Color('#d9b47a'), r() * 0.45));
  }
  seeds.castShadow = true;
  g.add(seeds);
  return { object: g, height: 0.72, label: 'Toasted brioche crown' };
}

function bunBottom(seed: number): Built {
  const pts: [number, number][] = [[0.9, 0], [0.98, 0.012], [1.03, 0.05], [1.05, 0.12], [1.045, 0.19], [1.01, 0.25], [0.96, 0.272]];
  const geo = planarUV(
    sculpt(lathe(pts, 128), (v) => {
      const n = fbm3(v.x * 2 + 9, v.y * 2, v.z * 2, 3, seed);
      v.x *= 1 + n * 0.02;
      v.z *= (1 + n * 0.02) * 0.975;
    }),
    CROWN_UV,
  );
  const g = new THREE.Group();
  g.add(mesh(geo, crownMaterial()));
  const cut = disc(0.965, crumbMaterial(), 0.272);
  cut.scale.z = 0.975;
  g.add(cut);
  g.add(disc(0.9, phys({ color: '#c98a4a', roughness: 0.9 }), 0.001, true));
  return { object: g, height: 0.28, label: 'Toasted bun heel' };
}

/* ---------- proteins ---------- */

function patty(seed: number): Built {
  const pts: [number, number][] = [
    [0, 0], [0.35, 0], [0.7, 0], [0.97, 0.004], [1.06, 0.03], [1.1, 0.075], [1.12, 0.125], [1.1, 0.18], [1.05, 0.22], [0.96, 0.245],
    [0.75, 0.256], [0.5, 0.262], [0.25, 0.265], [0, 0.266],
  ];
  const geo = planarUV(
    sculpt(lathe(pts, 160), (v) => {
      const rad = Math.hypot(v.x, v.z);
      const big = fbm3(v.x * 1.7 + seed, v.y * 1.7, v.z * 1.7, 3, seed);
      const crag = fbm3(v.x * 7, v.y * 7, v.z * 7, 3, seed + 5);
      const edge = smooth(0.8, 1.08, rad);
      if (rad > 1e-4) {
        const k = 1 + big * 0.05 + crag * 0.05 * edge;
        v.x *= k;
        v.z *= k;
      }
      const top = smooth(0.12, 0.24, v.y);
      v.y += (big * 0.035 + crag * 0.014) * top + crag * 0.025 * edge;
    }),
    0.42,
  );
  const t = beef();
  const g = new THREE.Group();
  g.add(mesh(geo, phys({
    map: t.map, roughnessMap: t.roughnessMap, bumpMap: t.bumpMap, bumpScale: 3,
    clearcoat: 0.35, clearcoatRoughness: 0.45, sheen: 0.3, sheenColor: new THREE.Color('#7a3d1d'),
  })));
  return { object: g, height: 0.26, label: 'Beef patty' };
}

function chicken(seed: number): Built {
  const r = rng(seed);
  const p1 = r() * 6;
  const sphere = new THREE.SphereGeometry(1, 128, 64);
  const geo = sculpt(sphere, (v) => {
    const phi = Math.atan2(v.z, v.x);
    const outline = 1.13 + 0.1 * Math.sin(3 * phi + p1) + 0.05 * Math.sin(7 * phi + p1 * 2);
    const crag = fbm3(v.x * 6, v.y * 6, v.z * 6, 4, seed) ;
    const big = fbm3(v.x * 1.5, v.y * 1.5, v.z * 1.5, 2, seed + 3);
    const k = outline + crag * 0.07 + big * 0.05;
    v.x *= k;
    v.z *= k;
    v.y = v.y * 0.21 + crag * 0.06 + big * 0.035 + 0.21;
  });
  // uv scaled up so the crumb texture tiles twice across the fillet
  const pos = geo.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = pos.getX(i) * 0.9 + pos.getY(i) * 0.6;
    uv[i * 2 + 1] = pos.getZ(i) * 0.9 - pos.getY(i) * 0.6;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const t = breading();
  const g = new THREE.Group();
  g.add(mesh(geo, phys({ map: t.map, bumpMap: t.bumpMap, bumpScale: 4, roughness: 0.82, sheen: 0.5, sheenColor: new THREE.Color('#ffd28a') })));
  return { object: g, height: 0.4, label: 'Crispy zinger fillet' };
}

/* ---------- cheese: a real slab that drapes over the edge ---------- */

function cheese(seed: number): Built {
  const r = rng(seed);
  const drips = Array.from({ length: 4 }, () => ({ a: r() * Math.PI * 2, w: 0.1 + r() * 0.14, d: 0.12 + r() * 0.2 }));
  const box = new THREE.BoxGeometry(2.08, 0.04, 2.08, 80, 1, 80);
  const geo = sculpt(box, (v) => {
    let x = v.x, z = v.z;
    let rad = Math.hypot(x, z);
    // soften the square into a melted, rounded-corner slice
    if (rad > 1.12) {
      const k = (1.12 + (rad - 1.12) * 0.55) / rad;
      x *= k; z *= k; rad *= k;
    }
    let drop = 0;
    if (rad > 1.0) drop = Math.pow(rad - 1.0, 1.2) * 1.7;
    const a = Math.atan2(z, x);
    for (const d of drips) {
      const da = Math.abs(Math.atan2(Math.sin(a - d.a), Math.cos(a - d.a)));
      if (da < d.w && rad > 1.05) drop += Math.pow(1 - da / d.w, 1.5) * d.d * (rad - 1.08) * 4;
    }
    // hanging cheese pulls in toward the stack as it falls
    const k = rad > 1.15 ? Math.max(1.15 / rad, 1 - Math.min(drop, 0.5) * 0.2) : 1;
    const wob = fbm3(x * 2.2, 0, z * 2.2, 3, seed) * 0.018;
    v.set(x * k, v.y + 0.075 - drop + wob, z * k);
  });
  const g = new THREE.Group();
  const m = mesh(geo, phys({
    color: '#f0940a', roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.18,
    sheen: 0.35, sheenColor: new THREE.Color('#ffc95a'), sheenRoughness: 0.4,
  }));
  m.rotation.y = r() * Math.PI;
  g.add(m);
  return { object: g, height: 0.08, label: 'Melted cheddar' };
}

/* ---------- produce ---------- */

function lettuce(seed: number): Built {
  const g = new THREE.Group();
  const r = rng(seed);
  const mat = phys({ vertexColors: true, roughness: 0.42, clearcoat: 0.4, clearcoatRoughness: 0.3, side: THREE.DoubleSide, sheen: 0.5, sheenColor: new THREE.Color('#e9ffb0') });
  const inner = new THREE.Color('#c9df86'), outer = new THREE.Color('#3b8a1f'), c = new THREE.Color();
  for (let l = 0; l < 3; l++) {
    const span = Math.PI * (1.05 + r() * 0.35);
    const geo = new THREE.RingGeometry(0.08, 1.24, 180, 14, 0, span).rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const off = r() * 10;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const rad = Math.hypot(x, z);
      const a = Math.atan2(z, x);
      const e = Math.pow(rad / 1.24, 2.4);
      const ruffle = Math.sin(a * 11 + off + fbm3(x * 2, l, z * 2, 2, seed) * 4) * 0.45 + fbm3(x * 6, l * 3, z * 6, 3, seed + l) * 1.1;
      const k = 1 + ruffle * 0.06 * e;
      const y = 0.025 + ruffle * 0.11 * e - e * 0.06 + l * 0.014 + fbm3(x * 1.5, l, z * 1.5, 2, seed + 9) * 0.03;
      pos.setXYZ(i, x * k, y, z * k);
      const vein = Math.pow(Math.abs(Math.sin(a * 7 + off)), 40) * (1 - e) * 0.5;
      c.copy(inner).lerp(outer, Math.min(1, e * 1.25 + 0.05)).lerp(inner, vein);
      colors.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const leaf = mesh(geo, mat);
    leaf.rotation.y = (l / 3) * Math.PI * 2 + r();
    g.add(leaf);
  }
  return { object: g, height: 0.07, label: 'Crisp lettuce' };
}

function tomato(seed: number): Built {
  const g = new THREE.Group();
  const r = rng(seed);
  const skin = phys({ color: '#b5160d', roughness: 0.25, clearcoat: 0.8, clearcoatRoughness: 0.15, side: THREE.DoubleSide });
  const face = phys({ map: tomatoSlice(), roughness: 0.28, clearcoat: 0.9, clearcoatRoughness: 0.1 });
  const n = 3;
  for (let i = 0; i < n; i++) {
    const s = new THREE.Group();
    const rad = 0.5 + r() * 0.05;
    s.add(mesh(new THREE.CylinderGeometry(rad, rad * 0.97, 0.075, 56, 1, true), skin));
    s.add(disc(rad, face, 0.0375, false, 56));
    s.add(disc(rad * 0.97, face, -0.0375, true, 56));
    const a = (i / n) * Math.PI * 2 + r();
    s.position.set(Math.cos(a) * 0.48, 0.04 + i * 0.01, Math.sin(a) * 0.48);
    s.rotation.set((r() - 0.5) * 0.12, r() * 6, (r() - 0.5) * 0.12);
    g.add(s);
  }
  return { object: g, height: 0.085, label: 'Fresh tomato' };
}

function onion(seed: number): Built {
  const g = new THREE.Group();
  const r = rng(seed);
  const mat = phys({ color: '#f1e3ef', roughness: 0.25, transmission: 0.35, thickness: 0.15, clearcoat: 0.6, sheen: 0.5, sheenColor: new THREE.Color('#d8a0d8') });
  for (let i = 0; i < 6; i++) {
    const R = 0.2 + r() * 0.28;
    const t = mesh(new THREE.TorusGeometry(R, 0.024, 10, 64).rotateX(Math.PI / 2).scale(1, 0.7, 1), mat);
    t.position.set((r() - 0.5) * 1.1, 0.022, (r() - 0.5) * 1.1);
    g.add(t);
  }
  return { object: g, height: 0.04, label: 'Sliced onion' };
}

function onionRing(seed: number): Built {
  const geo = sculpt(new THREE.TorusGeometry(0.64, 0.115, 28, 96).rotateX(Math.PI / 2), (v) => {
    const n = fbm3(v.x * 8, v.y * 8, v.z * 8, 3, seed) * 0.03;
    v.multiplyScalar(1 + n * 0.35);
    v.y += n;
  });
  const pos = geo.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = pos.getX(i) * 1.2 + pos.getY(i);
    uv[i * 2 + 1] = pos.getZ(i) * 1.2 - pos.getY(i);
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const t = breading();
  const g = new THREE.Group();
  const m = mesh(geo, phys({ map: t.map, bumpMap: t.bumpMap, bumpScale: 4, roughness: 0.85 }));
  m.position.y = 0.115;
  g.add(m);
  return { object: g, height: 0.21, label: 'Crispy onion ring' };
}

function jalapenos(seed: number): Built {
  const g = new THREE.Group();
  const r = rng(seed);
  const skin = phys({ color: '#2b5c17', roughness: 0.22, clearcoat: 0.9, side: THREE.DoubleSide });
  const face = phys({ map: jalapenoSlice(), alphaTest: 0.5, roughness: 0.35, clearcoat: 0.6, side: THREE.DoubleSide });
  const R = 0.15;
  for (let i = 0; i < 12; i++) {
    const s = new THREE.Group();
    s.add(mesh(new THREE.CylinderGeometry(R, R, 0.028, 28, 1, true), skin));
    const top = mesh(new THREE.CircleGeometry(R, 28).rotateX(-Math.PI / 2), face, false);
    top.position.y = 0.014;
    const bot = top.clone();
    bot.position.y = -0.014;
    s.add(top, bot);
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 0.95;
    s.position.set(Math.cos(a) * d, 0.02 + r() * 0.02, Math.sin(a) * d);
    s.rotation.set((r() - 0.5) * 0.45, r() * 6, (r() - 0.5) * 0.45);
    s.scale.set(1, 1, 0.88 + r() * 0.2);
    g.add(s);
  }
  return { object: g, height: 0.05, label: 'Jalapeños' };
}

function pickles(seed: number): Built {
  const g = new THREE.Group();
  const r = rng(seed);
  const R = 0.21;
  const geo = new THREE.CylinderGeometry(R, R, 0.035, 96, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const rad = Math.hypot(x, z);
    if (rad < 1e-4) continue;
    const a = Math.atan2(z, x);
    const k = 1 + Math.sin(a * 16) * 0.05 * (rad / R);
    pos.setX(i, x * k);
    pos.setZ(i, z * k);
  }
  geo.computeVertexNormals();
  const mats = [
    phys({ color: '#3f5a19', roughness: 0.3, clearcoat: 0.8 }),
    phys({ map: pickleSlice(), roughness: 0.3, clearcoat: 0.7 }),
    phys({ map: pickleSlice(), roughness: 0.3, clearcoat: 0.7 }),
  ];
  for (let i = 0; i < 7; i++) {
    const m = mesh(geo, mats);
    const a = (i / 7) * Math.PI * 2 + r() * 0.5, d = 0.35 + r() * 0.45;
    m.position.set(Math.cos(a) * d, 0.022 + r() * 0.02, Math.sin(a) * d);
    m.rotation.set((r() - 0.5) * 0.35, r() * 6, (r() - 0.5) * 0.35);
    g.add(m);
  }
  return { object: g, height: 0.05, label: 'Pickles' };
}

function mushroom(seed: number): Built {
  const g = new THREE.Group();
  const r = rng(seed);
  const shape = new THREE.Shape();
  shape.moveTo(-0.22, 0);
  shape.quadraticCurveTo(-0.25, 0.23, 0, 0.25);
  shape.quadraticCurveTo(0.25, 0.23, 0.22, 0);
  shape.lineTo(0.075, 0);
  shape.lineTo(0.06, -0.17);
  shape.lineTo(-0.06, -0.17);
  shape.lineTo(-0.075, 0);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.03, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.008, bevelSegments: 3, curveSegments: 18 }).rotateX(-Math.PI / 2);
  const mat = phys({ color: '#c9a77a', roughness: 0.45, clearcoat: 0.5, clearcoatRoughness: 0.3 });
  const edge = phys({ color: '#7a5634', roughness: 0.5, clearcoat: 0.5 });
  for (let i = 0; i < 9; i++) {
    const m = mesh(geo, [mat, edge]);
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 0.75;
    m.position.set(Math.cos(a) * d, 0.02 + r() * 0.015, Math.sin(a) * d);
    m.rotation.set((r() - 0.5) * 0.2, r() * Math.PI * 2, 0);
    g.add(m);
  }
  return { object: g, height: 0.05, label: 'Sautéed mushrooms' };
}

function nachos(seed: number): Built {
  const g = new THREE.Group();
  const r = rng(seed);
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.32);
  shape.quadraticCurveTo(0.17, 0.09, 0.28, -0.16);
  shape.quadraticCurveTo(0, -0.12, -0.28, -0.16);
  shape.quadraticCurveTo(-0.17, 0.09, 0, 0.32);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.018, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.008, bevelSegments: 2, curveSegments: 10 });
  const t = breading();
  const mat = phys({ color: '#ffd889', map: t.map, bumpMap: t.bumpMap, bumpScale: 2, roughness: 0.8 });
  for (let i = 0; i < 9; i++) {
    const m = mesh(geo, mat);
    const a = (i / 9) * Math.PI * 2 + r() * 0.4;
    const d = 0.45 + r() * 0.35;
    m.position.set(Math.cos(a) * d, 0.06 + r() * 0.05, Math.sin(a) * d);
    m.rotation.set(-Math.PI / 2 + (r() - 0.5) * 0.7, (r() - 0.5) * 0.5, a + Math.PI / 2);
    g.add(m);
  }
  return { object: g, height: 0.12, label: 'Nacho crunch' };
}

function sauce(seed: number, which: string): Built {
  const color = which.startsWith('#') ? which : SAUCES[which] ?? SAUCES.special;
  const g = new THREE.Group();
  const r = rng(seed);
  const geo = new THREE.RingGeometry(0.01, 1.04, 160, 6).rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const rad = Math.hypot(x, z);
    const a = Math.atan2(z, x);
    const k = 1 + Math.sin(a * 9 + seed) * 0.03 + Math.sin(a * 4) * 0.03;
    // a slight dome so the sauce reads as a thick glossy pool
    pos.setXYZ(i, x * k, 0.012 + (1 - Math.pow(rad / 1.04, 3)) * 0.012, z * k);
  }
  geo.computeVertexNormals();
  const mat = phys({ color, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05, side: THREE.DoubleSide });
  g.add(mesh(geo, mat, false));
  const dripGeo = new THREE.SphereGeometry(0.06, 16, 12);
  const dp = dripGeo.attributes.position;
  for (let i = 0; i < dp.count; i++) {
    const y = dp.getY(i);
    const t = y < 0 ? 1 - Math.min(1, -y / 0.06) * 0.35 : 1;
    dp.setXYZ(i, dp.getX(i) * t, y < 0 ? y * 2.2 : y * 0.6, dp.getZ(i) * t * 0.7);
  }
  dripGeo.computeVertexNormals();
  for (let i = 0; i < 4; i++) {
    const a = r() * Math.PI * 2;
    const d = mesh(dripGeo, mat);
    d.scale.setScalar(0.7 + r() * 0.6);
    d.position.set(Math.cos(a) * 1.04, 0.0, Math.sin(a) * 1.04);
    d.rotation.y = -a + Math.PI / 2;
    g.add(d);
  }
  const NAMES: Record<string, string> = { bbq: 'Smokey BBQ sauce', smokey: 'Smokey BBQ sauce', mayo: 'Mayo', garlic: 'Garlic mayo', spicy: 'Spicy mayo', dynamite: 'Dynamite sauce', cheese: 'House cheese sauce', italian: 'Italian cheese sauce', ketchup: 'Ketchup', special: 'House sauce' };
  return { object: g, height: 0.028, label: NAMES[which] ?? 'House sauce' };
}

export function buildLayer(layer: Layer, seed: number): Built {
  if (layer.startsWith('sauce')) return sauce(seed, layer.split(':')[1] ?? 'special');
  switch (layer) {
    case 'bun-top': return bunTop(seed);
    case 'bun-bottom': return bunBottom(seed);
    case 'beef': return patty(seed);
    case 'chicken': return chicken(seed);
    case 'cheese': return cheese(seed);
    case 'lettuce': return lettuce(seed);
    case 'tomato': return tomato(seed);
    case 'onion': return onion(seed);
    case 'onion-ring': return onionRing(seed);
    case 'jalapeno': return jalapenos(seed);
    case 'pickle': return pickles(seed);
    case 'mushroom': return mushroom(seed);
    case 'nachos': return nachos(seed);
    default: return sauce(seed, 'special');
  }
}

/** Dispose geometry + materials. Shared generated textures are cached and kept. */
export function disposeObject(obj: THREE.Object3D) {
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.geometry) m.geometry.dispose();
    const mat = m.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
    else mat?.dispose();
  });
}

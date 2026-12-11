/** Small deterministic value-noise toolkit for procedural food surfaces (no deps). */

export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
}

function hash(ix: number, iy: number, iz: number, s: number) {
  let n = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(iz, 1440662683) + Math.imul(s, 1274126177)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  n ^= n >>> 16;
  return (n >>> 0) / 4294967295;
}

const fade = (t: number) => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** 3D value noise in [0, 1]. */
export function vnoise3(x: number, y: number, z: number, seed = 0) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = fade(x - ix), fy = fade(y - iy), fz = fade(z - iz);
  const c = (dx: number, dy: number, dz: number) => hash(ix + dx, iy + dy, iz + dz, seed);
  return lerp(
    lerp(lerp(c(0, 0, 0), c(1, 0, 0), fx), lerp(c(0, 1, 0), c(1, 1, 0), fx), fy),
    lerp(lerp(c(0, 0, 1), c(1, 0, 1), fx), lerp(c(0, 1, 1), c(1, 1, 1), fx), fy),
    fz,
  );
}

/** Fractal 3D noise in roughly [-1, 1]. */
export function fbm3(x: number, y: number, z: number, octaves = 4, seed = 0) {
  let sum = 0, amp = 0.5, norm = 0, f = 1;
  for (let o = 0; o < octaves; o++) {
    sum += (vnoise3(x * f, y * f, z * f, seed + o * 17) * 2 - 1) * amp;
    norm += amp;
    amp *= 0.5;
    f *= 2.03;
  }
  return sum / norm;
}

/**
 * Tileable fractal noise field, size×size, values in [0, 1].
 * `ridged` folds the noise for crumbly/crusty peaks.
 * Lattice values are precomputed per octave so this stays fast enough for the main thread.
 */
export function field(size: number, freq: number, octaves: number, seed: number, ridged = false) {
  const out = new Float32Array(size * size);
  const fx = new Float32Array(size);
  const ix0 = new Int32Array(size);
  let amp = 0.5, norm = 0, f = freq;
  for (let o = 0; o < octaves; o++) {
    const lat = new Float32Array(f * f);
    for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) lat[j * f + i] = hash(i, j, 0, seed + o * 31);
    for (let x = 0; x < size; x++) {
      const u = (x / size) * f;
      ix0[x] = Math.floor(u);
      fx[x] = fade(u - ix0[x]);
    }
    for (let y = 0; y < size; y++) {
      const v = (y / size) * f;
      const iy = Math.floor(v);
      const ty = fade(v - iy);
      const r0 = (iy % f) * f, r1 = ((iy + 1) % f) * f;
      const row = y * size;
      for (let x = 0; x < size; x++) {
        const a = ix0[x], b = (a + 1) % f, tx = fx[x];
        const top = lat[r0 + a] + (lat[r0 + b] - lat[r0 + a]) * tx;
        const bot = lat[r1 + a] + (lat[r1 + b] - lat[r1 + a]) * tx;
        let n = top + (bot - top) * ty;
        if (ridged) n = 1 - Math.abs(n * 2 - 1);
        out[row + x] += n * amp;
      }
    }
    norm += amp;
    amp *= 0.5;
    f *= 2;
  }
  for (let i = 0; i < out.length; i++) out[i] /= norm;
  return out;
}

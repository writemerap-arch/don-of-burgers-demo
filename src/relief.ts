/**
 * Photo relief: a dish rebuilt in 3D from one photo (see scripts/photo-to-3d.py).
 *
 * The cut-out photo is draped over a surface made from its depth map. The front is
 * the photo; the back is its mirror, so the dish has volume and can turn about ±30°.
 * Layer cuts split it into slabs that separate for the exploded view, and each cut
 * gets a lid textured with patches of the ingredient just inside it, at their real size.
 * Lighting adds a moving sheen and a warm rim on top of the photo's own light.
 */
import * as THREE from 'three';

export interface ReliefMeta {
  aspect: number; // height / width of the cut-out
  zmax: number; // depth scale, as a fraction of width
  cuts: number[][][]; // polylines of [x, y] points in 0..1, top cut first
}

export interface ReliefState {
  explode: number; // 0 assembled, 1 fully apart
  yaw: number; // degrees
  pitch: number; // degrees
  zoom: number; // 1 = fit
  shiftX: number; // horizontal offset of the dish in the frame, as a fraction of view width
  light: number; // sweep of the key light, -1..1
  squash: number; // impact squash on landing, 0..1
}

const VERT = /* glsl */ `
  varying vec2 vUv; varying vec3 vN; varying vec3 vV; varying float vSide; varying vec3 vP;
  #ifdef LID
  attribute vec4 swatch; varying vec4 vSw;
  #endif
  void main() {
    vUv = uv;
    vP = position;
    #ifdef LID
    vSw = swatch;
    #endif
    vSide = abs(normal.x) / max(length(normal), 1e-4);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vN = normalize(mat3(modelMatrix) * normal);
    vV = normalize(cameraPosition - wp.xyz);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }`;

const FRAG = /* glsl */ `
  uniform sampler2D map; uniform sampler2D sideMap;
  uniform vec3 keyDir; uniform vec3 rimDir; uniform vec3 rimColor; uniform float lidShade;
  varying vec2 vUv; varying vec3 vN; varying vec3 vV; varying float vSide; varying vec3 vP;
  #ifdef LID
  varying vec4 vSw; // the patch of photo to texture this cut face from: u0, v0, u1, v1
  uniform float wToV; // one dish width in photo heights
  vec2 hash2(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
  #endif
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  void main() {
    vec3 sc = texture2D(sideMap, vec2(0.5, vUv.y)).rgb;
    #ifdef LID
      // a cut face shows the ingredient itself: small patches of the photo from just inside
      // the cut, each turned at random and scattered over the face at their real size, so it
      // reads as that ingredient's surface (cheese, crust, sauce) with no stripes
      float sv = (vSw.w - vSw.y) * 0.6;           // patch size, photo heights
      float su = sv / wToV;                      // the same size in widths (= u, = world units)
      // each patch is drawn larger than its photo size: the face is seen almost edge-on, and
      // small detail would squash into streaks. Big patches read as blobs of cheese, bacon, crust.
      vec2 p = vP.xz / (su * PATCH_SCALE);
      vec2 ci = floor(p), cf = fract(p);
      // patches jump around the photo, so give the texture lookup smooth gradients (otherwise
      // the GPU sees huge jumps and falls back to a blurred average of the whole photo)
      vec2 gx = dFdx(p) * 0.5 * vec2(su, sv), gy = dFdy(p) * 0.5 * vec2(su, sv);
      // one seed per face; rounded, because an interpolated value wobbles a little per pixel
      // and the hash would turn that into noise
      float seed = floor(vSw.y * 997.0 + 0.5);
      vec3 acc = vec3(0.0); float wsum = 0.0;
      for (int dy = 0; dy < 2; dy++) for (int dx = 0; dx < 2; dx++) {
        vec2 cell = ci + vec2(float(dx), float(dy));
        vec2 d = cf - vec2(float(dx), float(dy)); // -1..1 across this patch's reach
        float w = (1.0 - abs(d.x)) * (1.0 - abs(d.y)); w *= w;
        vec2 h = hash2(cell + seed);
        float a = hash(cell + 7.3) * 6.2832;
        mat2 rot = mat2(cos(a), sin(a), -sin(a), cos(a));
        vec2 q = rot * d * 0.5;
        vec2 centre = mix(vSw.xy + vec2(su, sv) * 0.72, vSw.zw - vec2(su, sv) * 0.72, h);
        acc += textureGrad(map, centre + q * vec2(su, sv), rot * gx, rot * gy).rgb * w; wsum += w;
      }
      vec4 c = vec4(acc / wsum, 1.0);
      // blending patches softens contrast a little: give it back, then shade it as an inner face
      c.rgb = clamp((c.rgb - 0.5) * 1.15 + 0.5, 0.0, 1.0);
      float mid = 1.0 - smoothstep(0.0, 0.3, abs(vP.z));
      c.rgb = mix(c.rgb, sc, 0.08) * (1.0 - 0.12 * mid) * lidShade;
    #else
      vec4 c = texture2D(map, vUv);
      if (c.a < 0.5) discard;
      // where the surface turns side-on the photo has no real pixels: use the layer's own colour
      c.rgb = mix(c.rgb, sc * 0.9, smoothstep(0.62, 0.95, vSide));
    #endif
    vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
    float lum = dot(c.rgb, vec3(0.299, 0.587, 0.114));
    float dif = clamp(dot(n, keyDir), 0.0, 1.0);
    vec3 h = normalize(keyDir + vV);
    float gloss = smoothstep(0.35, 0.8, lum); // bun glaze and melted cheese shine, meat stays matte
    float spec = pow(clamp(dot(n, h), 0.0, 1.0), 56.0) * gloss * 0.5;
    float fres = pow(1.0 - clamp(dot(n, vV), 0.0, 1.0), 3.0);
    float rim = fres * clamp(dot(n, rimDir) * 0.5 + 0.5, 0.0, 1.0);
    vec3 col = c.rgb * mix(0.8, 1.1, dif) + spec * vec3(1.0, 0.95, 0.85) + rim * rimColor * 0.45;
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }`;

function pixels(img: HTMLImageElement, w = img.naturalWidth, h = img.naturalHeight) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(img, 0, 0, w, h);
  return x.getImageData(0, 0, w, h).data;
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image();
    i.decoding = 'async';
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = src;
  });
}

/** y (0..1, from top) of a cut polyline at x (0..1) */
function cutAt(cut: number[][], x: number) {
  if (x <= cut[0][0]) return cut[0][1];
  for (let i = 1; i < cut.length; i++) {
    const [x1, y1] = cut[i];
    if (x <= x1) {
      const [x0, y0] = cut[i - 1];
      return y0 + ((y1 - y0) * (x - x0)) / Math.max(x1 - x0, 1e-6);
    }
  }
  return cut[cut.length - 1][1];
}

export class Relief {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(22, 1, 0.01, 50);
  readonly root = new THREE.Group(); // turns
  layers: THREE.Mesh[] = [];
  /** per layer: label anchor on the outline (local coords), left and right */
  anchors: { left: THREE.Vector3; right: THREE.Vector3 }[] = [];
  private shadow!: THREE.Mesh;
  private mat!: THREE.ShaderMaterial;
  private lidMat!: THREE.ShaderMaterial;
  private height = 1;
  private base: number[] = []; // resting y of each layer
  private v = new THREE.Vector3();
  private size = { w: 1, h: 1 };

  constructor(readonly canvas: HTMLCanvasElement, private mobile: boolean) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setClearColor(0x000000, 0);
    this.scene.add(this.root);
  }

  async load(colorUrl: string, depthUrl: string, meta: ReliefMeta) {
    const [cimg, dimg] = await Promise.all([loadImage(colorUrl), loadImage(depthUrl)]);
    const W = dimg.naturalWidth, H = dimg.naturalHeight;
    const D = pixels(dimg);
    const A = pixels(cimg, W, H); // colour at depth resolution: alpha mask + side colours

    // side colours: median-ish (mean of the inner 60%) colour of each row
    const side = new Uint8Array(H * 4);
    let last = [140, 90, 40];
    for (let y = 0; y < H; y++) {
      let x0 = -1, x1 = -1;
      for (let x = 0; x < W; x++) if (A[(y * W + x) * 4 + 3] > 127) { if (x0 < 0) x0 = x; x1 = x; }
      if (x1 - x0 > 8) {
        const a = Math.round(x0 + (x1 - x0) * 0.2), b = Math.round(x0 + (x1 - x0) * 0.8);
        const s = [0, 0, 0]; let n = 0;
        for (let x = a; x <= b; x++) { const k = (y * W + x) * 4; if (A[k + 3] > 127) { s[0] += A[k]; s[1] += A[k + 1]; s[2] += A[k + 2]; n++; } }
        if (n) last = s.map((v) => v / n);
      }
      side.set([last[0], last[1], last[2], 255], (H - 1 - y) * 4);
    }
    const sideTex = new THREE.DataTexture(side, 1, H, THREE.RGBAFormat);
    sideTex.colorSpace = THREE.SRGBColorSpace;
    sideTex.magFilter = THREE.LinearFilter;
    sideTex.needsUpdate = true;

    const map = new THREE.Texture(cimg);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    map.needsUpdate = true;

    const uniforms = {
      map: { value: map }, sideMap: { value: sideTex },
      keyDir: { value: new THREE.Vector3(-0.5, 0.7, 0.6).normalize() },
      rimDir: { value: new THREE.Vector3(0.8, 0.3, -0.5).normalize() },
      rimColor: { value: new THREE.Color('#ffa24a') },
      lidShade: { value: 1 },
    };
    this.mat = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide });
    this.lidMat = new THREE.ShaderMaterial({
      uniforms: { ...uniforms, lidShade: { value: 0.92 }, wToV: { value: (W - 1) / (H - 1) } },
      vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, defines: { LID: '', PATCH_SCALE: '3.5' },
    });

    // ---- geometry
    const step = this.mobile ? 2 : 1;
    const gw = Math.floor((W - 1) / step) + 1, gh = Math.floor((H - 1) / step) + 1;
    const N = gw * gh;
    const P = new Float32Array(N * 3), U = new Float32Array(N * 2), ok = new Uint8Array(N), L = new Int8Array(N);
    const cuts = meta.cuts ?? [];
    this.height = (H - 1) / (W - 1);
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
      const px = Math.min(i * step, W - 1), py = Math.min(j * step, H - 1), k = (py * W + px) * 4, v = j * gw + i;
      const z = (((D[k] << 8) | D[k + 1]) / 65535) * meta.zmax;
      P[v * 3] = px / (W - 1) - 0.5; P[v * 3 + 1] = (H - 1 - py) / (W - 1); P[v * 3 + 2] = z;
      U[v * 2] = px / (W - 1); U[v * 2 + 1] = 1 - py / (H - 1);
      ok[v] = A[k + 3] > 127 ? 1 : 0;
      const nx = px / (W - 1), ny = py / (H - 1);
      let layer = 0;
      for (const c of cuts) if (ny > cutAt(c, nx)) layer++;
      L[v] = layer;
    }

    // each triangle belongs to one layer, so neighbouring layers share their boundary
    // vertices and close up without a seam when assembled
    const layerCount = cuts.length + 1;
    const triLayer: number[][] = Array.from({ length: layerCount }, () => []);
    for (let j = 0; j < gh - 1; j++) for (let i = 0; i < gw - 1; i++) {
      const a = j * gw + i, b = a + 1, c = a + gw, d = c + 1;
      if (ok[a] && ok[b] && ok[c]) triLayer[L[a]].push(a, c, b);
      if (ok[b] && ok[c] && ok[d]) triLayer[L[d]].push(b, c, d);
    }
    const RINGS = 10; // lid vertices front to back
    for (let li = 0; li < layerCount; li++) {
      const pos: number[] = [], uv: number[] = [], idx: number[] = [];
      const remap = new Int32Array(N).fill(-1);
      const vert = (v: number) => {
        if (remap[v] < 0) { remap[v] = pos.length / 3; pos.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); uv.push(U[v * 2], U[v * 2 + 1]); }
        return remap[v];
      };
      const tris = triLayer[li];
      if (!tris.length) continue;
      for (const t of tris) idx.push(vert(t));
      // back: mirrored copy
      const nFront = pos.length / 3;
      for (let q = 0; q < nFront; q++) { pos.push(pos[q * 3], pos[q * 3 + 1], -pos[q * 3 + 2]); uv.push(uv[q * 2], uv[q * 2 + 1]); }
      const nIdx = idx.length;
      for (let t = 0; t < nIdx; t += 3) idx.push(idx[t] + nFront, idx[t + 2] + nFront, idx[t + 1] + nFront);

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      geo.computeBoundingBox();

      // lids where this layer was cut. Front and back edges meet the photo at the cut;
      // towards the middle a lid reads rows further into the layer, so it shows the
      // ingredient's own texture rather than one colour per column stretched front to back.
      const lidPos: number[] = [], lidUv: number[] = [], lidN: number[] = [], lidSw: number[] = [], lidIdx: number[] = [];
      for (const [dir, cutIndex] of [[1, li - 1], [-1, li]] as const) {
        if (cutIndex < 0 || cutIndex >= cuts.length) continue;
        // columns where this layer meets the cut: [grid column, vertex, layer thickness]
        const cols: [number, number, number][] = [];
        for (let i = 0; i < gw; i++) {
          // first (top lid) or last (bottom lid) row of this layer in column i
          let row = -1, rows = 0;
          for (let j = 0; j < gh; j++) if (remap[j * gw + i] >= 0) { rows++; if (dir === -1 || row < 0) row = j; }
          if (row < 0) continue;
          // only where the layer actually meets the cut (not its own outline)
          const ny = Math.min(row * step, H - 1) / (H - 1), nx = Math.min(i * step, W - 1) / (W - 1);
          if (Math.abs(ny - cutAt(cuts[cutIndex], nx)) > 0.02) continue;
          cols.push([i, row * gw + i, (rows * step) / (H - 1)]);
        }
        if (cols.length < 2) continue;
        // the swatch: the middle of the layer, from just inside the cut to most of its depth
        const us = cols.map((c) => U[c[1] * 2]), vs = cols.map((c) => U[c[1] * 2 + 1]).sort((a, b) => a - b);
        const thick = cols.map((c) => c[2]).sort((a, b) => a - b)[cols.length >> 1];
        const bandH = Math.min(Math.max(thick * 0.75, 0.03), 0.1);
        const u0 = Math.min(...us), u1 = Math.max(...us), vc = vs[vs.length >> 1];
        const va = dir === 1 ? vc - bandH : vc + 0.006, vb = dir === 1 ? vc - 0.006 : vc + bandH;
        // across the layer, take the best-lit 45% of its width: shadowed gaps between
        // ingredients would make the face look dark and empty
        const py0 = Math.round((1 - vb) * (H - 1)), py1 = Math.round((1 - va) * (H - 1));
        const px0 = Math.round(u0 * (W - 1)), px1 = Math.round(u1 * (W - 1));
        const good: number[] = [];
        for (let x = px0; x <= px1; x++) {
          let g = 0;
          for (let y = py0; y <= py1; y++) {
            const k = (y * W + x) * 4;
            if (A[k + 3] > 127 && A[k] * 0.3 + A[k + 1] * 0.59 + A[k + 2] * 0.11 > 70) g++;
          }
          good.push(g);
        }
        const win = Math.max(2, Math.round(good.length * 0.45));
        let best = 0, sum = 0, bestSum = -1;
        for (let x = 0; x < good.length; x++) {
          sum += good[x] - (x >= win ? good[x - win] : 0);
          if (x >= win - 1 && sum > bestSum) { bestSum = sum; best = x - win + 1; }
        }
        const su0 = (px0 + best) / (W - 1), su1 = (px0 + best + win) / (W - 1);
        const sw = [su0, va, su1, vb];
        let prev = -1, prevI = -2;
        for (const [i, v] of cols) {
          if (i !== prevI + 1) prev = -1; // a gap in the cut: start a new strip
          prevI = i;
          const base = lidPos.length / 3;
          const x = P[v * 3], y = P[v * 3 + 1], z = Math.max(P[v * 3 + 2], 0.002);
          for (let r = 0; r <= RINGS; r++) {
            const f = r / RINGS; // 0 front .. 1 back
            lidPos.push(x, y, z * (1 - 2 * f));
            lidUv.push(U[v * 2], U[v * 2 + 1]);
            lidN.push(0, dir, 0);
            lidSw.push(...sw);
          }
          if (prev >= 0) {
            for (let r = 0; r < RINGS; r++) {
              const a = prev + r, b = prev + r + 1, c = base + r, d = base + r + 1;
              if (dir === 1) lidIdx.push(a, c, b, b, c, d);
              else lidIdx.push(a, b, c, b, d, c);
            }
          }
          prev = base;
        }
      }

      const mesh = new THREE.Mesh(geo, this.mat);
      if (lidIdx.length) {
        const lg = new THREE.BufferGeometry();
        lg.setAttribute('position', new THREE.Float32BufferAttribute(lidPos, 3));
        lg.setAttribute('uv', new THREE.Float32BufferAttribute(lidUv, 2));
        lg.setAttribute('normal', new THREE.Float32BufferAttribute(lidN, 3));
        lg.setAttribute('swatch', new THREE.Float32BufferAttribute(lidSw, 4));
        lg.setIndex(lidIdx);
        mesh.add(new THREE.Mesh(lg, this.lidMat));
      }

      // label anchors: the outline at the layer's middle height
      const bb = geo.boundingBox!;
      const midY = (bb.min.y + bb.max.y) / 2;
      let lx = 0, rx = 0;
      for (let q = 0; q < nFront; q++) {
        if (Math.abs(pos[q * 3 + 1] - midY) < (bb.max.y - bb.min.y) * 0.25) { lx = Math.min(lx, pos[q * 3]); rx = Math.max(rx, pos[q * 3]); }
      }
      this.anchors.push({ left: new THREE.Vector3(lx, midY, 0), right: new THREE.Vector3(rx, midY, 0) });
      this.layers.push(mesh);
      this.root.add(mesh);
    }
    // everything sits on y = 0, centred
    this.base = this.layers.map(() => 0);

    // soft contact shadow
    const sc = document.createElement('canvas');
    sc.width = sc.height = 128;
    const g = sc.getContext('2d')!;
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, 'rgba(0,0,0,0.75)');
    grad.addColorStop(0.55, 'rgba(0,0,0,0.3)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    this.shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.25, 0.75),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false }),
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = -0.005;
    this.scene.add(this.shadow);
  }

  get layerCount() {
    return this.layers.length;
  }

  resize(w: number, h: number) {
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.mobile ? 1.75 : 2));
    this.renderer.setSize(w, h, false);
    this.size = { w, h };
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** gap between layers at full explode, in dish widths */
  gap = 0.17;

  update(s: ReliefState, t: number) {
    const n = this.layers.length;
    const mid = (n - 1) / 2;
    const e = s.explode;
    this.layers.forEach((m, i) => {
      m.position.y = this.base[i] + (mid - i) * this.gap * e;
      m.rotation.y = THREE.MathUtils.degToRad((i - mid) * 4 * e + Math.sin(t * 0.7 + i) * 1.2 * e);
      m.position.z = Math.sin(i * 1.7) * 0.02 * e;
    });
    // landing squash
    const sq = s.squash;
    this.root.scale.set(1 + sq * 0.035, 1 - sq * 0.06, 1 + sq * 0.035);
    this.root.rotation.y = THREE.MathUtils.degToRad(s.yaw);

    // the heel drops by mid * gap * e; lift everything so it stays on the floor
    const lift = mid * this.gap * e;
    this.root.position.y = lift;
    const totalH = this.height + this.gap * (n - 1) * e;
    this.shadow.scale.setScalar(1 - e * 0.25);
    (this.shadow.material as THREE.MeshBasicMaterial).opacity = 1 - e * 0.55;

    // camera: frame the whole stack (fit height or width), a little from above
    const centerY = totalH / 2;
    const vfov = THREE.MathUtils.degToRad(this.camera.fov);
    const fitH = totalH * 1.12, fitW = 1.3;
    const dist = Math.max(fitH, fitW / this.camera.aspect) / 2 / Math.tan(vfov / 2) / s.zoom + 0.6;
    const p = THREE.MathUtils.degToRad(s.pitch);
    this.camera.position.set(0, centerY + Math.sin(p) * dist, Math.cos(p) * dist);
    this.camera.lookAt(0, centerY, 0);
    // shift the dish sideways in frame without changing perspective
    // (setViewOffset also sets the aspect, so it must get the real size)
    const { w, h } = this.size;
    this.camera.setViewOffset(w, h, -s.shiftX * w, 0, w, h);

    const k = this.mat.uniforms.keyDir.value as THREE.Vector3;
    k.set(-0.55 + s.light * 0.9, 0.7, 0.6).normalize();
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  /** screen position (px within the canvas) of a layer's left/right anchor */
  project(i: number, side: 'left' | 'right', w: number, h: number) {
    const m = this.layers[i];
    if (!m) return null;
    this.v.copy(this.anchors[i][side]);
    m.localToWorld(this.v);
    this.v.project(this.camera);
    return { x: (this.v.x * 0.5 + 0.5) * w, y: (-this.v.y * 0.5 + 0.5) * h };
  }

  dispose() {
    this.renderer.dispose();
  }
}

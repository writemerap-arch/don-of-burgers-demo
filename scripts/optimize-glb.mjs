// Prepare a phone/photogrammetry scan for the 3D showcase:
// life-size, base on the floor (so AR places it correctly), unlit (a scan's lighting is already
// baked into its texture), mesh reduced to a phone-friendly size, WebP textures ≤2048px, quantized.
//   npm run glb -- <in.glb> <out.glb> <width in metres, e.g. 0.13>
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRMaterialsUnlit } from '@gltf-transform/extensions';
import { center, dedup, prune, quantize, textureCompress, weld, getBounds, simplify } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const [src, out, widthM = '0.13', maxTris = '120000'] = process.argv.slice(2);
if (!src || !out) {
  console.error('usage: npm run glb -- <in.glb> <out.glb> [widthMetres=0.13] [maxTriangles=120000]');
  process.exit(1);
}
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(src);
const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0];

let b = getBounds(scene);
const k = Number(widthM) / Math.max(b.max[0] - b.min[0], b.max[2] - b.min[2]);
const wrap = doc.createNode('item').setScale([k, k, k]);
for (const n of scene.listChildren()) { scene.removeChild(n); wrap.addChild(n); }
scene.addChild(wrap);

const prims = () => doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives());
const tris = () => prims().reduce((s, p) => s + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3, 0);
const before = tris();

// Unlit: show the scanned colours as captured. Normals are then unused, and dropping them lets
// welding merge the per-face corners many scanners write, which is what makes simplifying work.
const unlit = doc.createExtension(KHRMaterialsUnlit);
for (const m of doc.getRoot().listMaterials()) m.setExtension('KHR_materials_unlit', unlit.createUnlit());
for (const p of prims()) p.setAttribute('NORMAL', null);

const steps = [center({ pivot: 'below' }), dedup(), weld()];
if (before > Number(maxTris)) {
  await MeshoptSimplifier.ready;
  steps.push(simplify({ simplifier: MeshoptSimplifier, ratio: Number(maxTris) / before, error: 0.01 }));
}
steps.push(prune(), textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 88, resize: [2048, 2048] }), quantize({ quantizePosition: 14, quantizeTexcoord: 12 }));
await doc.transform(...steps);

b = getBounds(scene);
console.log(`triangles: ${Math.round(before)} → ${Math.round(tris())}`);
console.log('bounds (m):', b.min.map((v) => v.toFixed(3)).join(', '), '→', b.max.map((v) => v.toFixed(3)).join(', '));
for (const t of doc.getRoot().listTextures()) console.log('texture', t.getMimeType(), t.getSize()?.join('×'), Math.round(t.getImage().byteLength / 1024) + ' KB');
await io.write(out, doc);

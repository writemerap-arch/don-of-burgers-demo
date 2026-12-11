import * as THREE from 'three';
import gsap from 'gsap';
import type { Layer } from '../types';
import { buildLayer, disposeObject } from './ingredients';

interface Slot {
  holder: THREE.Group;
  base: number;
  height: number;
  drop: number;
  spin: number;
  label: string;
}

const GAP = 0.36; // extra spacing per layer when fully exploded

function blobTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(0,0,0,0.55)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.25)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * A stack of ingredient layers that can be rebuilt (with a drop-in
 * animation) and exploded apart (0 = assembled, 1 = fully exploded).
 */
export class Burger {
  readonly root = new THREE.Group();
  readonly stack = new THREE.Group();
  slots: Slot[] = [];
  explode = 0;
  private center = { h: 0 };
  private blob: THREE.Mesh;
  private floor: THREE.Mesh;
  private seedBase = Math.floor(Math.random() * 1000);

  constructor() {
    this.root.add(this.stack);
    this.blob = new THREE.Mesh(
      new THREE.PlaneGeometry(3.6, 3.6).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false }),
    );
    this.floor = new THREE.Mesh(
      new THREE.PlaneGeometry(8, 8).rotateX(-Math.PI / 2),
      new THREE.ShadowMaterial({ opacity: 0.2 }),
    );
    this.floor.receiveShadow = true;
    this.root.add(this.blob, this.floor);
  }

  get totalHeight() {
    return this.center.h + this.explode * GAP * Math.max(this.slots.length - 1, 0);
  }

  private current: Layer[] = [];

  /** Rebuild in place, animating only the layers from the first change upward (used by the builder). */
  morph(build: Layer[]) {
    let k = 0;
    while (k < this.current.length && k < build.length && this.current[k] === build[k]) k++;
    this.setBuild(build, false);
    this.slots.forEach((s, i) => {
      if (i < k) return;
      s.drop = 1.4 + (i - k) * 0.25;
      gsap.to(s, { drop: 0, duration: 0.55, delay: (i - k) * 0.04, ease: 'back.out(1.8)' });
    });
  }

  setBuild(build: Layer[], animate = true, seed = this.seedBase) {
    this.current = [...build];
    // Old layers fly out (top first), then get disposed.
    const leaving = this.slots;
    leaving.forEach((s, i) => {
      if (!animate) {
        this.stack.remove(s.holder);
        disposeObject(s.holder);
        return;
      }
      const order = leaving.length - 1 - i;
      gsap.to(s.holder.position, { y: s.holder.position.y + 2.5, duration: 0.45, delay: order * 0.03, ease: 'power2.in' });
      gsap.to(s.holder.scale, {
        x: 0.001, y: 0.001, z: 0.001, duration: 0.45, delay: order * 0.03, ease: 'power2.in',
        onComplete: () => { this.stack.remove(s.holder); disposeObject(s.holder); },
      });
    });

    // New layers drop in from above (bottom first).
    let y = 0;
    this.slots = build.map((layer, i) => {
      const built = buildLayer(layer, seed + i * 31);
      const holder = new THREE.Group();
      holder.add(built.object);
      this.stack.add(holder);
      const slot: Slot = { holder, base: y, height: built.height, drop: 0, spin: (i % 2 ? 1 : -1) * 0.25 * i, label: built.label };
      y += built.height;
      return slot;
    });
    const newH = y;

    if (animate) {
      const delay = leaving.length ? 0.35 : 0;
      this.slots.forEach((s, i) => {
        s.drop = 3.2 + i * 0.35;
        s.holder.scale.setScalar(0.001);
        gsap.to(s, { drop: 0, spin: 0, duration: 0.75, delay: delay + i * 0.07, ease: 'back.out(1.6)' });
        gsap.to(s.holder.scale, { x: 1, y: 1, z: 1, duration: 0.35, delay: delay + i * 0.07, ease: 'power2.out' });
      });
      gsap.to(this.center, { h: newH, duration: 0.8, delay, ease: 'power3.out' });
    } else {
      this.slots.forEach((s) => (s.spin = 0));
      this.center.h = newH;
    }
  }

  /** World-space centre of layer i (after explode), for UI callouts. */
  layerWorldPosition(i: number, target = new THREE.Vector3()) {
    const s = this.slots[i];
    if (!s) return target.setFromMatrixPosition(this.root.matrixWorld);
    target.set(0, s.height / 2, 0);
    return s.holder.localToWorld(target);
  }

  update() {
    const n = this.slots.length;
    this.slots.forEach((s, i) => {
      s.holder.position.y = s.base + this.explode * GAP * i + s.drop;
      s.holder.rotation.y = s.spin + this.explode * (i - n / 2) * 0.09;
    });
    this.stack.position.y = -this.totalHeight / 2;
    const bottom = this.stack.position.y;
    this.floor.position.y = bottom - 0.005;
    this.blob.position.y = bottom - 0.002;
    const k = 1 - this.explode * 0.4;
    this.blob.scale.setScalar(k);
    (this.blob.material as THREE.MeshBasicMaterial).opacity = 1 - this.explode * 0.5;
  }

  dispose() {
    this.slots.forEach((s) => disposeObject(s.holder));
    disposeObject(this.blob);
    disposeObject(this.floor);
  }
}

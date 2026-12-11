import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { Burger } from './burger';
import type { Layer } from '../types';

export interface ViewerOptions {
  shadows?: boolean;
  maxDPR?: number;
  rimColor?: string;
  preserve?: boolean;
  /** Screen-space ambient occlusion (contact shading between layers). Defaults on for desktop-class devices. */
  ao?: boolean;
}

const lowPower = () => window.matchMedia('(max-width: 899px), (pointer: coarse)').matches;

/**
 * Food-photography light rig baked into an environment map: a big overhead
 * softbox, a warm key strip, a coloured rim strip and a dim bounce card.
 * Gives the glossy bun and cheese real-looking highlights.
 */
function studioEnvironment(renderer: THREE.WebGLRenderer, rim: string) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0b0806');
  const panel = (w: number, h: number, color: string, intensity: number, pos: [number, number, number]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide }));
    m.position.set(...pos);
    m.lookAt(0, 0, 0);
    scene.add(m);
  };
  panel(7, 7, '#fff6ea', 2.4, [0, 8, 1]); // overhead softbox
  panel(2.2, 7, '#ffe9cc', 5, [6, 2.5, 4]); // key strip, front-right
  panel(1.4, 7, rim, 4, [-6, 1.5, -4]); // rim strip, back-left
  panel(5, 3, '#fff2e0', 0.9, [-5, 0.5, 6]); // fill card
  panel(12, 12, '#5a3420', 0.35, [0, -6, 0]); // warm table bounce
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(scene, 0.02).texture;
  pmrem.dispose();
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    m.geometry?.dispose();
    (m.material as THREE.Material | undefined)?.dispose();
  });
  return env;
}

/** Renderer + camera + studio lighting + one burger. Used by the 3D inspector, the builder and thumbnails. */
export class Viewer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
  readonly burger = new Burger();
  protected rim: THREE.DirectionalLight;
  private composer: EffectComposer | null = null;
  private ao: GTAOPass | null = null;

  constructor(readonly canvas: HTMLCanvasElement, opts: ViewerOptions = {}) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: !!opts.preserve, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, opts.maxDPR ?? 1.75));
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = opts.shadows ?? true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    const rimColor = opts.rimColor ?? '#ffb02e';
    this.scene.environment = studioEnvironment(this.renderer, rimColor);
    this.scene.environmentIntensity = 0.9;

    this.camera.position.set(0, 0.95, 8);
    this.camera.lookAt(0, 0, 0);

    this.scene.add(new THREE.HemisphereLight('#fff1d6', '#2a1a10', 0.25));
    const key = new THREE.DirectionalLight('#fff0d8', 2.2);
    key.position.set(3.5, 6, 4);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 20;
    const sc = key.shadow.camera as THREE.OrthographicCamera;
    sc.left = sc.bottom = -3.2;
    sc.right = sc.top = 3.2;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.015;
    key.shadow.radius = 3;
    this.scene.add(key);
    this.rim = new THREE.DirectionalLight(rimColor, 1.6);
    this.rim.position.set(-5, 2.5, -4);
    this.scene.add(this.rim);

    this.scene.add(this.burger.root);

    if (opts.ao ?? !lowPower()) {
      const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
      const rt = new THREE.WebGLRenderTarget(Math.max(size.x, 1), Math.max(size.y, 1), { type: THREE.HalfFloatType, samples: 4 });
      this.composer = new EffectComposer(this.renderer, rt);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.ao = new GTAOPass(this.scene, this.camera, size.x, size.y);
      this.ao.updateGtaoMaterial({ radius: 0.35, distanceExponent: 1.4, thickness: 1, scale: 1.1, samples: 16 });
      this.ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
      this.ao.blendIntensity = 0.9;
      this.composer.addPass(this.ao);
      this.composer.addPass(new OutputPass());
    }
  }

  setBuild(build: Layer[], animate = true) {
    this.burger.setBuild(build, animate);
  }

  /** Visible world height/width on the z = 0 plane. */
  viewSize() {
    const dist = this.camera.position.length();
    const h = 2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * dist;
    return { h, w: h * this.camera.aspect };
  }

  resize(w = this.canvas.clientWidth, h = this.canvas.clientHeight) {
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.composer) {
      this.composer.setPixelRatio(this.renderer.getPixelRatio());
      this.composer.setSize(w, h);
    }
  }

  render() {
    this.burger.update();
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.burger.dispose();
    this.composer?.dispose();
    this.ao?.dispose();
    this.renderer.dispose();
  }
}

/* ---------- thumbnails: a 3D "photo" for items without a real one ---------- */

let thumbViewer: Viewer | null = null;
export function renderThumbnail(build: Layer[], rim: string, size = 520): string {
  if (!thumbViewer) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    thumbViewer = new Viewer(c, { preserve: true, maxDPR: 1, rimColor: rim, ao: true });
    thumbViewer.resize(size, size);
    thumbViewer.camera.position.set(0, 2.2, 7.6);
    thumbViewer.camera.lookAt(0, -0.1, 0);
    thumbViewer.camera.updateProjectionMatrix();
  }
  const v = thumbViewer;
  v.burger.setBuild(build, false, 7);
  const s = 2.3 / Math.max(v.burger.totalHeight, 1.6);
  v.burger.root.scale.setScalar(Math.min(1.45, s * 1.3));
  v.burger.root.rotation.set(0.12, -0.5, 0);
  v.render();
  return v.canvas.toDataURL('image/webp', 0.88);
}

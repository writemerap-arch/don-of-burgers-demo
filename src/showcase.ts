/**
 * 3D showcase: <model-viewer> (Google) renders a photogrammetry scan with
 * orbit controls, pinned labels and phone AR (Scene Viewer / Quick Look / WebXR).
 * The library (~200 KB gz incl. three.js) loads only as the section approaches.
 */
export function setupShowcase() {
  const section = document.querySelector<HTMLElement>('.showcase');
  if (!section) return;
  const mv = section.querySelector('model-viewer') as (HTMLElement & { canActivateAR?: boolean }) | null;
  const bar = section.querySelector<HTMLElement>('[data-showcase-progress]');
  if (!mv) return;

  mv.addEventListener('progress', (e) => {
    const p = (e as unknown as CustomEvent<{ totalProgress: number }>).detail.totalProgress;
    if (bar) bar.style.transform = `scaleX(${p})`;
    section.classList.toggle('is-loading', p < 1);
  });
  // Labels are clipped at the viewer's edge, so as the model turns, put each one on the side that has room.
  const pins = [...section.querySelectorAll<HTMLElement>('.hotspot')];
  const placeLabels = () => {
    const box = mv.getBoundingClientRect();
    for (const pin of pins) {
      const label = pin.querySelector<HTMLElement>('.hotspot__label');
      if (!label || !label.offsetWidth) continue;
      const x = pin.getBoundingClientRect().left + pin.offsetWidth / 2;
      const need = label.offsetWidth + 34;
      pin.classList.toggle('hotspot--left', box.right - x < need && x - box.left >= need);
    }
  };
  // Auto-rotate turns the model rather than the camera, so check a few times a second while on screen.
  let timer = 0;
  new IntersectionObserver(([e]) => {
    clearInterval(timer);
    if (e.isIntersecting) timer = window.setInterval(placeLabels, 120);
  }).observe(mv);

  mv.addEventListener('load', () => {
    section.classList.add('is-ready');
    // the AR hint only makes sense where AR can actually launch
    if (!mv.canActivateAR) section.querySelector('[data-ar-note]')?.classList.add('is-desktop');
  });

  const io = new IntersectionObserver(
    ([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      import('@google/model-viewer');
    },
    { rootMargin: '900px 0px' },
  );
  io.observe(section);
}

/**
 * Dev helper: open the page with ?hotspots, then click the model.
 * Each click logs (and copies) a ready-to-paste hotspot entry for the config.
 */
if (new URLSearchParams(location.search).has('hotspots')) {
  document.addEventListener('click', (e) => {
    const mv = (e.target as Element).closest?.('model-viewer') as
      | (HTMLElement & { positionAndNormalFromPoint(x: number, y: number): { position: V; normal: V } | null })
      | null;
    if (!mv) return;
    const hit = mv.positionAndNormalFromPoint(e.clientX, e.clientY);
    if (!hit) return;
    const f = (v: V, d: number) => [v.x, v.y, v.z].map((n) => +n.toFixed(d)).join(' ');
    const line = `{ pos: '${f(hit.position, 4)}', normal: '${f(hit.normal, 2)}', title: 'TODO', note: 'TODO' },`;
    console.log(line);
    navigator.clipboard?.writeText(line).catch(() => {});
  });
}
type V = { x: number; y: number; z: number };

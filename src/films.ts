import type { ClientConfig, FilmClip, MenuItem } from './types';

/** An item's film, unless the owner has since uploaded their own photo in the admin (then the photo wins). */
export function filmOf(cfg: ClientConfig, it: MenuItem): FilmClip | undefined {
  const f = cfg.films?.[it.id];
  return f && f.photo === it.photo ? f : undefined;
}

/** A silent loop. Nothing downloads until it's on screen; the photo or poster underneath shows until then. */
export const filmTag = (f: FilmClip, cls = '', poster = false) =>
  `<video class="film ${cls}" data-film muted loop playsinline preload="none" tabindex="-1" aria-hidden="true"${poster && f.photo ? ` poster="${f.photo}"` : ''}>
    <source src="${f.webm}" type="video/webm"><source src="${f.mp4}" type="video/mp4"></video>`;

const still = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches || !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;

/** Plays each film only while it can be seen. Leaves the photo up for reduced motion and data saver. */
export function setupFilms(root: ParentNode = document) {
  const films = [...root.querySelectorAll<HTMLVideoElement>('video[data-film]')];
  if (still() || !('IntersectionObserver' in window)) return;
  const io = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries) {
        const v = target as HTMLVideoElement;
        if (isIntersecting) v.play().catch(() => {}); // refused (e.g. low-power mode): the photo stays
        else v.pause();
      }
    },
    { threshold: 0.25 },
  );
  for (const v of films) {
    v.muted = true; // the attribute alone isn't enough when the tag comes from innerHTML
    v.addEventListener('playing', () => v.classList.add('is-playing'), { once: true });
    io.observe(v);
  }
}

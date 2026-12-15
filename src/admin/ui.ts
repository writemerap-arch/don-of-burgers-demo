/** Small helpers shared by the admin screens. */
import type { ClientConfig } from '../types';

export const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

let cfgRef: ClientConfig;
export const setCfg = (c: ClientConfig) => (cfgRef = c);
export const money = (n: number) => `${cfgRef.currency} ${Math.round(n).toLocaleString('en-US')}`;

export const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T;
export const $$ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => [...root.querySelectorAll<T>(sel)];

let tz = 'Asia/Karachi';
export const setTz = (z: string) => (tz = z);
export const time = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: tz });
export const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: tz });
export const dayKey = (d: Date | string) => new Date(d).toLocaleDateString('en-CA', { timeZone: tz });
export const ago = (iso: string, now = Date.now()) => {
  const m = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
  return m < 1 ? 'just now' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
};
export const minsSince = (iso: string) => (Date.now() - new Date(iso).getTime()) / 60000;

export function toast(msg: string, undo?: () => void, kind: 'ok' | 'err' = 'ok') {
  let box = $('.a-toasts');
  if (!box) {
    box = document.createElement('div');
    box.className = 'a-toasts';
    box.setAttribute('aria-live', 'polite');
    document.body.appendChild(box);
  }
  // keep toasts visible above an open dialog (top layer)
  const open = [...document.querySelectorAll('dialog[open]')].pop();
  if (open && box.parentElement !== open) open.appendChild(box);
  if (!open && box.parentElement !== document.body) document.body.appendChild(box);
  const t = document.createElement('div');
  t.className = `a-toast a-toast--${kind}`;
  t.innerHTML = `<span>${msg}</span>${undo ? '<button>Undo</button>' : ''}`;
  t.querySelector('button')?.addEventListener('click', () => {
    undo!();
    t.remove();
  });
  box.prepend(t);
  setTimeout(() => t.remove(), kind === 'err' ? 7000 : 4500);
}

export const fail = (e: unknown) => toast(esc((e as Error)?.message ?? String(e)), undefined, 'err');

/** a modal that resolves with the form's values, or null if cancelled */
export function ask(opts: { title: string; body: string; ok: string; danger?: boolean; wide?: boolean; onOpen?: (d: HTMLDialogElement) => void; extra?: string }): Promise<Record<string, string> | null> {
  return new Promise((resolve) => {
    const d = document.createElement('dialog');
    d.className = `a-modal${opts.wide ? ' a-modal--wide' : ''}`;
    d.innerHTML = `<form method="dialog" class="a-modal__form">
      <header><h2>${opts.title}</h2><button type="button" class="a-icon" data-x aria-label="Close">✕</button></header>
      <div class="a-modal__body">${opts.body}</div>
      <footer>${opts.extra ?? ''}<button type="button" class="a-btn" data-x>Cancel</button><button class="a-btn ${opts.danger ? 'a-btn--danger' : 'a-btn--brand'}" value="ok">${opts.ok}</button></footer>
    </form>`;
    document.body.appendChild(d);
    let done = false;
    const finish = (v: Record<string, string> | null) => {
      if (done) return;
      done = true;
      d.close();
      d.remove();
      resolve(v);
    };
    d.querySelectorAll('[data-x]').forEach((b) => b.addEventListener('click', () => finish(null)));
    d.addEventListener('cancel', () => finish(null));
    d.querySelector('form')!.addEventListener('submit', (e) => {
      e.preventDefault();
      const f = e.target as HTMLFormElement;
      if (!f.reportValidity()) return;
      const fd = new FormData(f);
      const out: Record<string, string> = {};
      // repeated names (checkbox lists) come back comma-joined; files are handled by onOpen
      for (const [k, v] of fd.entries()) if (typeof v === 'string') out[k] = k in out ? `${out[k]},${v}` : v;
      out._submitter = ((e as SubmitEvent).submitter as HTMLButtonElement | null)?.value ?? '';
      finish(out);
    });
    d.showModal();
    opts.onOpen?.(d);
    (d.querySelector('input:not([type=hidden]), textarea, select') as HTMLElement | null)?.focus();
  });
}

export async function confirmIt(title: string, body: string, ok = 'Yes', danger = true) {
  return (await ask({ title, body: `<p>${body}</p>`, ok, danger })) !== null;
}

/** turn "a, b , c" into ['a','b','c'] */
export const list = (s: string) =>
  s
    .split(/[,\n]/)
    .map((x) => x.trim())
    .filter(Boolean);

export const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s_]+/g, '-')
    .slice(0, 40) || `x-${Date.now().toString(36)}`;

export function download(name: string, text: string, type = 'text/csv') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

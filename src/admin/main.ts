/**
 * Admin: order management (OMS) + content management (CMS).
 * Plan and reasoning: docs/ORDERING-AND-ADMIN-PLAN.md
 */
import cfg from '@client';
import './admin.css';
import { applyTheme } from '../themes';
import { getBackend } from '../shop/backend';
import type { Backend } from '../shop/backend';
import type { AllData } from '../shop/seed';
import type { DataKey } from '../shop/backend/types';
import type { Order, Staff, StaffRole } from '../shop/types';
import { isOpenOrder } from '../shop/orders';
import { storeState } from '../shop/pricing';
import { $, esc, fail, setCfg, setTz, toast } from './ui';
import { renderOrders, startAlarm } from './orders';
import { renderMenu } from './menu';
import { renderContent } from './content';
import { renderSettings } from './settings';
import { renderReports, renderCustomers } from './reports';

export interface Ctx {
  cfg: typeof cfg;
  be: Backend;
  data: AllData;
  me: Staff;
  orders: Map<string, Order>;
  /** the public site (for links customers get) */
  site: string;
  can(role: StaffRole[]): boolean;
  /** saves and toasts msg; pass '' when the caller shows its own toast */
  save<K extends DataKey>(key: K, value: AllData[K], msg?: string): Promise<boolean>;
  onOrders(fn: (changed?: Order) => void): () => void;
  /** load older orders too (history, reports) */
  loadSince(iso: string): Promise<void>;
  go(route: string): void;
}

const ROUTES: { id: string; label: string; icon: string; roles?: StaffRole[] }[] = [
  { id: 'orders', label: 'Orders', icon: '🧾' },
  { id: 'menu', label: 'Menu', icon: '🍔', roles: ['owner', 'manager'] },
  { id: 'posters', label: 'Posters', icon: '🖼️', roles: ['owner', 'manager'] },
  { id: 'reports', label: 'Reports', icon: '📈', roles: ['owner', 'manager'] },
  { id: 'customers', label: 'Customers', icon: '👥', roles: ['owner', 'manager'] },
  { id: 'settings', label: 'Settings', icon: '⚙️', roles: ['owner', 'manager'] },
];

const app = document.getElementById('admin')!;
const site = new URL('../', location.href).href;
const { colors } = applyTheme(cfg.theme, cfg.themeOverrides);
document.documentElement.style.setProperty('--a-brand', colors.primary);
document.documentElement.style.setProperty('--a-on-brand', colors.onPrimary);
document.documentElement.style.setProperty('--a-accent', colors.accent);
document.title = `Admin · ${cfg.name}`;
setCfg(cfg);

async function boot() {
  if (!cfg.shop) {
    app.innerHTML = `<div class="a-login"><div class="a-card"><h1>No online ordering</h1><p>This site has no <code>shop</code> section in its config.</p></div></div>`;
    return;
  }
  const be = await getBackend(cfg);
  const me = await be.me().catch(() => null);
  if (!me) return login(be);
  start(be, me);
}

function login(be: Backend) {
  const demo = be.kind === 'demo';
  const logo = cfg.logo.svg ?? `<img src="${cfg.logo.src}" alt="">`;
  app.innerHTML = `<div class="a-login">
    <form class="a-card a-login__card">
      <div class="a-login__logo">${logo}</div>
      <h1>${esc(cfg.name)} · Admin</h1>
      ${
        demo
          ? `<p class="a-muted">Demo mode: orders and changes are kept in this browser. Passcode <b>${esc(cfg.shop?.demoPin ?? '1234')}</b>.</p>
        <label class="a-field"><span>Your name</span><input name="name" value="Owner" maxlength="30" required></label>
        <label class="a-field"><span>Sign in as</span><select name="role"><option value="owner">Owner: everything</option><option value="manager">Manager: orders, payments, menu, posters</option><option value="kitchen">Kitchen: the order board only</option></select></label>
        <label class="a-field"><span>Passcode</span><input name="password" type="password" inputmode="numeric" autocomplete="current-password" required></label>`
          : `<label class="a-field"><span>Email</span><input name="email" type="email" autocomplete="username" required></label>
        <label class="a-field"><span>Password</span><input name="password" type="password" autocomplete="current-password" required></label>`
      }
      <p class="a-err" hidden></p>
      <button class="a-btn a-btn--brand a-btn--block">Sign in</button>
      <a class="a-muted a-login__site" href="${site}">← Back to the website</a>
    </form></div>`;
  const form = $('form', app) as HTMLFormElement;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(form)) as Record<string, string>;
    const err = $('.a-err', form);
    try {
      const me = await be.signIn({ email: fd.email, password: fd.password, name: fd.name, role: fd.role as StaffRole });
      start(be, me);
    } catch (x) {
      err.hidden = false;
      err.textContent = (x as Error).message;
    }
  });
  ($('input[name=password]', form) as HTMLInputElement).focus();
}

async function start(be: Backend, me: Staff) {
  app.innerHTML = '<p class="a-loading">Loading…</p>';
  let data: AllData;
  try {
    data = await be.loadAdmin();
  } catch (e) {
    app.innerHTML = `<div class="a-login"><div class="a-card"><h1>Couldn’t load</h1><p>${esc((e as Error).message)}</p><button class="a-btn" onclick="location.reload()">Try again</button></div></div>`;
    return;
  }
  setTz(data.store.timezone);
  const orders = new Map<string, Order>();
  const subs = new Set<(o?: Order) => void>();
  let loadedSince = new Date(Date.now() - 3 * 86400_000).toISOString();
  (await be.listOrders(loadedSince).catch((e) => (fail(e), [] as Order[]))).forEach((o) => orders.set(o.id, o));

  const ctx: Ctx = {
    cfg,
    be,
    data,
    me,
    orders,
    site,
    can: (roles) => roles.includes(me.role),
    async save(key, value, msg = 'Saved') {
      try {
        await be.save(key, value);
        (ctx.data as unknown as Record<string, unknown>)[key] = structuredClone(value);
        if (msg) toast(msg); // '' = the caller shows its own toast (with Undo)
        paintTop();
        return true;
      } catch (e) {
        fail(e);
        return false;
      }
    },
    onOrders(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    async loadSince(iso) {
      if (iso >= loadedSince) return;
      const older = await be.listOrders(iso);
      older.forEach((o) => orders.set(o.id, o));
      loadedSince = iso;
    },
    go(r) {
      location.hash = `#/${r}`;
    },
  };

  be.watchOrders(
    (o) => {
      orders.set(o.id, o);
      subs.forEach((f) => f(o));
      paintNav();
    },
    (link) => {
      // a silent board during a dropped connection would mean missed orders
      if (link === 'signed-out') return location.reload();
      const bar = document.querySelector<HTMLElement>('.a-lost');
      if (bar) bar.hidden = link === 'ok';
    },
  );

  const logo = cfg.logo.svg ?? `<img src="${cfg.logo.src}" alt="">`;
  app.innerHTML = `
    <div class="a-app">
      <header class="a-top">
        <a class="a-brand" href="#/orders"><span class="a-brand__logo">${logo}</span><span>${esc(cfg.name)}</span></a>
        <div class="a-status" role="radiogroup" aria-label="Taking orders?"></div>
        <button class="a-icon a-sound" data-sound title="Order sound">🔕</button>
        <div class="a-me"><span>${esc(me.name)}<small>${me.role}</small></span><button class="a-btn a-btn--sm" data-signout>Sign out</button></div>
      </header>
      ${be.kind === 'demo' ? `<p class="a-demo">Demo mode: orders live in this browser. <a href="${site}" target="_blank" rel="noopener">Open the website in a new tab</a>, place an order, and watch it arrive here.</p>` : ''}
      <p class="a-lost" role="alert" hidden>No connection: new orders aren’t showing. Check the internet; this goes away when it’s back.</p>
      <nav class="a-nav" aria-label="Admin"></nav>
      <main class="a-main" id="view"></main>
    </div>`;

  function paintTop() {
    const box = $('.a-status');
    const s = ctx.data.store.status;
    const st = storeState(ctx.data.store);
    const canSet = ctx.can(['owner', 'manager']);
    box.innerHTML = (['open', 'busy', 'closed'] as const)
      .map((k) => `<button role="radio" aria-checked="${s === k}" data-status="${k}" class="is-${k}" ${canSet ? '' : 'disabled'}>${{ open: 'Open', busy: 'Busy', closed: 'Closed' }[k]}</button>`)
      .join('') + (s !== 'closed' && !st.open ? `<small class="a-status__note">${esc(st.message)}</small>` : '');
  }
  function paintNav() {
    const open = [...orders.values()].filter((o) => ['new', 'awaiting_payment'].includes(o.status)).length;
    const cur = location.hash.replace(/^#\/?/, '').split('/')[0] || 'orders';
    $('.a-nav').innerHTML =
      ROUTES.filter((r) => !r.roles || r.roles.includes(me.role))
        .map((r) => `<a href="#/${r.id}" class="${cur === r.id ? 'is-on' : ''}"><i aria-hidden="true">${r.icon}</i><span>${r.label}</span>${r.id === 'orders' && open ? `<b class="a-badge">${open}</b>` : ''}</a>`)
        .join('') + `<a href="${site}" target="_blank" rel="noopener" class="a-nav__site"><i aria-hidden="true">↗</i><span>Website</span></a>`;
  }

  $('.a-status').addEventListener('click', async (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-status]');
    if (!b) return;
    const status = b.dataset.status as 'open' | 'busy' | 'closed';
    if (status === ctx.data.store.status) return;
    await ctx.save('store', { ...ctx.data.store, status }, status === 'closed' ? 'The website stopped taking orders' : status === 'busy' ? `Busy: customers see ${ctx.data.store.busyExtraMins} extra minutes` : 'Taking orders');
  });
  $('[data-signout]').addEventListener('click', async () => {
    await be.signOut();
    location.reload();
  });

  startAlarm(ctx, $('[data-sound]'));

  let cleanup: (() => void) | void;
  const route = () => {
    const [r, ...rest] = location.hash.replace(/^#\/?/, '').split('/');
    const id = r || 'orders';
    const def = ROUTES.find((x) => x.id === id && (!x.roles || x.roles.includes(me.role))) ?? ROUTES[0];
    if (typeof cleanup === 'function') cleanup();
    // a fresh element per view, so listeners a view adds die with it
    const view = document.createElement('main');
    view.className = 'a-main';
    view.id = 'view';
    view.dataset.route = def.id;
    $('#view').replaceWith(view);
    paintNav();
    const renderers: Record<string, (c: Ctx, el: HTMLElement, arg?: string) => (() => void) | void> = {
      orders: renderOrders,
      menu: renderMenu,
      posters: renderContent,
      reports: renderReports,
      customers: renderCustomers,
      settings: renderSettings,
    };
    cleanup = renderers[def.id](ctx, view, rest.join('/'));
    window.scrollTo(0, 0);
  };
  window.addEventListener('hashchange', route);
  paintTop();
  route();
  // keep "open orders" fresh in the nav badge
  setInterval(paintNav, 60_000);
  void isOpenOrder;
}

boot();

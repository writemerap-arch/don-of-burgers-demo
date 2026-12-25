import { filmOf, filmTag } from '../films';
import type { ClientConfig, MenuItem, MenuCategory } from '../types';

export const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export const money = (cfg: ClientConfig, n: number) => `${cfg.currency} ${n.toLocaleString('en-US')}`;

export const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).map((w) => w[0].toUpperCase()).join('');

const verify = (note?: string) => (note ? ` data-verify="${esc(note)}"` : '');

const chili = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M17.5 3c-.6 1.3-.3 2.4.4 3.1-2.6.2-4.3 2-5.3 4.6-1.4 3.8-4 6.6-8.6 7.8-.9.2-.8 1.5.1 1.6 7.3.8 13.7-2.6 15.2-9.5.4-1.8.1-3.2-.7-4.2.7-.2 1.4-.8 1.6-1.9l-1.4-.3c-.1.6-.5 1-1.1 1.1-.4-.6-.5-1.4 0-2.2L17.5 3z"/></svg>`;

export const heat = (n = 0) =>
  n > 0 ? `<span class="heat" title="Heat ${n} of 3" aria-label="Heat ${n} of 3">${chili.repeat(n)}</span>` : '';

export function allItems(cfg: ClientConfig) {
  return cfg.menu.categories.flatMap((c) => c.items);
}
export function findItem(cfg: ClientConfig, id: string) {
  return allItems(cfg).find((i) => i.id === id);
}

/* ---------------- header ---------------- */

export function header(cfg: ClientConfig) {
  const logo = cfg.logo.svg ?? `<img src="${cfg.logo.src}" alt="${esc(cfg.logo.alt)}">`;
  return `
  <header class="nav" data-nav>
    <a class="nav__logo" href="#top" aria-label="${esc(cfg.name)} home">${logo}</a>
    <nav class="nav__links" aria-label="Primary">
      ${cfg.sections.includes('signatures') ? `<a href="#family">${esc(cfg.signatures.navLabel ?? 'Signatures')}</a>` : ''}
      <a href="#menu">Menu</a>
      ${cfg.sections.includes('reviews') ? `<a href="#reviews">Reviews</a>` : ''}
      <a href="#visit">Visit</a>
    </nav>
    <a class="btn btn--solid btn--sm" href="tel:${cfg.ordering.tel}">Call ${esc(cfg.ordering.phone)}</a>
  </header>`;
}

/* ---------------- hero ---------------- */

export function hero(cfg: ClientConfig) {
  const h = cfg.hero;
  const marquee = [...h.marquee, ...h.marquee].map((m) => `<span>${esc(m)}</span><i aria-hidden="true">✦</i>`).join('');
  return `
  <section class="hero" id="top">
    <div class="hero__word" aria-hidden="true">${esc(initials(cfg.name))}</div>
    ${
      cfg.mascot
        ? `<div class="hero__badge" aria-hidden="true">
        <svg class="hero__badge-ring" viewBox="0 0 200 200"><defs><path id="badge-ring" d="M100,100 m-80,0 a80,80 0 1,1 160,0 a80,80 0 1,1 -160,0"/></defs>
          <text><textPath href="#badge-ring">${esc(`${cfg.hashtags[0] ?? cfg.name} ✦ ${cfg.hashtags[0] ?? cfg.name} ✦ `)}</textPath></text></svg>
        <div class="hero__badge-face">${cfg.mascot}</div>
      </div>`
        : ''
    }
    <div class="hero__reel${cfg.sequence?.hero ? ' hero__reel--film' : ''}" aria-hidden="true">
      ${
        cfg.sequence?.hero
          ? filmTag(cfg.sequence.hero, 'film--hero', true)
          : cfg.sequence
          ? `<canvas data-reel="hero"></canvas>`
          : (() => {
              const it = findItem(cfg, h.burger);
              return it?.photo ? `<img src="${it.photo}" alt="">` : '';
            })()
      }
    </div>
    <div class="wrap hero__inner">
      <p class="eyebrow hero__eyebrow"><span class="dot"></span>${esc(h.eyebrow)}</p>
      <h1 class="hero__title">${h.headline.map((l) => `<span class="line"><span>${esc(l)}</span></span>`).join('')}</h1>
      <p class="hero__sub">${esc(h.sub)}</p>
      <div class="hero__ctas">
        ${h.ctas.map((c) => `<a class="btn btn--${c.style ?? 'solid'}" href="${esc(c.href)}">${esc(c.label)}</a>`).join('')}
      </div>
    </div>
    <div class="band" aria-hidden="true"><div class="band__track">${marquee}</div></div>
  </section>`;
}

/* ---------------- anatomy ---------------- */

export function anatomy(cfg: ClientConfig) {
  const a = cfg.anatomy;
  return `
  <section class="anatomy${cfg.sequence?.build ? ' anatomy--build' : ''}" id="anatomy">
    <div class="anatomy__pin">
      <div class="wrap anatomy__head">
        <p class="kicker">${esc(a.kicker)}</p>
        <h2 class="h2">${esc(a.title)}</h2>
        <p class="lede">${esc(a.sub)}</p>
      </div>
      <div class="anatomy__frame">
        ${
          cfg.sequence
            ? `<canvas data-reel="anatomy" aria-label="${esc(a.title)}"></canvas>`
            : (() => {
                const it = findItem(cfg, cfg.hero.burger);
                return it?.photo ? `<img class="anatomy__still" src="${it.photo}" alt="">` : '';
              })()
        }
        <div class="callouts" aria-hidden="true">
          ${a.callouts
            .map(
              (c) => `<div class="callout callout--${c.side}" style="--y:${c.y}">
                <i class="callout__dot"></i><i class="callout__line"></i>
                <div class="callout__text"><b>${esc(c.title)}</b><span>${esc(c.note)}</span></div>
              </div>`,
            )
            .join('')}
        </div>
      </div>
      ${cfg.sequence?.credit ? `<p class="anatomy__credit"${verify(cfg.sequence.verify)}>${esc(cfg.sequence.credit)}</p>` : ''}
      <ul class="sr-only">${a.callouts.map((c) => `<li>${esc(c.title)}: ${esc(c.note)}</li>`).join('')}</ul>
    </div>
  </section>`;
}

/* ---------------- signatures ("the family") ---------------- */

export function signatures(cfg: ClientConfig) {
  const s = cfg.signatures;
  const items = s.ids.map((id) => findItem(cfg, id)).filter(Boolean) as MenuItem[];
  return `
  <section class="family" id="family">
    <div class="family__pin">
      <div class="wrap family__grid">
        <div class="evidence">
          ${items
            .map(
              (it, i) => `
            <figure class="evidence__shot${i === 0 ? ' is-first' : ''}" data-i="${i}">
              <span class="evidence__tape" aria-hidden="true"></span>
              ${it.photo ? `<img src="${it.photo}" alt="${esc(it.name)}">` : `<div class="evidence__ph">${esc(initials(it.name))}</div>`}
              <figcaption>${esc(s.photoLabel ?? 'Exhibit')} ${String(i + 1).padStart(2, '0')} · ${esc(it.name)}</figcaption>
              ${it.photo ? `<button class="evidence__view" data-view="${it.id}">${esc(s.photoButton ?? 'View the evidence')}</button>` : ''}
            </figure>`,
            )
            .join('')}
        </div>
        <div class="family__col">
          <p class="kicker">${esc(s.kicker)}</p>
          <h2 class="h2">${esc(s.title)}</h2>
          <div class="family__cards">
            ${items
              .map(
                (it, i) => `
              <article class="dossier${i === 0 ? ' is-active' : ''}" data-i="${i}" data-id="${it.id}"${verify(it.verify)}>
                <div class="dossier__top"><span>${esc(s.cardLabel ?? 'File')} Nº ${String(i + 1).padStart(2, '0')}</span><span>${esc(s.stamp ?? 'Classified')}</span></div>
                <h3 class="dossier__name">${esc(it.name)}</h3>
                ${it.alias ? `<p class="dossier__alias">a.k.a. “${esc(it.alias)}”</p>` : ''}
                <p class="dossier__desc">${esc(it.desc ?? '')}</p>
                <div class="dossier__foot">
                  <span class="stamp">${money(cfg, it.price)}</span>
                  ${heat(it.heat)}
                  ${it.soldOut ? '<span class="soldout">Sold out</span>' : `<button class="btn btn--ghost btn--sm" data-add="${it.id}">Add to order</button>`}
                </div>
              </article>`,
              )
              .join('')}
          </div>
          <div class="family__dots" role="presentation">${items.map((_, i) => `<i class="${i === 0 ? 'on' : ''}"></i>`).join('')}</div>
        </div>
      </div>
    </div>
  </section>`;
}

/* ---------------- 3D showcase: one menu item rebuilt in 3D from a photo ---------------- */

export function showcase(cfg: ClientConfig) {
  const sc = cfg.showcase;
  const it = sc && findItem(cfg, sc.item);
  if (!sc || !it) return '';
  const labels = sc.layers
    .map(
      (l, i) => `<div class="slabel" data-layer="${i}"><i class="slabel__line"></i><span class="slabel__dot"></span>
        <span class="slabel__text"><small>${String(i + 1).padStart(2, '0')}</small><b>${esc(l.title)}</b>${l.note ? `<em>${esc(l.note)}</em>` : ''}</span></div>`,
    )
    .join('');
  return `
  <section class="showcase" id="inspect" style="--layers:${sc.layers.length}"${verify(sc.verify)}>
    <div class="showcase__pin">
      <div class="showcase__word" aria-hidden="true"><span>${esc(it.name)}</span></div>
      <div class="showcase__glow" aria-hidden="true"></div>
      <canvas class="showcase__canvas" aria-label="${esc(it.name)} in 3D: scroll to take it apart, drag to turn it" role="img"></canvas>
      <img class="showcase__fallback" src="${sc.relief.color}" alt="${esc(it.name)}" loading="lazy">
      <div class="showcase__labels" aria-hidden="true">${labels}</div>

      <div class="showcase__intro">
        <p class="kicker">${esc(sc.kicker)}</p>
        <h2 class="h2">${esc(sc.title)}</h2>
        ${sc.sub ? `<p class="lede">${esc(sc.sub)}</p>` : ''}
      </div>

      <ol class="showcase__steps" aria-hidden="true">
        <li data-step="0">Whole</li><li data-step="1">Anatomy</li><li data-step="2">Built</li><li data-step="3">Yours</li>
      </ol>

      <div class="showcase__outro">
        <p class="kicker">${esc(it.tags?.[0] ?? 'Signature')}</p>
        <h3 class="showcase__name">${esc(it.name)}</h3>
        ${it.alias ? `<p class="showcase__alias">a.k.a. “${esc(it.alias)}”</p>` : ''}
        ${it.desc ? `<p class="showcase__desc">${esc(it.desc)}</p>` : ''}
        <div class="showcase__foot">
          <span class="stamp">${money(cfg, it.price)}</span>
          ${heat(it.heat)}
          ${it.soldOut ? '<span class="soldout">Sold out</span>' : `<button class="btn btn--solid" data-add="${it.id}">Add to order</button>`}
        </div>
      </div>

      <p class="showcase__hint"><span class="showcase__hint-mouse">Move your mouse to turn it</span><span class="showcase__hint-touch">Drag sideways to turn it</span> · scroll to take it apart</p>
      ${sc.credit ? `<p class="showcase__credit"><a href="${esc(sc.credit.url)}" target="_blank" rel="noopener">${esc(sc.credit.text)}</a></p>` : ''}
    </div>
  </section>`;
}

/* ---------------- menu ---------------- */

const addBtn = (it: MenuItem, small: boolean) =>
  it.soldOut
    ? `<span class="soldout${small ? ' soldout--sm' : ''}">Sold out</span>`
    : small
      ? `<button class="add add--sm" data-add="${it.id}" aria-label="Add ${esc(it.name)} to order">+</button>`
      : `<button class="add" data-add="${it.id}" aria-label="Add ${esc(it.name)} to order">Add <b>+</b></button>`;
const price = (cfg: ClientConfig, it: MenuItem) => `${money(cfg, it.price)}${it.was ? ` <s>${money(cfg, it.was)}</s>` : ''}`;
const inCart = (it: MenuItem) => `<span class="incart" data-incart="${it.id}" hidden></span>`;

function card(cfg: ClientConfig, it: MenuItem, n: number) {
  const film = filmOf(cfg, it);
  const media = it.photo
    ? `<img src="${it.photo}" alt="${esc(it.name)}" loading="lazy">${film ? filmTag(film) : ''}`
    : `<div class="card__ph">${esc(initials(it.name))}</div>`;
  return `
  <article class="card${it.featured ? ' card--featured' : ''}${it.soldOut ? ' is-soldout' : ''}" data-id="${it.id}"${verify(it.verify)}>
    <div class="card__media">
      ${media}
      <span class="card__file">Nº ${String(n).padStart(2, '0')}</span>
      ${inCart(it)}
      ${cfg.showcase?.item === it.id ? `<a class="card__3d" href="#inspect" aria-label="See ${esc(it.name)} in 3D">3D</a>` : ''}
      ${it.photo ? `<button class="card__view" data-view="${it.id}" aria-label="View ${esc(it.name)} up close"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M16 16l5 5" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg></button>` : ''}
      ${it.photoCredit ? `<span class="card__credit">${esc(it.photoCredit)}</span>` : ''}
    </div>
    <div class="card__body">
      ${it.tags?.length ? `<div class="card__tags">${it.tags.map((t) => `<span>${esc(t)}</span>`).join('')}</div>` : ''}
      <h4 class="card__name">${esc(it.name)}</h4>
      ${it.alias ? `<p class="card__alias">a.k.a. “${esc(it.alias)}”</p>` : ''}
      ${it.desc ? `<p class="card__desc">${esc(it.desc)}</p>` : ''}
      <div class="card__foot">
        <span class="stamp">${price(cfg, it)}</span>
        ${heat(it.heat)}
        ${addBtn(it, false)}
      </div>
    </div>
  </article>`;
}

function list(cfg: ClientConfig, cat: MenuCategory) {
  return `<ul class="pricelist">${cat.items
    .map(
      (it) => `
    <li class="row${it.soldOut ? ' is-soldout' : ''}" data-id="${it.id}"${verify(it.verify)}>
      ${it.photo ? `<img class="row__img" src="${it.photo}" alt="" loading="lazy">` : ''}
      <span class="row__name">${esc(it.name)}${heat(it.heat)}${it.desc ? `<small>${esc(it.desc)}</small>` : ''}${inCart(it)}</span>
      <span class="row__dots" aria-hidden="true"></span>
      <span class="row__price">${price(cfg, it)}</span>
      ${addBtn(it, true)}
    </li>`,
    )
    .join('')}</ul>`;
}

export function menu(cfg: ClientConfig, builderHtml = '', dealsHtml = '') {
  const m = cfg.menu;
  let n = 0;
  const cards = m.categories.filter((c) => c.layout === 'cards');
  const lists = m.categories.filter((c) => c.layout === 'list');
  return `
  <section class="menu" id="menu">
    <div class="wrap">
      <header class="sec-head" data-reveal>
        <p class="kicker">${esc(m.kicker)}</p>
        <h2 class="h2">${esc(m.title)}</h2>
        <p class="lede">${esc(m.sub)}</p>
      </header>
      ${dealsHtml}
      <nav class="tabs" aria-label="Menu categories">
        <div class="tabs__inner">
          ${[
            ...cards.map((c) => ({ id: c.id, href: `#cat-${c.id}`, name: c.name, n: String(c.items.length) })),
            ...(builderHtml ? [{ id: 'builder', href: '#builder', name: 'Build your own', n: '★' }] : []),
            ...lists.map((c) => ({ id: c.id, href: `#cat-${c.id}`, name: c.name, n: String(c.items.length) })),
          ]
            .map((t, i) => `<a href="${t.href}" class="tab${i === 0 ? ' is-active' : ''}" data-tab="${t.id}">${esc(t.name)}<sup>${t.n}</sup></a>`)
            .join('')}
        </div>
      </nav>
      ${cards
        .map(
          (c) => `
        <div class="cat" id="cat-${c.id}" data-cat="${c.id}">
          <h3 class="cat__title">${esc(c.name)}${c.blurb ? `<small>${esc(c.blurb)}</small>` : ''}</h3>
          <div class="cards">${c.items.map((it) => card(cfg, it, ++n)).join('')}</div>
        </div>`,
        )
        .join('')}
      ${builderHtml}
      <div class="lists">
        ${lists
          .map(
            (c) => `
          <div class="cat cat--list" id="cat-${c.id}" data-cat="${c.id}" data-reveal>
            <h3 class="cat__title">${esc(c.name)}${c.blurb && c.blurb !== c.name ? `<small>${esc(c.blurb)}</small>` : ''}</h3>
            ${list(cfg, c)}
          </div>`,
          )
          .join('')}
      </div>
      ${m.footnote ? `<p class="footnote">${esc(m.footnote)}</p>` : ''}
    </div>
  </section>`;
}

/* ---------------- order tray + photo viewer ---------------- */

export function tray(cfg: ClientConfig) {
  const label = cfg.ordering.mode === 'whatsapp' ? 'Send on WhatsApp' : `Call ${cfg.ordering.phone}`;
  return `
  <aside class="tray" aria-label="Your order" data-tray hidden>
    <div class="tray__list" data-tray-list></div>
    <div class="tray__bar">
      <button class="tray__toggle" data-tray-toggle aria-expanded="false">
        <span class="tray__count" data-tray-count>0</span>
        <span><b>Your order</b><small data-tray-total></small></span>
        <i aria-hidden="true">▴</i>
      </button>
      <button class="btn btn--ghost btn--sm" data-tray-copy>Copy</button>
      <a class="btn btn--solid btn--sm" data-tray-send href="#">${esc(label)}</a>
    </div>
  </aside>`;
}

/** Full-size photo viewer, opened from any [data-view] button. */
export function viewer() {
  return `
  <dialog class="inspect" data-viewer aria-label="Burger close-up">
    <div class="inspect__stage"><img data-view-img alt=""><span class="inspect__credit" data-view-credit></span></div>
    <div class="inspect__info">
      <button class="inspect__close" data-view-close aria-label="Close">✕</button>
      <p class="kicker" data-view-kicker></p>
      <h3 class="h3" data-view-name></h3>
      <div class="card__tags" data-view-tags></div>
      <p class="inspect__desc" data-view-desc></p>
      <div class="inspect__foot">
        <span class="stamp" data-view-price></span>
        <span data-view-heat></span>
        <button class="btn btn--solid btn--sm" data-view-add>Add to order</button>
      </div>
    </div>
  </dialog>`;
}

/* ---------------- reviews ---------------- */

export function reviews(cfg: ClientConfig) {
  const r = cfg.reviews;
  const row = (items: typeof r.items) =>
    [...items, ...items]
      .map((q) => `<figure class="quote"><blockquote>“${esc(q.quote)}”</blockquote><figcaption>${esc(q.author)}</figcaption></figure>`)
      .join('');
  // two rows only when there are enough reviews that none shows twice on screen at once
  const half = Math.ceil(r.items.length / 2);
  const rows = r.items.length >= 8
    ? `<div class="marquee"><div class="marquee__track">${row(r.items.slice(0, half))}</div></div>
    <div class="marquee marquee--rev"><div class="marquee__track">${row(r.items.slice(half))}</div></div>`
    : `<div class="marquee"><div class="marquee__track">${row(r.items)}</div></div>`;
  return `
  <section class="reviews" id="reviews">
    <div class="wrap sec-head" data-reveal>
      <p class="kicker">${esc(r.kicker)}</p>
      <h2 class="h2">${esc(r.title)}</h2>
    </div>
    ${rows}
  </section>`;
}

/* ---------------- visit ---------------- */

export function visit(cfg: ClientConfig) {
  const v = cfg.visit;
  const today = new Date().toLocaleDateString('en-US', { weekday: 'long' });
  return `
  <section class="visit" id="visit">
    <div class="wrap">
      <header class="sec-head" data-reveal>
        <p class="kicker">${esc(v.kicker)}</p>
        <h2 class="h2">${esc(v.title)}</h2>
      </header>
      <div class="visit__grid">
        <div class="visit__map" data-reveal>
          ${
            v.mapQuery
              ? `<iframe title="Map to ${esc(cfg.name)}" loading="lazy" referrerpolicy="no-referrer-when-downgrade"
            src="https://www.google.com/maps?q=${encodeURIComponent(v.mapQuery)}&output=embed"></iframe>
          <a class="btn btn--solid btn--sm visit__dir" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(v.mapQuery)}">Get directions</a>`
              : `<div class="visit__sample" role="img" aria-label="Sample map"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5Z"/></svg><p>Sample map</p></div>`
          }
        </div>
        <div class="visit__info">
          <div class="panel" data-reveal>
            <h3 class="panel__title">Address</h3>
            <address>${v.address.map(esc).join('<br>')}</address>
          </div>
          <div class="panel" data-reveal>
            <h3 class="panel__title">Call the kitchen</h3>
            ${v.phones
              .map((p) => `<a class="phone" href="tel:${p.tel}"${verify(p.verify)}><small>${esc(p.label)}</small>${esc(p.display)}</a>`)
              .join('')}
          </div>
          <div class="panel" data-reveal>
            <h3 class="panel__title">Hours</h3>
            <table class="hours">${v.hours
              .map((h) => `<tr class="${h.day === today ? 'is-today' : ''}"><th>${esc(h.day)}</th><td>${esc(h.open)} to ${esc(h.close)}</td></tr>`)
              .join('')}</table>
          </div>
          <div class="chips" data-reveal>${v.services.map((s) => `<span>${esc(s)}</span>`).join('')}</div>
        </div>
      </div>
    </div>
  </section>`;
}

/* ---------------- footer + demo ribbon ---------------- */

export function footer(cfg: ClientConfig) {
  return `
  <footer class="footer">
    <div class="wrap">
      <p class="footer__word">${esc(cfg.name)}</p>
      <p class="footer__tags">${cfg.hashtags.map(esc).join(' &nbsp; ')}</p>
      <p class="footer__demo">${esc(cfg.demo.note)} Concept by <a href="${esc(cfg.demo.contact)}">${esc(cfg.demo.by)}</a>.</p>
    </div>
  </footer>
  <a class="ribbon" href="${esc(cfg.demo.contact)}">Concept demo · by ${esc(cfg.demo.by)}</a>`;
}

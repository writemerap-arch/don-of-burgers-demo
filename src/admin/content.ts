/** Posters CMS: deals strip, announcement line, "goes well with" suggestions. */
import type { Ctx } from './main';
import type { Banner, Content } from '../shop/types';
import { catalogItems, localNow } from '../shop/pricing';
import { shrink } from '../shop/image';
import { ask, confirmIt, day, esc, slug, toast } from './ui';

export function renderContent(ctx: Ctx, el: HTMLElement) {
  const items = () => catalogItems(ctx.data.catalog).map((x) => x.item);

  async function commit(next: Content, msg: string) {
    const before = structuredClone(ctx.data.content);
    if (await ctx.save('content', next, '')) {
      paint();
      toast(msg, async () => {
        await ctx.save('content', before, 'Undone');
        paint();
      });
    }
  }

  const today = localNow(ctx.data.store.timezone).date;
  const liveNow = (b: Banner) => b.active && (!b.from || today >= b.from) && (!b.to || today <= b.to);

  function paint() {
    const c = ctx.data.content;
    el.innerHTML = `<div class="a-head"><h1>Posters</h1><button class="a-btn a-btn--brand a-btn--sm" data-newposter>+ Poster</button></div>
      <p class="a-muted">Posters show as a strip of deals at the top of the menu. Give one a start and end date to run a weekend deal; it shows and hides itself.</p>
      <div class="a-grid a-posters">${c.banners
        .map(
          (b, i) => `<article class="a-card a-poster${liveNow(b) ? '' : ' is-off'}">
          <div class="a-poster__img">${b.image ? `<img src="${b.image}" alt="">` : ''}<div><b>${esc(b.title)}</b>${b.sub ? `<span>${esc(b.sub)}</span>` : ''}${b.itemId ? `<em>${esc(b.cta || 'Order now')} → ${esc(items().find((x) => x.id === b.itemId)?.name ?? '?')}</em>` : ''}</div></div>
          <footer><span class="a-pill ${liveNow(b) ? 'a-pill--ok' : ''}">${liveNow(b) ? 'Showing' : !b.active ? 'Off' : b.from && today < b.from ? `Starts ${day(b.from)}` : 'Ended'}</span>
            ${b.from || b.to ? `<small>${b.from ? day(b.from) : '…'} – ${b.to ? day(b.to) : '…'}</small>` : ''}
            <span class="a-row">
              <button class="a-icon" data-mv="${i}:-1" ${i === 0 ? 'disabled' : ''} aria-label="Earlier">←</button>
              <button class="a-icon" data-mv="${i}:1" ${i === c.banners.length - 1 ? 'disabled' : ''} aria-label="Later">→</button>
              <button class="a-btn a-btn--sm" data-editposter="${b.id}">Edit</button>
            </span></footer>
        </article>`,
        )
        .join('') || '<p class="a-empty">No posters yet.</p>'}</div>

      <section class="a-card a-pad">
        <h2>Announcement line</h2>
        <p class="a-muted">One short line next to the “Open now” badge. Leave empty to hide it.</p>
        <form class="a-row a-row--stretch" data-announce><input name="text" maxlength="120" value="${esc(c.announcement)}" placeholder="e.g. Free delivery over PKR 3,000 this weekend"><button class="a-btn a-btn--brand">Save</button></form>
      </section>

      <section class="a-card a-pad">
        <h2>“Goes well with”</h2>
        <p class="a-muted">Up to 3 items suggested in the customer’s order, one tap to add. Drinks and fries work best.</p>
        <form data-upsell class="a-checks a-checks--cols">${items()
          .map((it) => `<label><input type="checkbox" name="up" value="${it.id}" ${c.upsell.includes(it.id) ? 'checked' : ''}> ${esc(it.name)}</label>`)
          .join('')}</form>
      </section>`;
  }

  async function editPoster(id: string | null) {
    const c = structuredClone(ctx.data.content);
    const b: Banner = c.banners.find((x) => x.id === id) ?? { id: '', title: '', active: true };
    let image = b.image ?? '';
    const r = await ask({
      title: id ? 'Edit poster' : 'New poster',
      wide: true,
      ok: 'Save',
      extra: id ? '<button class="a-btn a-btn--danger a-mr-auto" value="delete" formnovalidate>Delete</button>' : '',
      body: `<div class="a-form2">
        <div class="a-field a-span2"><span>Picture</span><div class="a-photo a-photo--wide"><img data-ph src="${esc(image)}" alt="" ${image ? '' : 'hidden'}><div><input type="file" accept="image/*" data-file><p class="a-muted" data-upmsg>A wide photo or your printed poster. It’s shrunk for you.</p></div></div></div>
        <label class="a-field a-span2"><span>Headline</span><input name="title" required maxlength="50" value="${esc(b.title)}" placeholder="e.g. Godfather Friday"></label>
        <label class="a-field a-span2"><span>Line under it <small>optional</small></span><input name="sub" maxlength="120" value="${esc(b.sub ?? '')}"></label>
        <label class="a-field"><span>Button opens</span><select name="itemId"><option value="">No button</option>${items().map((it) => `<option value="${it.id}" ${it.id === b.itemId ? 'selected' : ''}>${esc(it.name)}</option>`).join('')}</select></label>
        <label class="a-field"><span>Button text</span><input name="cta" maxlength="24" value="${esc(b.cta ?? '')}" placeholder="Order now"></label>
        <label class="a-field"><span>Show from <small>optional</small></span><input type="date" name="from" value="${b.from ?? ''}"></label>
        <label class="a-field"><span>Until <small>optional</small></span><input type="date" name="to" value="${b.to ?? ''}"></label>
        <label class="a-checks a-span2"><label><input type="checkbox" name="active" ${b.active ? 'checked' : ''}> Show on the website</label></label>
      </div>`,
      onOpen: (d) => {
        const file = d.querySelector('[data-file]') as HTMLInputElement;
        const img = d.querySelector('[data-ph]') as HTMLImageElement;
        const msg = d.querySelector('[data-upmsg]') as HTMLElement;
        const ok = d.querySelector('button[value=ok]') as HTMLButtonElement;
        file.addEventListener('change', async () => {
          const f = file.files?.[0];
          if (!f) return;
          ok.disabled = true;
          msg.textContent = 'Uploading…';
          try {
            image = await ctx.be.upload(await shrink(f, 1400, 'image/webp', 0.8), 'menu');
            img.src = image;
            img.hidden = false;
            msg.textContent = 'Picture ready. Save to publish it.';
          } catch (e) {
            msg.textContent = (e as Error).message;
          }
          ok.disabled = false;
        });
      },
    });
    if (!r) return;
    if (r._submitter === 'delete') {
      if (!(await confirmIt('Delete this poster?', 'It comes off the website now.', 'Delete'))) return;
      c.banners = c.banners.filter((x) => x.id !== b.id);
      return commit(c, 'Poster deleted');
    }
    if (r.from && r.to && r.to < r.from) return ask({ title: 'Check the dates', body: '<p>“Until” is before “Show from”.</p>', ok: 'OK' });
    const next: Banner = {
      id: b.id || `${slug(r.title)}-${Date.now().toString(36)}`,
      title: r.title.trim(),
      sub: r.sub.trim() || undefined,
      image: image || undefined,
      itemId: r.itemId || undefined,
      cta: r.cta.trim() || undefined,
      active: 'active' in r,
      from: r.from || undefined,
      to: r.to || undefined,
    };
    const i = c.banners.findIndex((x) => x.id === b.id);
    if (i >= 0) c.banners[i] = next;
    else c.banners.unshift(next);
    await commit(c, 'Poster saved');
  }

  el.addEventListener('click', async (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!b) return;
    if ('newposter' in b.dataset) return editPoster(null);
    if (b.dataset.editposter) return editPoster(b.dataset.editposter);
    if (b.dataset.mv) {
      const [i, d] = b.dataset.mv.split(':').map(Number);
      const c = structuredClone(ctx.data.content);
      const [x] = c.banners.splice(i, 1);
      c.banners.splice(i + d, 0, x);
      return commit(c, 'Poster moved');
    }
  });
  el.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target as HTMLFormElement;
    if (f.matches('[data-announce]')) commit({ ...ctx.data.content, announcement: (f.elements.namedItem('text') as HTMLInputElement).value.trim() }, 'Announcement saved');
  });
  el.addEventListener('change', (e) => {
    const f = (e.target as HTMLElement).closest('[data-upsell]') as HTMLFormElement | null;
    if (!f) return;
    const up = [...f.querySelectorAll<HTMLInputElement>('input:checked')].map((x) => x.value);
    if (up.length > 3) {
      (e.target as HTMLInputElement).checked = false;
      return toast('Pick up to 3', undefined, 'err');
    }
    commit({ ...ctx.data.content, upsell: up }, 'Suggestions saved');
  });

  paint();
}

/** Menu CMS: categories, items (price, photo, sold out), option groups. Changes go live at once. */
import type { Ctx } from './main';
import type { MenuCategory, MenuItem } from '../types';
import type { Catalog, ModifierGroup } from '../shop/types';
import { groupHint } from '../shop/pricing';
import { shrink } from '../shop/image';
import { $$, ask, confirmIt, esc, fail, list, money, slug, toast } from './ui';

export function renderMenu(ctx: Ctx, el: HTMLElement) {
  let tab: 'items' | 'groups' = 'items';
  const cat = () => ctx.data.catalog;

  /** save the whole catalog, with an undo back to how it was */
  async function commit(next: Catalog, msg: string) {
    const before = structuredClone(cat());
    if (await ctx.save('catalog', next, '')) {
      paint();
      toast(msg, async () => {
        await ctx.save('catalog', before, 'Undone');
        paint();
      });
    }
  }
  const clone = () => structuredClone(cat());

  // items the homepage points at can be hidden but not deleted
  const pinned = new Set([...(ctx.cfg.signatures?.ids ?? []), ctx.cfg.showcase?.item, ctx.cfg.menu.builder?.item, ctx.cfg.hero.burger].filter(Boolean) as string[]);

  function paint() {
    const c = cat();
    el.innerHTML = `<div class="a-head">
        <h1>Menu</h1>
        <div class="a-seg" role="tablist"><button role="tab" data-tab="items" aria-selected="${tab === 'items'}">Items</button><button role="tab" data-tab="groups" aria-selected="${tab === 'groups'}">Extras &amp; options</button></div>
        <button class="a-btn a-btn--brand a-btn--sm" data-new="${tab === 'items' ? 'category' : 'group'}">+ ${tab === 'items' ? 'Category' : 'Option group'}</button>
      </div>
      <p class="a-muted">Changes go live on the website straight away. Mark things <b>sold out</b> when the kitchen runs out; customers can’t order them until you switch it back.</p>
      ${tab === 'items' ? c.categories.map((k, i) => catHtml(k, i, c.categories.length)).join('') : groupsHtml(c)}`;
  }

  function catHtml(k: MenuCategory, i: number, n: number) {
    return `<section class="a-card a-cat${k.hidden ? ' is-hidden' : ''}" data-cat="${k.id}">
      <header class="a-cat__head">
        <h2>${esc(k.name)} <small>${k.items.length} items${k.hidden ? ' · hidden from the website' : ''}</small></h2>
        <div class="a-row">
          <button class="a-icon" data-move="${i}:-1" ${i === 0 ? 'disabled' : ''} aria-label="Move up">↑</button>
          <button class="a-icon" data-move="${i}:1" ${i === n - 1 ? 'disabled' : ''} aria-label="Move down">↓</button>
          <button class="a-btn a-btn--sm" data-editcat="${k.id}">Edit</button>
          <button class="a-btn a-btn--sm a-btn--brand" data-additem="${k.id}">+ Item</button>
        </div>
      </header>
      <div class="a-tablewrap"><table class="a-table a-items">
        <thead><tr><th></th><th>Item</th><th class="num">Price</th><th>Sold out</th><th>On website</th><th></th></tr></thead>
        <tbody>${k.items
          .map(
            (it) => `<tr class="${it.soldOut ? 'is-out' : ''}${it.hidden ? ' is-hidden' : ''}">
            <td>${it.photo ? `<img class="a-thumb" src="${it.photo}" alt="">` : '<span class="a-thumb a-thumb--none"></span>'}</td>
            <td><b>${esc(it.name)}</b>${it.alias ? `<small>${esc(it.alias)}</small>` : ''}${it.groups?.length ? `<small>Options: ${it.groups.map((g) => esc(cat().groups.find((x) => x.id === g)?.name ?? g)).join(', ')}</small>` : ''}</td>
            <td class="num"><input class="a-price" type="number" min="0" step="1" inputmode="numeric" value="${it.price}" data-price="${it.id}" aria-label="Price of ${esc(it.name)}"></td>
            <td><label class="a-switch"><input type="checkbox" data-soldout="${it.id}" ${it.soldOut ? 'checked' : ''}><i></i><span class="sr-only">Sold out</span></label></td>
            <td><label class="a-switch a-switch--green"><input type="checkbox" data-shown="${it.id}" ${it.hidden ? '' : 'checked'}><i></i><span class="sr-only">Shown</span></label></td>
            <td><button class="a-btn a-btn--sm" data-edit="${it.id}">Edit</button></td>
          </tr>`,
          )
          .join('') || '<tr><td colspan="6" class="a-empty">No items yet.</td></tr>'}</tbody>
      </table></div>
    </section>`;
  }

  function groupsHtml(c: Catalog) {
    const used = (g: string) => c.categories.flatMap((k) => k.items).filter((i) => i.groups?.includes(g));
    return `<div class="a-grid">${c.groups
      .map((g) => {
        const u = used(g.id);
        return `<section class="a-card a-group">
          <header class="a-cat__head"><h2>${esc(g.name)} <small>${esc(groupHint(g))}${g.min > 0 ? ' · required' : ''}</small></h2><button class="a-btn a-btn--sm" data-editgroup="${g.id}">Edit</button></header>
          <ul class="a-opts">${g.options
            .map(
              (o) => `<li class="${o.soldOut ? 'is-out' : ''}"><span>${esc(o.name)}<small>${money(o.price)}${(o.max ?? 1) > 1 ? ` · up to ${o.max}` : ''}</small></span>
              <label class="a-switch"><input type="checkbox" data-optout="${g.id}:${o.id}" ${o.soldOut ? 'checked' : ''}><i></i><span>Sold out</span></label></li>`,
            )
            .join('')}</ul>
          <p class="a-muted">On ${u.length} item${u.length === 1 ? '' : 's'}${u.length ? `: ${u.slice(0, 4).map((i) => esc(i.name)).join(', ')}${u.length > 4 ? '…' : ''}` : ''}</p>
        </section>`;
      })
      .join('')}</div>`;
  }

  const findItem = (c: Catalog, id: string) => {
    for (const k of c.categories) {
      const i = k.items.findIndex((x) => x.id === id);
      if (i >= 0) return { k, i, it: k.items[i] };
    }
    return null;
  };

  /* ---------- item editor ---------- */
  async function editItem(id: string | null, catId?: string) {
    const c = clone();
    const hit = id ? findItem(c, id) : null;
    const it: MenuItem = hit?.it ?? { id: '', name: '', price: 0 };
    let photo = it.photo ?? '';
    const groups = c.groups;
    const r = await ask({
      title: id ? `Edit ${esc(it.name)}` : 'New item',
      wide: true,
      ok: 'Save',
      extra: id && !pinned.has(id) ? '<button class="a-btn a-btn--danger a-mr-auto" value="delete" formnovalidate>Delete</button>' : '',
      body: `<div class="a-form2">
        <label class="a-field"><span>Name</span><input name="name" required maxlength="60" value="${esc(it.name)}"></label>
        <label class="a-field"><span>Nickname <small>optional, e.g. “Head of the burger ward”</small></span><input name="alias" maxlength="60" value="${esc(it.alias ?? '')}"></label>
        <label class="a-field a-span2"><span>Description</span><textarea name="desc" rows="2" maxlength="300">${esc(it.desc ?? '')}</textarea></label>
        <label class="a-field"><span>Price (${esc(ctx.cfg.currency)})</span><input name="price" type="number" min="0" step="1" required value="${it.price}"></label>
        <label class="a-field"><span>Old price <small>shown crossed out, for deals</small></span><input name="was" type="number" min="0" step="1" value="${it.was ?? ''}"></label>
        <label class="a-field"><span>Category</span><select name="cat">${c.categories.map((k) => `<option value="${k.id}" ${k.id === (hit?.k.id ?? catId) ? 'selected' : ''}>${esc(k.name)}</option>`).join('')}</select></label>
        <label class="a-field"><span>Heat</span><select name="heat">${[0, 1, 2, 3].map((n) => `<option value="${n}" ${n === (it.heat ?? 0) ? 'selected' : ''}>${['Not spicy', 'Mild 🌶️', 'Hot 🌶️🌶️', 'Very hot 🌶️🌶️🌶️'][n]}</option>`).join('')}</select></label>
        <label class="a-field a-span2"><span>Tags <small>comma separated, e.g. Best seller, Beef</small></span><input name="tags" maxlength="120" value="${esc((it.tags ?? []).join(', '))}"></label>
        <div class="a-field a-span2"><span>Photo</span>
          <div class="a-photo"><img data-ph src="${esc(photo)}" alt="" ${photo ? '' : 'hidden'}><div><input type="file" accept="image/*" data-file><button type="button" class="a-btn a-btn--sm" data-nophoto ${photo ? '' : 'hidden'}>Remove photo</button><p class="a-muted" data-upmsg>Square or 4:3 photos look best. Big photos are shrunk for you.</p></div></div>
        </div>
        <fieldset class="a-field a-span2"><legend>Customers can add</legend>
          <div class="a-checks">${groups.map((g) => `<label><input type="checkbox" name="groups" value="${g.id}" ${it.groups?.includes(g.id) ? 'checked' : ''}> ${esc(g.name)}</label>`).join('') || '<p class="a-muted">No option groups yet.</p>'}</div>
        </fieldset>
        <div class="a-checks a-span2">
          <label><input type="checkbox" name="featured" ${it.featured ? 'checked' : ''}> Featured (bigger card)</label>
          <label><input type="checkbox" name="soldOut" ${it.soldOut ? 'checked' : ''}> Sold out</label>
          <label><input type="checkbox" name="hidden" ${it.hidden ? 'checked' : ''}> Hide from the website</label>
        </div>
      </div>`,
      onOpen: (d) => {
        const file = d.querySelector('[data-file]') as HTMLInputElement;
        const img = d.querySelector('[data-ph]') as HTMLImageElement;
        const msg = d.querySelector('[data-upmsg]') as HTMLElement;
        const rm = d.querySelector('[data-nophoto]') as HTMLButtonElement;
        const ok = d.querySelector('button[value=ok]') as HTMLButtonElement;
        file.addEventListener('change', async () => {
          const f = file.files?.[0];
          if (!f) return;
          ok.disabled = true;
          msg.textContent = 'Uploading…';
          try {
            photo = await ctx.be.upload(await shrink(f, 1000, 'image/webp', 0.8), 'menu');
            img.src = photo;
            img.hidden = false;
            rm.hidden = false;
            msg.textContent = 'Photo ready. Save to publish it.';
          } catch (e) {
            msg.textContent = (e as Error).message;
          }
          ok.disabled = false;
        });
        rm.addEventListener('click', () => {
          photo = '';
          img.hidden = true;
          rm.hidden = true;
        });
      },
    });
    if (!r) return;
    if (r._submitter === 'delete' && hit) {
      if (!(await confirmIt(`Delete ${esc(it.name)}?`, 'It disappears from the menu. Past orders keep their details. To bring it back later, hide it instead.', 'Delete'))) return;
      hit.k.items.splice(hit.i, 1);
      return commit(c, `${esc(it.name)} deleted`);
    }
    const next: MenuItem = {
      ...it,
      id: it.id || uniqueId(c, slug(r.name)),
      name: r.name.trim(),
      alias: r.alias.trim() || undefined,
      desc: r.desc.trim() || undefined,
      price: Math.max(0, Math.round(Number(r.price))),
      was: Number(r.was) > 0 ? Math.round(Number(r.was)) : undefined,
      heat: Number(r.heat) || undefined,
      tags: list(r.tags),
      photo: photo || undefined,
      groups: r.groups ? r.groups.split(',') : [],
      featured: 'featured' in r || undefined,
      soldOut: 'soldOut' in r || undefined,
      hidden: 'hidden' in r || undefined,
    };
    if (!next.photo) delete next.photoCredit;
    if (hit) hit.k.items.splice(hit.i, 1);
    const target = c.categories.find((k) => k.id === r.cat)!;
    if (hit && hit.k.id === target.id) target.items.splice(hit.i, 0, next);
    else target.items.push(next);
    await commit(c, `${esc(next.name)} saved`);
  }

  const uniqueId = (c: Catalog, base: string) => {
    const ids = new Set(c.categories.flatMap((k) => k.items.map((i) => i.id)));
    let id = base;
    for (let n = 2; ids.has(id); n++) id = `${base}-${n}`;
    return id;
  };

  /* ---------- category editor ---------- */
  async function editCat(id: string | null) {
    const c = clone();
    const k = c.categories.find((x) => x.id === id);
    const r = await ask({
      title: k ? `Edit ${esc(k.name)}` : 'New category',
      ok: 'Save',
      extra: k && !k.items.length ? '<button class="a-btn a-btn--danger a-mr-auto" value="delete" formnovalidate>Delete</button>' : '',
      body: `<label class="a-field"><span>Name</span><input name="name" required maxlength="40" value="${esc(k?.name ?? '')}"></label>
        <label class="a-field"><span>Line under the name <small>optional</small></span><input name="blurb" maxlength="80" value="${esc(k?.blurb ?? '')}"></label>
        <label class="a-field"><span>Show as</span><select name="layout"><option value="cards" ${k?.layout === 'cards' ? 'selected' : ''}>Big photo cards</option><option value="list" ${k?.layout !== 'cards' ? 'selected' : ''}>Price list</option></select></label>
        <div class="a-checks"><label><input type="checkbox" name="hidden" ${k?.hidden ? 'checked' : ''}> Hide the whole category from the website</label></div>
        ${k?.items.length ? '<p class="a-muted">To delete a category, move or delete its items first.</p>' : ''}`,
    });
    if (!r) return;
    if (r._submitter === 'delete' && k) {
      c.categories = c.categories.filter((x) => x !== k);
      return commit(c, `${esc(k.name)} deleted`);
    }
    const v = { name: r.name.trim(), blurb: r.blurb.trim() || undefined, layout: r.layout as 'cards' | 'list', hidden: 'hidden' in r || undefined };
    if (k) Object.assign(k, v);
    else c.categories.push({ id: uniqueCat(c, slug(v.name)), items: [], ...v });
    await commit(c, `${esc(v.name)} saved`);
  }
  const uniqueCat = (c: Catalog, base: string) => {
    let id = base;
    for (let n = 2; c.categories.some((k) => k.id === id); n++) id = `${base}-${n}`;
    return id;
  };

  /* ---------- option group editor ---------- */
  async function editGroup(id: string | null) {
    const c = clone();
    const g: ModifierGroup = c.groups.find((x) => x.id === id) ?? { id: '', name: '', min: 0, max: 1, options: [] };
    const usedBy = c.categories.flatMap((k) => k.items).filter((i) => i.groups?.includes(g.id));
    const row = (o?: ModifierGroup['options'][number]) => `<tr>
      <td><input name="o_name" maxlength="50" value="${esc(o?.name ?? '')}" placeholder="e.g. Cheese slice"><input type="hidden" name="o_id" value="${esc(o?.id ?? '')}"></td>
      <td><input name="o_price" type="number" min="0" step="1" value="${o?.price ?? 0}"></td>
      <td><input name="o_max" type="number" min="1" max="20" step="1" value="${o?.max ?? 1}"></td>
      <td><select name="o_out"><option value="">In stock</option><option value="1" ${o?.soldOut ? 'selected' : ''}>Sold out</option></select></td>
      <td><button type="button" class="a-icon" data-rmrow aria-label="Remove">✕</button></td></tr>`;
    const r = await ask({
      title: id ? `Edit ${esc(g.name)}` : 'New option group',
      wide: true,
      ok: 'Save',
      extra: id ? '<button class="a-btn a-btn--danger a-mr-auto" value="delete" formnovalidate>Delete</button>' : '',
      body: `<div class="a-form2">
        <label class="a-field a-span2"><span>Name customers see</span><input name="name" required maxlength="40" value="${esc(g.name)}" placeholder="e.g. Extra patty, Choose your sauce"></label>
        <label class="a-field"><span>Customer must pick at least</span><input name="min" type="number" min="0" max="20" value="${g.min}"><small>0 = optional, 1 = required</small></label>
        <label class="a-field"><span>…and at most</span><input name="max" type="number" min="1" max="20" value="${g.max}"></label>
      </div>
      <table class="a-table a-optrows"><thead><tr><th>Option</th><th>Price</th><th>Max each</th><th>Stock</th><th></th></tr></thead><tbody data-rows>${g.options.map(row).join('') || row()}</tbody></table>
      <button type="button" class="a-btn a-btn--sm" data-addrow>+ Add option</button>
      ${usedBy.length ? `<p class="a-muted">Used on ${usedBy.map((i) => esc(i.name)).join(', ')}.</p>` : ''}`,
      onOpen: (d) => {
        d.querySelector('[data-addrow]')!.addEventListener('click', () => d.querySelector('[data-rows]')!.insertAdjacentHTML('beforeend', row()));
        d.addEventListener('click', (e) => (e.target as HTMLElement).closest('[data-rmrow]')?.closest('tr')?.remove());
      },
    });
    if (!r) return;
    if (r._submitter === 'delete') {
      if (!(await confirmIt(`Delete ${esc(g.name)}?`, usedBy.length ? `It comes off ${usedBy.length} items too.` : 'Nobody can pick these options any more.', 'Delete'))) return;
      c.groups = c.groups.filter((x) => x.id !== g.id);
      c.categories.forEach((k) => k.items.forEach((i) => i.groups && (i.groups = i.groups.filter((x) => x !== g.id))));
      return commit(c, `${esc(g.name)} deleted`);
    }
    const col = (k: string) => (r[k] ?? '').split(',');
    // repeated fields come back comma-joined; option names can't contain commas there, so read them from the form fields instead
    const names = lastNames;
    const ids = col('o_id');
    const prices = col('o_price');
    const maxes = col('o_max');
    const outs = lastOuts;
    const opts = names
      .map((n, i) => ({ id: ids[i] || slug(n), name: n.trim(), price: Math.max(0, Math.round(Number(prices[i]) || 0)), max: Math.max(1, Math.round(Number(maxes[i]) || 1)), soldOut: outs[i] === '1' || undefined }))
      .filter((o) => o.name);
    if (!opts.length) return fail(new Error('Add at least one option.'));
    const min = Math.max(0, Math.round(Number(r.min)));
    const max = Math.max(1, Math.round(Number(r.max)));
    if (min > max) return fail(new Error('“At least” can’t be more than “at most”.'));
    const next: ModifierGroup = { id: g.id || uniqueGroup(c, slug(r.name)), name: r.name.trim(), min, max, options: opts };
    const i = c.groups.findIndex((x) => x.id === g.id);
    if (i >= 0) c.groups[i] = next;
    else c.groups.push(next);
    await commit(c, `${esc(next.name)} saved`);
  }
  // read repeated text fields straight from the dialog (FormData joins them with commas)
  let lastNames: string[] = [];
  let lastOuts: string[] = [];
  const grab = (e: Event) => {
    const f = e.target as HTMLFormElement;
    if (!f.closest('.a-modal')) return;
    lastNames = $$<HTMLInputElement>('input[name=o_name]', f).map((x) => x.value);
    lastOuts = $$<HTMLSelectElement>('select[name=o_out]', f).map((x) => x.value);
  };
  document.addEventListener('submit', grab, true);
  const uniqueGroup = (c: Catalog, base: string) => {
    let id = base;
    for (let n = 2; c.groups.some((g) => g.id === id); n++) id = `${base}-${n}`;
    return id;
  };

  /* ---------- events ---------- */
  el.addEventListener('click', async (e) => {
    const t = e.target as HTMLElement;
    const b = t.closest<HTMLElement>('button');
    if (!b) return;
    if (b.dataset.tab) {
      tab = b.dataset.tab as 'items' | 'groups';
      return paint();
    }
    if (b.dataset.new === 'category') return editCat(null);
    if (b.dataset.new === 'group') return editGroup(null);
    if (b.dataset.edit) return editItem(b.dataset.edit);
    if (b.dataset.additem) return editItem(null, b.dataset.additem);
    if (b.dataset.editcat) return editCat(b.dataset.editcat);
    if (b.dataset.editgroup) return editGroup(b.dataset.editgroup);
    if (b.dataset.move) {
      const [i, d] = b.dataset.move.split(':').map(Number);
      const c = clone();
      const [k] = c.categories.splice(i, 1);
      c.categories.splice(i + d, 0, k);
      return commit(c, `${esc(k.name)} moved`);
    }
  });

  el.addEventListener('change', async (e) => {
    const t = e.target as HTMLInputElement;
    const c = clone();
    if (t.dataset.soldout || t.dataset.shown) {
      const hit = findItem(c, (t.dataset.soldout ?? t.dataset.shown)!);
      if (!hit) return;
      if (t.dataset.soldout) hit.it.soldOut = t.checked || undefined;
      else hit.it.hidden = !t.checked || undefined;
      return commit(c, t.dataset.soldout ? `${esc(hit.it.name)} ${t.checked ? 'is sold out' : 'is back on'}` : `${esc(hit.it.name)} ${t.checked ? 'is on the website' : 'is hidden'}`);
    }
    if (t.dataset.price) {
      const hit = findItem(c, t.dataset.price);
      const v = Math.round(Number(t.value));
      if (!hit || !(v >= 0) || t.value === '') {
        t.value = String(hit?.it.price ?? 0);
        return fail(new Error('Enter a price in whole rupees.'));
      }
      if (v === hit.it.price) return;
      hit.it.price = v;
      return commit(c, `${esc(hit.it.name)} now ${money(v)}`);
    }
    if (t.dataset.optout) {
      const [gid, oid] = t.dataset.optout.split(':');
      const o = c.groups.find((g) => g.id === gid)?.options.find((x) => x.id === oid);
      if (!o) return;
      o.soldOut = t.checked || undefined;
      return commit(c, `${esc(o.name)} ${t.checked ? 'is sold out' : 'is back on'}`);
    }
  });
  el.addEventListener('keydown', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.dataset.price && e.key === 'Enter') t.blur();
  });

  paint();
  return () => document.removeEventListener('submit', grab, true);
}

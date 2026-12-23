/** Settings: hours, order types, delivery areas, payments, tax, contact, promo codes, riders. */
import type { Ctx } from './main';
import type { Coupon, StoreSettings, WalletAccount, Zone } from '../shop/types';
import { normalizePhone, parseClock, prettyPhone } from '../shop/pricing';
import { resetDemo } from '../shop/backend/demo';
import { shrink } from '../shop/image';
import { $$, ask, confirmIt, esc, fail, list, money, slug, toast } from './ui';
import type { StaffLogin } from '../shop/backend/types';
import type { StaffRole } from '../shop/types';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export function renderSettings(ctx: Ctx, el: HTMLElement) {
  const owner = ctx.can(['owner']);
  const num = (f: HTMLFormElement, n: string) => Math.max(0, Math.round(Number((f.elements.namedItem(n) as HTMLInputElement).value) || 0));
  const val = (f: HTMLFormElement, n: string) => ((f.elements.namedItem(n) as HTMLInputElement | null)?.value ?? '').trim();
  const chk = (f: HTMLFormElement, n: string) => !!(f.elements.namedItem(n) as HTMLInputElement | null)?.checked;
  const rows = (f: HTMLFormElement, sel: string) => $$<HTMLTableRowElement>(`${sel} tbody tr`, f);
  const cell = (r: HTMLElement, n: string) => ((r.querySelector(`[name=${n}]`) as HTMLInputElement | null)?.value ?? '').trim();
  const qrs = new Map<string, string>();

  function paint() {
    const s = ctx.data.store;
    const p = ctx.data.priv;
    const hours = DAYS.map((d) => s.hours.find((h) => h.day === d) ?? { day: d, open: '', close: '' });
    const zoneRow = (z?: Zone) => `<tr><td><input name="z_name" maxlength="50" value="${esc(z?.name ?? '')}" placeholder="Area name"><input type="hidden" name="z_id" value="${esc(z?.id ?? '')}"></td>
      <td><input name="z_fee" type="number" min="0" value="${z?.fee ?? 0}"></td><td><input name="z_min" type="number" min="0" value="${z?.minOrder ?? 0}"></td><td><input name="z_eta" type="number" min="0" value="${z?.etaMins ?? 20}"></td>
      <td><button type="button" class="a-icon" data-rmrow aria-label="Remove">✕</button></td></tr>`;
    const acctRow = (a?: WalletAccount) => {
      const id = a?.id ?? `acct-${Math.random().toString(36).slice(2, 8)}`;
      if (a?.qr) qrs.set(id, a.qr);
      return `<tr data-acct="${id}"><td><select name="a_provider">${['JazzCash', 'Easypaisa', 'Raast', 'SadaPay', 'NayaPay', 'Bank'].map((x) => `<option ${x === a?.provider ? 'selected' : ''}>${x}</option>`).join('')}</select></td>
        <td><input name="a_title" maxlength="50" value="${esc(a?.title ?? '')}" placeholder="Account title" required></td><td><input name="a_number" maxlength="40" value="${esc(a?.number ?? '')}" placeholder="0300 1234567 or IBAN" required></td>
        <td><div class="a-qr">${a?.qr ? `<img src="${a.qr}" alt="QR">` : ''}<input type="file" accept="image/*" data-qr="${id}" aria-label="QR image"></div></td>
        <td><button type="button" class="a-icon" data-rmrow aria-label="Remove">✕</button></td></tr>`;
    };
    const cpRow = (c?: Coupon) => `<tr><td><input name="c_code" maxlength="24" value="${esc(c?.code ?? '')}" placeholder="CODE" style="text-transform:uppercase"></td>
      <td><select name="c_kind"><option value="percent" ${c?.kind !== 'fixed' ? 'selected' : ''}>% off</option><option value="fixed" ${c?.kind === 'fixed' ? 'selected' : ''}>${esc(ctx.cfg.currency)} off</option></select></td>
      <td><input name="c_value" type="number" min="0" value="${c?.value ?? 10}"></td><td><input name="c_min" type="number" min="0" value="${c?.minSubtotal ?? 0}"></td><td><input name="c_cap" type="number" min="0" value="${c?.cap ?? 0}"></td>
      <td><input name="c_from" type="date" value="${c?.from ?? ''}"></td><td><input name="c_to" type="date" value="${c?.to ?? ''}"></td><td><input name="c_max" type="number" min="0" value="${c?.maxUses ?? 0}"></td>
      <td class="num">${c?.used ?? 0}<input type="hidden" name="c_used" value="${c?.used ?? 0}"></td>
      <td><select name="c_active"><option value="1" ${c?.active !== false ? 'selected' : ''}>On</option><option value="" ${c?.active === false ? 'selected' : ''}>Off</option></select></td>
      <td><button type="button" class="a-icon" data-rmrow aria-label="Remove">✕</button></td></tr>`;

    el.innerHTML = `<div class="a-head"><h1>Settings</h1></div>
      <nav class="a-toc">${['Taking orders', 'Delivery areas', 'Payments', 'Tax', 'Contact', ...(owner ? ['Promo codes', 'Riders', 'Blocked numbers', ...(ctx.be.staff ? ['Staff logins'] : [])] : []), ...(ctx.be.kind === 'demo' ? ['Demo'] : [])].map((t) => `<a href="#/settings" data-jump="${slug(t)}">${t}</a>`).join('')}</nav>

      <form class="a-card a-pad" data-form="orders" id="s-taking-orders">
        <h2>Taking orders</h2>
        <div class="a-form2">
          <label class="a-checks"><label><input type="checkbox" name="delivery" ${s.orderTypes.delivery ? 'checked' : ''}> Delivery</label><label><input type="checkbox" name="pickup" ${s.orderTypes.pickup ? 'checked' : ''}> Pickup</label></label>
          <span></span>
          <label class="a-field"><span>Usual cooking time (minutes)</span><input name="prep" type="number" min="5" max="180" value="${s.prepMins}"></label>
          <label class="a-field"><span>Extra minutes when “Busy”</span><input name="busy" type="number" min="0" max="120" value="${s.busyExtraMins}"></label>
        </div>
        <label class="a-checks"><label><input type="checkbox" name="useHours" ${s.useHours ? 'checked' : ''}> Only take orders during opening hours</label></label>
        <p class="a-muted">Times like 1:00 PM. A closing time after midnight (12:30 AM) counts as that night. Leave a day empty if you’re closed.</p>
        <table class="a-table a-hours"><thead><tr><th>Day</th><th>Opens</th><th>Closes</th></tr></thead><tbody>${hours
          .map((h) => `<tr><th>${h.day}</th><td><input name="open_${h.day}" value="${esc(h.open)}" placeholder="1:00 PM"></td><td><input name="close_${h.day}" value="${esc(h.close)}" placeholder="12:30 AM"></td></tr>`)
          .join('')}</tbody></table>
        <button class="a-btn a-btn--brand">Save</button>
      </form>

      <form class="a-card a-pad" data-form="zones" id="s-delivery-areas">
        <h2>Delivery areas</h2>
        <p class="a-muted">Customers pick their area from this list, so the fee and minimum are always right. ETA is the ride time added to cooking time.</p>
        <table class="a-table a-edit" data-zones><thead><tr><th>Area</th><th>Fee</th><th>Min order</th><th>Ride (min)</th><th></th></tr></thead><tbody>${s.zones.map(zoneRow).join('')}</tbody></table>
        <button type="button" class="a-btn a-btn--sm" data-add="zone">+ Area</button>
        <label class="a-field a-narrow"><span>Free delivery when the order is at least <small>0 = never</small></span><input name="free" type="number" min="0" value="${s.freeDeliveryOver}"></label>
        <button class="a-btn a-btn--brand">Save</button>
      </form>

      <form class="a-card a-pad" data-form="payments" id="s-payments">
        <h2>Payments</h2>
        <label class="a-checks"><label><input type="checkbox" name="cod" ${s.payments.cod ? 'checked' : ''}> Cash on delivery / at the counter</label><label><input type="checkbox" name="wallet" ${s.payments.wallet ? 'checked' : ''}> Mobile wallet / bank transfer (customer pays first, you check it)</label></label>
        <p class="a-muted">Wallet orders wait in <b>Payment check</b> on the order board until you confirm the money arrived. They never reach the kitchen unpaid.</p>
        <table class="a-table a-edit" data-accts><thead><tr><th>Wallet</th><th>Account title</th><th>Number</th><th>QR code</th><th></th></tr></thead><tbody>${s.payments.accounts.map(acctRow).join('')}</tbody></table>
        <button type="button" class="a-btn a-btn--sm" data-add="acct">+ Account</button>
        <label class="a-field a-narrow"><span>Cancel unpaid wallet orders after (minutes)</span><input name="timeout" type="number" min="5" max="240" value="${s.payments.walletTimeoutMins}"></label>
        <button class="a-btn a-btn--brand">Save</button>
      </form>

      <form class="a-card a-pad" data-form="tax" id="s-tax">
        <h2>Tax</h2>
        <div class="a-form2">
          <label class="a-field"><span>Name</span><input name="label" maxlength="12" value="${esc(s.tax.label)}"></label>
          <label class="a-field"><span>Rate %</span><input name="rate" type="number" min="0" max="50" step="0.5" value="${s.tax.rate}"></label>
        </div>
        <label class="a-checks"><label><input type="radio" name="inclusive" value="1" ${s.tax.inclusive ? 'checked' : ''}> Menu prices already include it</label><label><input type="radio" name="inclusive" value="" ${s.tax.inclusive ? '' : 'checked'}> Add it on top at checkout</label></label>
        <button class="a-btn a-btn--brand">Save</button>
      </form>

      <form class="a-card a-pad" data-form="contact" id="s-contact">
        <h2>Contact</h2>
        <div class="a-form2">
          <label class="a-field"><span>Phone as shown</span><input name="phone" value="${esc(s.phone)}"></label>
          <label class="a-field"><span>Phone to dial</span><input name="tel" value="${esc(s.tel)}" placeholder="+92533520525"></label>
          <label class="a-field"><span>WhatsApp number <small>customers can message you about an order</small></span><input name="whatsapp" value="${esc(s.whatsapp)}" placeholder="0300 1234567"></label>
        </div>
        <button class="a-btn a-btn--brand">Save</button>
      </form>

      ${
        owner
          ? `<form class="a-card a-pad" data-form="coupons" id="s-promo-codes">
        <h2>Promo codes</h2>
        <p class="a-muted">Percent codes can have a cap (most they take off). Max uses 0 = unlimited.</p>
        <div class="a-tablewrap"><table class="a-table a-edit" data-coupons><thead><tr><th>Code</th><th>Type</th><th>Value</th><th>Min order</th><th>Cap</th><th>From</th><th>Until</th><th>Max uses</th><th>Used</th><th></th><th></th></tr></thead><tbody>${p.coupons.map(cpRow).join('')}</tbody></table></div>
        <button type="button" class="a-btn a-btn--sm" data-add="coupon">+ Code</button>
        <button class="a-btn a-btn--brand">Save</button>
      </form>

      <form class="a-card a-pad" data-form="riders" id="s-riders">
        <h2>Riders</h2>
        <label class="a-field"><span>One name per line</span><textarea name="riders" rows="4">${esc(p.riders.join('\n'))}</textarea></label>
        <button class="a-btn a-btn--brand">Save</button>
      </form>

      <form class="a-card a-pad" data-form="blocked" id="s-blocked-numbers">
        <h2>Blocked numbers</h2>
        <p class="a-muted">These numbers can’t order online (for fake orders). One per line.</p>
        <label class="a-field"><span>Numbers</span><textarea name="blocked" rows="4">${esc(p.blockedPhones.map(prettyPhone).join('\n'))}</textarea></label>
        <button class="a-btn a-btn--brand">Save</button>
      </form>
      ${
        ctx.be.staff
          ? `<section class="a-card a-pad" id="s-staff-logins"><h2>Staff logins</h2>
        <p class="a-muted">Give each person their own login. Managers can’t see this page’s promo codes, riders or logins; the kitchen sees the order board only. Removing someone signs them out at once.</p>
        <div data-staff><p class="a-muted">Loading…</p></div>
        <button type="button" class="a-btn a-btn--sm" data-staff-edit="">+ Person</button></section>`
          : ''
      }`
          : ''
      }

      ${
        ctx.be.kind === 'demo'
          ? `<section class="a-card a-pad" id="s-demo"><h2>Demo</h2><p class="a-muted">Clears every order and every change made in this browser, back to the starting menu.</p><button class="a-btn a-btn--danger" data-reset>Reset demo data</button></section>`
          : ''
      }`;
  }

  /* ---------- staff logins ---------- */
  let people: StaffLogin[] = [];
  const ROLE: Record<StaffRole, string> = { owner: 'Owner: everything', manager: 'Manager: orders, payments, menu, posters', kitchen: 'Kitchen: the order board only' };
  async function paintStaff() {
    const box = el.querySelector('[data-staff]');
    if (!box || !ctx.be.staff) return;
    try {
      people = await ctx.be.staff.list();
      box.innerHTML = `<div class="a-tablewrap"><table class="a-table"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th></th></tr></thead><tbody>${people
        .map((p) => `<tr><td><b>${esc(p.name)}</b></td><td>${esc(p.email)}</td><td>${esc(ROLE[p.role].split(':')[0])}</td><td><button type="button" class="a-btn a-btn--sm" data-staff-edit="${p.id}">Edit</button></td></tr>`)
        .join('')}</tbody></table></div>`;
    } catch (e) {
      box.innerHTML = `<p class="a-err">${esc((e as Error).message)}</p>`;
    }
  }
  async function editStaff(id: string) {
    const p = people.find((x) => String(x.id) === id);
    const r = await ask({
      title: p ? `Edit ${esc(p.name)}` : 'Add a person',
      ok: 'Save',
      extra: p ? '<button class="a-btn a-btn--danger a-mr-auto" value="delete" formnovalidate>Remove</button>' : '',
      body: `<label class="a-field"><span>Name</span><input name="name" required maxlength="60" value="${esc(p?.name ?? '')}"></label>
        <label class="a-field"><span>Email they sign in with</span><input name="email" type="email" required maxlength="190" value="${esc(p?.email ?? '')}"></label>
        <label class="a-field"><span>Can do</span><select name="role">${(Object.keys(ROLE) as StaffRole[]).map((k) => `<option value="${k}" ${k === (p?.role ?? 'kitchen') ? 'selected' : ''}>${ROLE[k]}</option>`).join('')}</select></label>
        <label class="a-field"><span>${p ? 'New password <small>leave empty to keep the old one</small>' : 'Password <small>at least 8 characters</small>'}</span><input name="password" type="password" autocomplete="new-password" minlength="8" maxlength="72" ${p ? '' : 'required'}></label>`,
    });
    if (!r) return;
    try {
      if (r._submitter === 'delete' && p) {
        if (!(await confirmIt(`Remove ${esc(p.name)}?`, 'They’re signed out straight away and can’t sign in again.', 'Remove'))) return;
        await ctx.be.staff!.remove(p.id);
        toast(`${esc(p.name)} removed`);
      } else {
        await ctx.be.staff!.save({ ...(p ? { id: p.id } : {}), name: r.name, email: r.email, role: r.role as StaffRole, ...(r.password ? { password: r.password } : {}) });
        toast(p ? 'Saved' : `${esc(r.name)} can sign in now`);
      }
    } catch (e) {
      fail(e);
    }
    paintStaff();
  }

  async function save(kind: string, f: HTMLFormElement) {
    const s: StoreSettings = structuredClone(ctx.data.store);
    if (kind === 'orders') {
      const hours: StoreSettings['hours'] = [];
      for (const d of DAYS) {
        const o = val(f, `open_${d}`);
        const c = val(f, `close_${d}`);
        if (!o && !c) continue;
        if (!(parseClock(o) >= 0) || !(parseClock(c) >= 0)) return fail(new Error(`${d}: write times like 1:00 PM`));
        hours.push({ day: d, open: o, close: c });
      }
      if (!chk(f, 'delivery') && !chk(f, 'pickup')) return fail(new Error('Turn on delivery, pickup or both.'));
      Object.assign(s, { hours, useHours: chk(f, 'useHours'), orderTypes: { delivery: chk(f, 'delivery'), pickup: chk(f, 'pickup') }, prepMins: Math.max(5, num(f, 'prep')), busyExtraMins: num(f, 'busy') });
      return ctx.save('store', s, 'Ordering settings saved');
    }
    if (kind === 'zones') {
      const zones = rows(f, '[data-zones]')
        .map((r) => ({ id: cell(r, 'z_id') || slug(cell(r, 'z_name')), name: cell(r, 'z_name'), fee: Math.round(+cell(r, 'z_fee') || 0), minOrder: Math.round(+cell(r, 'z_min') || 0), etaMins: Math.round(+cell(r, 'z_eta') || 0) }))
        .filter((z) => z.name);
      if (s.orderTypes.delivery && !zones.length) return fail(new Error('Add at least one area, or turn delivery off.'));
      Object.assign(s, { zones, freeDeliveryOver: num(f, 'free') });
      return ctx.save('store', s, 'Delivery areas saved');
    }
    if (kind === 'payments') {
      const accounts = rows(f, '[data-accts]').map((r) => ({ id: r.dataset.acct!, provider: cell(r, 'a_provider'), title: cell(r, 'a_title'), number: cell(r, 'a_number'), qr: qrs.get(r.dataset.acct!) }));
      if (!chk(f, 'cod') && !chk(f, 'wallet')) return fail(new Error('Turn on at least one way to pay.'));
      if (chk(f, 'wallet') && !accounts.length) return fail(new Error('Add a wallet account, or turn wallet payments off.'));
      s.payments = { cod: chk(f, 'cod'), wallet: chk(f, 'wallet'), accounts, walletTimeoutMins: Math.max(5, num(f, 'timeout')) };
      return ctx.save('store', s, 'Payment settings saved');
    }
    if (kind === 'tax') {
      s.tax = { label: val(f, 'label') || 'Tax', rate: Math.max(0, Number(val(f, 'rate')) || 0), inclusive: !!(f.querySelector('input[name=inclusive]:checked') as HTMLInputElement)?.value };
      return ctx.save('store', s, 'Tax saved');
    }
    if (kind === 'contact') {
      const wa = val(f, 'whatsapp');
      const waN = normalizePhone(wa);
      if (wa && !waN) return fail(new Error('WhatsApp: enter a mobile number like 0300 1234567.'));
      Object.assign(s, { phone: val(f, 'phone'), tel: val(f, 'tel'), whatsapp: waN ? '92' + waN.slice(1) : '' });
      return ctx.save('store', s, 'Contact saved');
    }
    const p = structuredClone(ctx.data.priv);
    if (kind === 'coupons') {
      const coupons: Coupon[] = rows(f, '[data-coupons]')
        .map((r) => ({
          code: cell(r, 'c_code').toUpperCase().replace(/\s/g, ''),
          kind: cell(r, 'c_kind') as Coupon['kind'],
          value: Math.max(0, Math.round(+cell(r, 'c_value') || 0)),
          minSubtotal: Math.round(+cell(r, 'c_min') || 0),
          cap: Math.round(+cell(r, 'c_cap') || 0),
          from: cell(r, 'c_from') || undefined,
          to: cell(r, 'c_to') || undefined,
          maxUses: Math.round(+cell(r, 'c_max') || 0),
          used: Math.round(+cell(r, 'c_used') || 0),
          active: !!cell(r, 'c_active'),
        }))
        .filter((c) => c.code);
      const dupe = coupons.find((c, i) => coupons.findIndex((x) => x.code === c.code) !== i);
      if (dupe) return fail(new Error(`${dupe.code} is listed twice.`));
      const bad = coupons.find((c) => c.kind === 'percent' && c.value > 100);
      if (bad) return fail(new Error(`${bad.code}: a percent can’t be over 100.`));
      p.coupons = coupons;
      return ctx.save('priv', p, 'Promo codes saved');
    }
    if (kind === 'riders') {
      p.riders = list(val(f, 'riders'));
      return ctx.save('priv', p, 'Riders saved');
    }
    if (kind === 'blocked') {
      const raw = list(val(f, 'blocked'));
      const bad = raw.find((x) => !normalizePhone(x));
      if (bad) return fail(new Error(`${esc(bad)} isn’t a mobile number`));
      p.blockedPhones = [...new Set(raw.map(normalizePhone))];
      return ctx.save('priv', p, 'Blocked numbers saved');
    }
  }

  el.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target as HTMLFormElement;
    if (f.dataset.form) {
      const ok = await save(f.dataset.form, f);
      if (ok) {
        paint();
        paintStaff();
      }
    }
  });
  el.addEventListener('click', async (e) => {
    const t = e.target as HTMLElement;
    t.closest('[data-rmrow]')?.closest('tr')?.remove();
    const jump = t.closest<HTMLElement>('[data-jump]');
    if (jump) {
      e.preventDefault();
      document.getElementById(`s-${jump.dataset.jump}`)?.scrollIntoView({ behavior: 'smooth' });
    }
    const add = t.closest<HTMLElement>('[data-add]')?.dataset.add;
    if (add) {
      paintFresh(add);
    }
    const person = t.closest<HTMLElement>('[data-staff-edit]');
    if (person) return editStaff(person.dataset.staffEdit!);
    if (t.closest('[data-reset]') && (await confirmIt('Reset the demo?', 'Every order, menu change and setting made in this browser goes back to the start.', 'Reset'))) {
      resetDemo(ctx.cfg);
      location.reload();
    }
  });
  el.addEventListener('change', async (e) => {
    const t = e.target as HTMLInputElement;
    if (!t.dataset.qr || !t.files?.[0]) return;
    try {
      const url = await ctx.be.upload(await shrink(t.files[0], 600, 'image/png', 1), 'menu');
      qrs.set(t.dataset.qr, url);
      const box = t.closest('.a-qr')!;
      box.querySelector('img')?.remove();
      box.insertAdjacentHTML('afterbegin', `<img src="${url}" alt="QR">`);
      toast('QR ready. Save payments to publish it.');
    } catch (x) {
      fail(x);
    }
  });

  // add a blank row without losing what's typed elsewhere
  function paintFresh(kind: string) {
    const tmp = document.createElement('tbody');
    const s = ctx.data.store;
    void s;
    if (kind === 'zone') {
      tmp.innerHTML = `<tr><td><input name="z_name" maxlength="50" placeholder="Area name"><input type="hidden" name="z_id" value=""></td><td><input name="z_fee" type="number" min="0" value="0"></td><td><input name="z_min" type="number" min="0" value="0"></td><td><input name="z_eta" type="number" min="0" value="20"></td><td><button type="button" class="a-icon" data-rmrow aria-label="Remove">✕</button></td></tr>`;
      el.querySelector('[data-zones] tbody')!.append(...tmp.children);
    } else if (kind === 'acct') {
      const id = `acct-${Math.random().toString(36).slice(2, 8)}`;
      tmp.innerHTML = `<tr data-acct="${id}"><td><select name="a_provider">${['JazzCash', 'Easypaisa', 'Raast', 'SadaPay', 'NayaPay', 'Bank'].map((x) => `<option>${x}</option>`).join('')}</select></td><td><input name="a_title" maxlength="50" placeholder="Account title" required></td><td><input name="a_number" maxlength="40" placeholder="0300 1234567 or IBAN" required></td><td><div class="a-qr"><input type="file" accept="image/*" data-qr="${id}" aria-label="QR image"></div></td><td><button type="button" class="a-icon" data-rmrow aria-label="Remove">✕</button></td></tr>`;
      el.querySelector('[data-accts] tbody')!.append(...tmp.children);
    } else if (kind === 'coupon') {
      tmp.innerHTML = `<tr><td><input name="c_code" maxlength="24" placeholder="CODE" style="text-transform:uppercase"></td><td><select name="c_kind"><option value="percent">% off</option><option value="fixed">${esc(ctx.cfg.currency)} off</option></select></td><td><input name="c_value" type="number" min="0" value="10"></td><td><input name="c_min" type="number" min="0" value="0"></td><td><input name="c_cap" type="number" min="0" value="0"></td><td><input name="c_from" type="date"></td><td><input name="c_to" type="date"></td><td><input name="c_max" type="number" min="0" value="0"></td><td class="num">0<input type="hidden" name="c_used" value="0"></td><td><select name="c_active"><option value="1">On</option><option value="">Off</option></select></td><td><button type="button" class="a-icon" data-rmrow aria-label="Remove">✕</button></td></tr>`;
      el.querySelector('[data-coupons] tbody')!.append(...tmp.children);
    }
  }

  paint();
  paintStaff();
  void money;
}

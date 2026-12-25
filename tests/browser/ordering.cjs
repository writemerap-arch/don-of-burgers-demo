/**
 * Ordering checks in a real browser, on a phone and a desktop screen (demo mode).
 *
 *   npm run dev            (in one terminal)
 *   node tests/browser/ordering.cjs [http://localhost:5173/]
 *
 * Needs Playwright (npm i -g playwright). Works against the live site too: demo orders stay in this browser.
 */
const { chromium } = require('playwright');
const URL_ = process.argv[2] || 'http://127.0.0.1:5173/';
const only = process.argv[3];
const NS = 'dob:randys:';

const checks = {};
const check = (name, fn) => (checks[name] = fn);
const wait = (p, ms) => p.waitForTimeout(ms);
const txt = async (l) => ((await l.textContent()) ?? '').replace(/\s+/g, ' ').trim();
const assert = (ok, why) => {
  if (!ok) throw new Error(why);
};

async function open(ctx, hash = '') {
  const p = await ctx.newPage();
  p.errs = [];
  p.on('pageerror', (e) => p.errs.push(e.message));
  await p.goto(URL_ + hash);
  await p.waitForFunction(() => !document.body.classList.contains('is-loading'), null, { timeout: 60000 });
  return p;
}
/** put lines in the saved cart, then load the page */
async function withCart(ctx, lines, extra = {}) {
  const p = await open(ctx);
  await p.evaluate(
    ([k, lines, extra]) => localStorage.setItem(k, JSON.stringify({ lines: lines.map((l, i) => ({ key: `${l.itemId}|${i}`, qty: 1, opts: {}, ...l })), type: 'delivery', zoneId: 'model-town', payment: 'cod', details: { name: '', phone: '', address: '', landmark: '', note: '' }, ...extra })),
    [NS + 'cart', lines, extra],
  );
  await p.reload();
  await p.waitForFunction(() => !document.body.classList.contains('is-loading'), null, { timeout: 60000 });
  return p;
}
const ME = { name: 'Ahmed', phone: '0300 1234567', address: 'House 12, Street 4', landmark: '', note: '' };
const openCart = async (p) => {
  await p.locator('.obar__btn').click();
  await p.locator('.drawer[open]').waitFor();
  await wait(p, 350);
};
const toCheckout = async (p) => {
  await openCart(p);
  await p.locator('.drawer__foot [data-step="checkout"]').click();
  await p.locator('[data-checkout]').waitFor();
};
const orders = (p) => p.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '[]'), NS + 'orders');
const status = async (p, id, action) =>
  p.evaluate(
    async ([k, id, status]) => {
      const all = JSON.parse(localStorage.getItem(k));
      const o = all.find((x) => x.id === id);
      o.status = status;
      o.updatedAt = new Date().toISOString();
      o.events.push({ at: o.updatedAt, by: 'Test', status });
      localStorage.setItem(k, JSON.stringify(all));
      new BroadcastChannel(k.replace('orders', 'bus')).postMessage({ order: id });
    },
    [NS + 'orders', id, action],
  );

check('sheet: a ticked extra can be unticked', async (ctx) => {
  const p = await open(ctx);
  await p.locator('.card [data-add="the-godfather"]').first().click();
  await p.locator('.sheet[open]').waitFor();
  await p.click('[data-pick="patties:beef"]');
  assert((await txt(p.locator('[data-sheet-add]'))).includes('1,149'), 'patty not added: ' + (await txt(p.locator('[data-sheet-add]'))));
  await p.click('[data-pick="patties:beef"]');
  assert((await txt(p.locator('[data-sheet-add]'))).includes('850'), 'still charged after unticking: ' + (await txt(p.locator('[data-sheet-add]'))));
});

check('cart: changing a quantity keeps your place in the list', async (ctx) => {
  const ids = ['the-godfather', 'don-of-zingoo', 'the-django', 'smokey-brando', 'don-montana', 'don-carlo', 'juicy-joe', 'premium-zingoo', 'chota-don'];
  const p = await withCart(ctx, ids.map((itemId) => ({ itemId })));
  await openCart(p);
  const b = p.locator('.drawer__body');
  await p.locator('[data-lq][data-d="1"]').nth(6).scrollIntoViewIfNeeded();
  const was = await b.evaluate((e) => e.scrollTop);
  await p.locator('[data-lq][data-d="1"]').nth(6).click();
  await wait(p, 200);
  const top = await b.evaluate((e) => e.scrollTop);
  assert(was > 80 && Math.abs(top - was) < 60, `jumped from ${was} to ${top}`);
});

check('checkout: typed details survive a refresh', async (ctx) => {
  const p = await withCart(ctx, [{ itemId: 'the-godfather' }]);
  await toCheckout(p);
  await p.fill('input[name=name]', 'Sara');
  await p.fill('input[name=phone]', '0321 7654321');
  await p.reload();
  await p.waitForFunction(() => !document.body.classList.contains('is-loading'));
  await toCheckout(p);
  assert((await p.inputValue('input[name=name]')) === 'Sara' && (await p.inputValue('input[name=phone]')) === '0321 7654321', 'name or phone lost');
});

check('checkout: applying a promo keeps your place and says what you save', async (ctx) => {
  const p = await withCart(ctx, [{ itemId: 'the-godfather', qty: 3 }], { details: ME });
  await toCheckout(p);
  const s = p.locator('.promobox:not([open]) summary');
  if (await s.count()) await s.click();
  await p.fill('input[name=coupon]', 'randy10');
  const b = p.locator('.drawer__body');
  await b.evaluate((e) => (e.scrollTop = 9999));
  const before = await b.evaluate((e) => e.scrollTop);
  await p.click('[data-apply]');
  await p.locator('.promo__msg').waitFor();
  assert((await txt(p.locator('.promo__msg'))).includes('255'), await txt(p.locator('.promo__msg')));
  const after = await b.evaluate((e) => e.scrollTop);
  assert(before < 80 || after > before * 0.6, `jumped from ${before} to ${after}`);
});

check('checkout: Enter places the order', async (ctx) => {
  const p = await withCart(ctx, [{ itemId: 'the-godfather' }], { details: ME });
  await toCheckout(p);
  await p.locator('input[name=name]').press('Enter');
  await p.locator('.track__status').waitFor({ timeout: 4000 });
  assert((await orders(p)).length === 1, 'no order');
});

check('checkout: Enter in the promo box applies the code, not the order', async (ctx) => {
  const p = await withCart(ctx, [{ itemId: 'the-godfather', qty: 3 }], { details: ME });
  await toCheckout(p);
  const s = p.locator('.promobox:not([open]) summary');
  if (await s.count()) await s.click();
  await p.fill('input[name=coupon]', 'RANDY10');
  await p.locator('input[name=coupon]').press('Enter');
  await wait(p, 900);
  assert((await orders(p)).length === 0, 'the order was placed');
  assert(await p.locator('.promo__msg').count(), 'the code was not applied');
});

check('checkout: a double tap places one order', async (ctx) => {
  const p = await withCart(ctx, [{ itemId: 'the-godfather' }], { details: ME });
  await toCheckout(p);
  await p.evaluate(() => {
    const b = document.querySelector('[data-place]');
    b.click();
    b.click();
    document.querySelector('[data-checkout]')?.requestSubmit?.();
  });
  await wait(p, 1200);
  assert((await orders(p)).length === 1, `${(await orders(p)).length} orders`);
});

check('checkout: a price changed meanwhile is shown before ordering', async (ctx) => {
  const p = await withCart(ctx, [{ itemId: 'the-godfather' }], { details: ME });
  await toCheckout(p);
  // the owner raises the price in the admin, in another tab
  const a = await ctx.newPage();
  await a.goto(URL_ + 'admin/#/menu');
  await a.fill('input[name=password]', '1234');
  await a.click('button.a-btn--brand');
  await a.locator('[data-price="the-godfather"]').fill('990');
  await a.locator('[data-price="the-godfather"]').press('Tab');
  await wait(a, 500);
  await p.bringToFront();
  await p.click('[data-place]');
  await wait(p, 1200);
  const os = await orders(p);
  assert(os.length === 0, `charged ${os[0]?.pricing.total} without warning`);
  assert((await txt(p.locator('.hint--warn'))).includes('new total'), 'no explanation');
  await p.click('[data-place]');
  await p.locator('.track__status').waitFor({ timeout: 4000 });
  assert((await orders(p))[0].pricing.total === 1140, 'wrong total ' + (await orders(p))[0].pricing.total);
});

check('tracking: status keeps updating after closing the order', async (ctx) => {
  const p = await withCart(ctx, [{ itemId: 'the-godfather' }], { details: ME });
  await toCheckout(p);
  await p.click('[data-place]');
  await p.locator('.track__status').waitFor();
  await p.locator('.drawer [data-close]').first().click();
  await wait(p, 400);
  const o = (await orders(p))[0];
  const kitchen = await ctx.newPage();
  await kitchen.goto(URL_ + 'admin/');
  await status(kitchen, o.id, 'out');
  await wait(p, 1500);
  const bar = await txt(p.locator('[data-obar]'));
  assert(/on (the|its) way/i.test(bar), 'bar still says: ' + bar);
});

check('tracking: with two orders open, both are followed', async (ctx) => {
  const p = await withCart(ctx, [{ itemId: 'the-godfather' }], { details: ME });
  await toCheckout(p);
  await p.click('[data-place]');
  await p.locator('.track__status').waitFor();
  await p.locator('.drawer [data-close]').first().click();
  await wait(p, 500);
  for (const id of ['chicken-wings', 'chicken-nuggets', 'regular-fries']) await p.locator(`[data-add="${id}"]`).first().click();
  await wait(p, 400);
  await toCheckout(p);
  await p.click('[data-place]');
  await wait(p, 900);
  await p.locator('.drawer [data-close]').first().click();
  await wait(p, 400);
  const [second, first] = await orders(p);
  const kitchen = await ctx.newPage();
  await kitchen.goto(URL_ + 'admin/');
  await status(kitchen, first.id, 'preparing');
  await wait(p, 1200);
  assert((await p.locator('.toast').allTextContents()).join(' ').includes(`#${first.no}`), 'no news about the first order');
  await status(kitchen, second.id, 'cancelled');
  await wait(p, 1200);
  assert(!(await p.locator('[data-obar]').isHidden()), 'first order dropped from the bar');
});

check('two tabs share one cart', async (ctx) => {
  const p = await open(ctx);
  const q = await open(ctx);
  await p.locator('[data-add="regular-fries"]').first().click();
  await wait(q, 500);
  await q.locator('[data-add="chicken-wings"]').first().click();
  await wait(p, 500);
  const n = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)).lines.length, NS + 'cart');
  assert(n === 2, `${n} item(s) left: one tab wiped the other`);
});

check('messages never cover the checkout button', async (ctx) => {
  const p = await withCart(ctx, [{ itemId: 'the-godfather' }, { itemId: 'chota-don' }]);
  await openCart(p);
  await p.locator('[data-lq][data-d="-1"]').first().click(); // removes it: shows Undo
  await p.locator('.toast').first().waitFor();
  await wait(p, 500);
  const [t, b] = await p.evaluate(() => ['.toast', '.drawer__foot .btn'].map((s) => document.querySelector(s).getBoundingClientRect().toJSON()));
  assert(t.bottom <= b.top || t.top >= b.bottom || t.right <= b.left || t.left >= b.right, 'the message sits on the button');
});

check('the same delivery time everywhere', async (ctx) => {
  const p = await withCart(ctx, [{ itemId: 'the-godfather' }], { zoneId: '' });
  const mins = (s) => (s.match(/(\d+)\D+(\d+) min/) ?? []).slice(1).join('-');
  const chip = mins(await txt(p.locator('.openchip')));
  await openCart(p);
  const opt = mins(await txt(p.locator('[data-zone] option[value]:not([value=""])').first()));
  assert(chip && chip === opt, `header says ${chip}, cart says ${opt}`);
});

check('phone number typed as +92 0300… is accepted', async (ctx) => {
  const p = await withCart(ctx, [{ itemId: 'the-godfather' }], { details: { ...ME, phone: '+92 0300 1234567' } });
  await toCheckout(p);
  await p.click('[data-place]');
  await p.locator('.track__status').waitFor({ timeout: 4000 });
  assert((await orders(p))[0].customer.phone === '03001234567', 'saved wrong');
});

check('no area chosen: the cart takes you to the area box', async (ctx) => {
  const ids = ['the-godfather', 'don-of-zingoo', 'the-django', 'smokey-brando', 'don-montana', 'don-carlo'];
  const p = await withCart(ctx, ids.map((itemId) => ({ itemId })), { zoneId: '' });
  await openCart(p);
  await p.locator('.drawer__body').evaluate((e) => (e.scrollTop = 9999));
  await p.locator('.drawer__foot [data-step="checkout"]').click();
  await wait(p, 400);
  const r = await p.locator('[data-zone]').evaluate((e) => [e.getBoundingClientRect().top, innerHeight, document.activeElement === e]);
  assert(r[0] > 0 && r[0] < r[1], 'the area box is off screen');
});

check('order again says what is not available', async (ctx) => {
  const p = await withCart(ctx, [{ itemId: 'the-godfather' }, { itemId: 'chota-don' }], { details: ME });
  await toCheckout(p);
  await p.click('[data-place]');
  await p.locator('.track__status').waitFor();
  const o = (await orders(p))[0];
  await status(p, o.id, 'delivered');
  const a = await ctx.newPage();
  await a.goto(URL_ + 'admin/#/menu');
  await a.fill('input[name=password]', '1234');
  await a.click('button.a-btn--brand');
  await a.locator('[data-soldout="chota-don"]').check({ force: true });
  await wait(a, 400);
  await p.goto(URL_ + `#order=${o.id}.${o.token}`);
  await p.reload();
  await p.waitForFunction(() => !document.body.classList.contains('is-loading'));
  await p.locator('[data-again]').click();
  await wait(p, 500);
  assert((await p.locator('.toast').allTextContents()).join(' ').includes('Little Randy'), 'Little Randy silently left out');
});

check('wallet: a status update never wipes a half-typed transaction ID', async (ctx) => {
  const p = await withCart(ctx, [{ itemId: 'the-godfather' }], { details: ME, payment: 'wallet' });
  await toCheckout(p);
  await p.click('[data-place]');
  await p.locator('[data-claim]').waitFor();
  await p.fill('[data-claim] input[name=tid]', 'TID1234');
  await p.locator('.track__status, .drawer__head').first().click();
  const o = (await orders(p))[0];
  await status(p, o.id, 'awaiting_payment');
  await wait(p, 800);
  assert((await p.inputValue('[data-claim] input[name=tid]')) === 'TID1234', 'wiped');
  await p.click('[data-claim] button:not([type=button])');
  await wait(p, 800);
  assert((await orders(p))[0].payment.status === 'claimed', 'claim not sent');
});

(async () => {
  const b = await chromium.launch();
  const jobs = [];
  for (const [size, viewport] of [['phone', { width: 390, height: 780 }], ['desktop', { width: 1366, height: 768 }]])
    for (const [name, fn] of Object.entries(checks)) if (!only || name.includes(only)) jobs.push({ size, viewport, name, fn });
  let bad = 0;
  const run = async () => {
    for (let j; (j = jobs.shift()); ) {
      const ctx = await b.newContext({ viewport: j.viewport, reducedMotion: 'reduce' });
      ctx.setDefaultTimeout(9000);
      let res = 'ok  ';
      let why = '';
      try {
        await j.fn(ctx);
        const errs = ctx.pages().flatMap((p) => p.errs ?? []);
        assert(!errs.length, 'page error: ' + errs[0]);
      } catch (e) {
        res = 'FAIL';
        why = ' → ' + e.message.split('\n')[0];
        bad++;
      }
      console.log(res, j.size.padEnd(7), j.name + why);
      await ctx.close();
    }
  };
  await Promise.all([run(), run(), run()]);
  await b.close();
  console.log(bad ? `${bad} failed` : 'all passed');
  process.exit(bad ? 1 : 0);
})();

/**
 * The live site end to end, on a fresh server from tests/hostinger-stack.sh: setup page, owner, a customer on
 * another device, kitchen login, wallet payment with a screenshot, menu changes, a dropped connection.
 *   node tests/browser/live.cjs http://127.0.0.1:8081/ db-mariadb CODE [screenshot folder]
 */
const { chromium } = require('playwright');
const [, , SITE, DBHOST, CODE, SHOTS] = process.argv;
const txt = async (l) => ((await l.textContent()) ?? '').replace(/\s+/g, ' ').trim();
let bad = 0;
const ok = (n, c, more = '') => (c || bad++, console.log(c ? 'ok  ' : 'FAIL', n, c ? '' : `→ ${more}`));

(async () => {
  const b = await chromium.launch();
  const errs = [];
  const device = async (viewport, extra = {}) => {
    const ctx = await b.newContext({ viewport, reducedMotion: 'reduce', ...extra });
    ctx.setDefaultTimeout(12000);
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    p.on('response', (r) => r.status() >= 500 && errs.push(r.status() + ' ' + r.url()));
    return p;
  };
  const ready = (p) => p.waitForFunction(() => !document.body.classList.contains('is-loading'), null, { timeout: 40000 });
  const shot = (p, n) => SHOTS && p.screenshot({ path: `${SHOTS}/live-${n}.png` });
  const phone = await device({ width: 390, height: 800 });
  const office = await device({ width: 1366, height: 800 });

  /* before setup the website still works, it just can't take orders */
  await phone.goto(SITE);
  await ready(phone);
  ok('website shows before setup', (await phone.locator('.card').count()) === 9);

  /* setup, as the owner */
  await office.goto(SITE + 'api/setup.php');
  await shot(office, '1-setup');
  for (const [k, v] of Object.entries({ code: CODE, db_name: 'u1_orders', db_user: 'u1_shop', db_pass: 'p@ss "w$rd', db_host: DBHOST, name: 'Bilal', email: 'owner@example.com', password: 'correct horse', password2: 'correct horse' })) await office.fill(`[name=${k}]`, v);
  await office.click('button');
  ok('setup finishes', (await txt(office.locator('h1'))) === 'All set', await txt(office.locator('main')));
  await office.click('.go');
  await office.fill('[name=email]', 'owner@example.com');
  await office.fill('[name=password]', 'correct horse');
  await office.click('button.a-btn--brand');
  await office.locator('.a-board').waitFor();
  ok('owner signs in, no demo notice', (await office.locator('.a-demo').count()) === 0);

  /* open around the clock for the test, then add a wallet account with a QR picture */
  await office.goto(SITE + 'admin/#/settings');
  ok('real orders follow opening hours to begin with', await office.locator('[name=useHours]').isChecked());
  ok('no made-up wallet numbers, riders or promo codes', !(await office.content()).includes('0000 0000000') && (await office.inputValue('[name=riders]')) === '' && (await office.locator('[data-coupons] tbody tr').count()) === 0);
  await office.locator('[name=useHours]').uncheck();
  await office.locator('[data-form=orders] .a-btn--brand').click();
  await office.locator('.a-toast').first().waitFor();
  await office.locator('[name=wallet]').check();
  if (!(await office.locator('[data-accts] tbody tr').count())) await office.click('[data-add=acct]');
  await office.fill('[name=a_title]', 'Bilal Ahmed');
  await office.fill('[name=a_number]', '0301 2345678');
  await office.setInputFiles('[data-accts] input[type=file]', 'clients/don-of-burgers/assets/photos/juicy-joe.jpg');
  await office.locator('[data-accts] .a-qr img').waitFor();
  await office.locator('[data-form=payments] .a-btn--brand').click();
  await office.waitForTimeout(700);
  await office.fill('[name=riders]', 'Ali\nUsman');
  await office.locator('[data-form=riders] .a-btn--brand').click();
  await office.waitForTimeout(500);

  /* staff logins from the admin */
  await office.click('[data-staff-edit=""]');
  await office.fill('dialog[open] [name=name]', 'Cook');
  await office.fill('dialog[open] [name=email]', 'cook@example.com');
  await office.fill('dialog[open] [name=password]', 'kitchen pass');
  await office.click('dialog[open] button[value=ok]');
  await office.locator('[data-staff] tr:has-text("Cook")').waitFor();
  ok('owner adds a kitchen login', (await office.locator('[data-staff] tbody tr').count()) === 2);
  await office.locator('#s-staff-logins').scrollIntoViewIfNeeded();
  await shot(office, '2-staff');

  /* menu: new price, new photo, sold out */
  await office.goto(SITE + 'admin/#/menu');
  await office.locator('[data-price="the-godfather"]').fill('900');
  await office.locator('[data-price="the-godfather"]').press('Tab');
  await office.waitForTimeout(500);
  await office.click('[data-edit="juicy-joe"]');
  await office.setInputFiles('dialog[open] [data-file]', 'clients/don-of-burgers/assets/photos/juicy-joe.jpg');
  await office.locator('dialog[open] [data-upmsg]:has-text("ready")').waitFor();
  await office.click('dialog[open] button[value=ok]');
  await office.waitForTimeout(600);
  await office.locator('[data-soldout="don-carlo"]').check({ force: true });
  await office.waitForTimeout(500);
  await office.goto(SITE + 'admin/#/orders');
  await office.locator('.a-board').waitFor();

  /* a customer on their own phone */
  await phone.reload();
  await ready(phone);
  ok('phone sees the new price', (await txt(phone.locator('.card[data-id="the-godfather"] .stamp'))).includes('900'));
  ok('phone sees it sold out', (await txt(phone.locator('.card[data-id="don-carlo"]'))).includes('Sold out'));
  const src = await phone.locator('.card[data-id="juicy-joe"] img').getAttribute('src');
  ok('phone sees the uploaded photo, not the film', src.includes('/api/uploads/menu/') && (await phone.locator('.card[data-id="juicy-joe"] video').count()) === 0 && (await phone.request.get(src)).ok(), src);
  ok('other burgers keep their pictures and films', (await phone.locator('.card video').count()) === 8 && (await phone.locator('.card[data-id="the-django"] img').evaluate((i) => (i.loading = 'eager', i.decode().then(() => true, () => false)))));
  const buy = async (pay) => {
    await phone.locator('.card [data-add="the-godfather"]').first().click();
    await phone.click('[data-pick="patties:beef"]');
    await phone.click('[data-sheet-add]');
    await phone.waitForTimeout(400);
    await phone.click('.obar__btn');
    await phone.selectOption('[data-zone]', 'model-town');
    await phone.click('.drawer__foot [data-step="checkout"]');
    await phone.fill('input[name=name]', 'Sara');
    await phone.fill('input[name=phone]', '0321 7654321');
    await phone.fill('textarea[name=address]', 'House 12, Street 4');
    await phone.locator(`input[name=pay][value=${pay}]`).check({ force: true });
    await phone.click('[data-place]');
    await phone.locator('.track__status').waitFor();
  };
  const track = () => txt(phone.locator('.drawer__panel'));
  await buy('cod');
  ok('cash order placed, priced by the server', (await track()).includes('1,349'), await track());
  await office.locator('.a-ocard').waitFor({ timeout: 9000 });
  ok('it appears on the restaurant’s computer by itself', (await txt(office.locator('.a-ocard').first())).includes('Sara'));
  await shot(office, '3-board');
  await office.click('.a-ocard [data-act=accept]');
  await office.click('dialog[open] button[value=ok]');
  await phone.locator('.track__status:has-text("Preparing")').waitFor({ timeout: 12000 });
  ok('the customer’s phone updates by itself', true);
  await shot(phone, '4-track');

  /* the kitchen tablet: board only */
  const tablet = await device({ width: 820, height: 1100 });
  await tablet.goto(SITE + 'admin/');
  await tablet.fill('[name=email]', 'cook@example.com');
  await tablet.fill('[name=password]', 'kitchen pass');
  await tablet.click('button.a-btn--brand');
  await tablet.locator('.a-ocard').first().waitFor({ state: 'attached' }); // a portrait tablet shows one column at a time
  ok('kitchen sees the board and nothing else', (await txt(tablet.locator('.a-nav'))).replace(/[^A-Za-z]/g, '') === 'OrdersWebsite', await txt(tablet.locator('.a-nav')));
  const tab = tablet.locator('[data-col=preparing]');
  if (await tab.isVisible()) await tab.click();
  await tablet.locator('.a-ocard [data-act=ready]:visible').click();
  await office.locator('[data-colbox=ready] .a-ocard').waitFor({ timeout: 9000 });
  ok('kitchen marks it ready, the office sees it', true);
  await office.click('[data-colbox=ready] [data-act=dispatch]');
  await office.click('dialog[open] button[value=ok]');
  await office.locator('[data-colbox=out] [data-act=delivered]').click();
  await office.click('dialog[open] button[value=ok]');
  await phone.locator('.track__status:has-text("Delivered")').waitFor({ timeout: 14000 });
  ok('sent out, delivered, cash recorded', true);

  /* wallet order with a screenshot */
  await phone.locator('.drawer [data-close]').first().click();
  await phone.waitForTimeout(400);
  await buy('wallet');
  ok('customer sees the real account', (await track()).includes('0301 2345678'));
  await phone.fill('[data-claim] [name=tid]', 'TID778899');
  await phone.setInputFiles('[data-claim] [name=proof]', 'clients/don-of-burgers/assets/photos/don-montana.jpg');
  await phone.click('[data-claim] button:not([type=button])');
  await phone.locator('.track__status:has-text("Checking payment")').waitFor();
  await office.locator('[data-colbox=pay] [data-act=open]').click({ timeout: 12000 });
  const proof = office.locator('.a-proof');
  await proof.waitFor();
  ok('office sees the payment screenshot', await proof.evaluate((i) => i.decode().then(() => i.naturalWidth > 50, () => false)));
  await shot(office, '5-proof');
  await office.click('[data-verify]');
  await phone.locator('.track__status:has-text("Received")').waitFor({ timeout: 12000 });
  ok('verified: the order goes to the kitchen', true);
  await office.locator('.a-drawer [data-x]').click();

  /* the order answer gets lost on a bad connection */
  await phone.locator('.drawer [data-close]').first().click();
  await phone.waitForTimeout(400);
  let cut = true;
  await phone.route('**/api/index.php?a=place', async (r) => {
    const res = await r.fetch();
    if (cut) return (cut = false), r.abort();
    return r.fulfill({ response: res });
  });
  await phone.locator('[data-add="chicken-wings"]').first().click();
  await phone.locator('[data-add="chicken-nuggets"]').first().click();
  await phone.click('.obar__btn');
  await phone.click('.drawer__foot [data-step="checkout"]');
  await phone.locator('input[name=pay][value=cod]').check({ force: true });
  await phone.click('[data-place]');
  await phone.locator('.hint--warn').waitFor();
  await phone.click('[data-place]');
  await phone.locator('.track__status').waitFor();
  await office.waitForTimeout(5500);
  ok('answer lost, customer tries again: still one order', (await office.locator('.a-ocard:has-text("Chicken Wings")').count()) === 1, await office.locator('.a-ocard:has-text("Chicken Wings")').count());

  /* the restaurant's internet drops */
  await office.context().setOffline(true);
  await office.locator('.a-lost').waitFor({ timeout: 20000 });
  ok('a dropped connection is announced', true);
  await shot(office, '6-lost');
  await office.context().setOffline(false);
  await office.locator('.a-lost').waitFor({ state: 'hidden', timeout: 15000 });
  ok('and clears when it’s back', true);

  /* removing a login */
  await office.goto(SITE + 'admin/#/settings');
  await office.locator('[data-staff] tr:has-text("Cook") button').click();
  await office.click('dialog[open] button[value=delete]');
  await office.locator('dialog[open] button[value=ok]').last().click();
  await tablet.locator('[name=email]').waitFor({ timeout: 15000 });
  ok('removed staff are signed out on their own device', true);
  await office.goto(SITE + 'admin/#/reports');
  await office.waitForTimeout(800);
  ok('reports count the delivered order', (await txt(office.locator('.a-tiles'))).includes('PKR 1,349'), await txt(office.locator('.a-tiles')));
  ok('no page or server errors', !errs.length, errs.slice(0, 3).join(' | '));
  await b.close();
  console.log(bad ? `${bad} failed` : 'all passed');
  process.exit(bad ? 1 : 0);
})().catch((e) => (console.error('CRASH', e.message.split('\n').slice(0, 4).join(' ')), process.exit(1)));

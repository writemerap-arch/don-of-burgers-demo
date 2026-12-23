/**
 * Attacks and checks the live server (server/api) over HTTP, on a fresh site from tests/hostinger-stack.sh.
 *   node tests/api.cjs http://127.0.0.1:8081 db-mariadb CODE
 */
const [, , SITE, DBHOST, CODE] = process.argv;
const API = `${SITE}/api/index.php`;
let bad = 0;
const ok = (name, cond, more = '') => {
  if (!cond) bad++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : `→ ${more}`);
};
/** one browser: keeps its cookie */
function client() {
  let cookie = '';
  const c = async (a, { get = {}, body, form, headers = {} } = {}) => {
    const post = body !== undefined || form;
    const r = await fetch(`${API}?${new URLSearchParams({ a, ...get })}`, {
      method: post ? 'POST' : 'GET',
      headers: { ...(cookie ? { cookie } : {}), ...(post ? { 'X-Shop': '1' } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: form ?? (body !== undefined ? JSON.stringify(body) : undefined),
    });
    const set = r.headers.get('set-cookie');
    if (set) (cookie = set.split(';')[0]), (c.setCookie = set);
    const t = await r.text();
    let v = t;
    try { v = JSON.parse(t); } catch {}
    return { status: r.status, v, type: r.headers.get('content-type') };
  };
  return c;
}
const catalog = {
  categories: [{ id: 'b', name: 'Burgers', items: [{ id: 'g', name: 'The Godfather', price: 850, groups: ['p'] }, { id: 'x', name: 'Gone', price: 10, soldOut: true }] }],
  groups: [{ id: 'p', name: 'Extra patty', min: 0, max: 3, options: [{ id: 'beef', name: 'Beef', price: 299, max: 3 }] }],
};
const store = { status: 'open', useHours: false, timezone: 'Asia/Karachi', hours: [], orderTypes: { delivery: true, pickup: true }, prepMins: 20, busyExtraMins: 15, zones: [{ id: 'z', name: 'Near', fee: 100, minOrder: 500, etaMins: 15 }], freeDeliveryOver: 3000, tax: { label: 'GST', rate: 0, inclusive: true }, payments: { cod: true, wallet: true, accounts: [{ id: 'a', provider: 'JazzCash', title: 'T', number: '0300' }], walletTimeoutMins: 30 }, phone: '', tel: '', whatsapp: '' };
const priv = { blockedPhones: ['0300 0000009'], coupons: [{ code: 'TWO', kind: 'fixed', value: 50, minSubtotal: 0, cap: 0, active: true, maxUses: 2, used: 0 }], riders: ['Ali'] };
const req = (phone, over = {}) => ({ type: 'pickup', customer: { name: 'Sara', phone }, lines: [{ key: 'k', itemId: 'g', qty: 2, opts: { 'p:beef': 1 } }], payment: 'cod', ...over });
const key = () => crypto.randomUUID();
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

(async () => {
  const anon = client();
  /* --- before setup --- */
  ok('before setup: says it needs setting up', (await anon('shop')).v.error?.includes('setup'), JSON.stringify((await anon('shop')).v));
  const setup = (f) => fetch(`${SITE}/api/setup.php`, { method: 'POST', body: new URLSearchParams({ code: CODE, db_name: 'u1_orders', db_user: 'u1_shop', db_pass: 'p@ss "w$rd', db_host: DBHOST, name: 'Boss', email: 'Boss@Example.com', password: 'correct horse', password2: 'correct horse', ...f }) }).then((r) => r.text());
  ok('setup: wrong code refused', (await setup({ code: 'NOPE' })).includes('isn’t right'));
  ok('setup: wrong database password explained', (await setup({ db_pass: 'x' })).includes('check the database name'));
  ok('setup: short password refused', (await setup({ password: 'short', password2: 'short' })).includes('8 characters'));
  ok('setup: works', (await setup({})).includes('All set'));
  ok('setup: locked afterwards', (await setup({ email: 'thief@example.com' })).includes('locked'));

  /* --- files that must not be readable --- */
  for (const f of ['api/config.php', 'api/setup-code.php', 'api/lib/db.php', 'api/lib/rules.php', 'api/private/', 'api/uploads/', 'api/.htaccess', '.htaccess'])
    ok(`not readable: ${f}`, [403, 404].includes((await fetch(`${SITE}/${f}`)).status), (await fetch(`${SITE}/${f}`)).status);

  /* --- logins --- */
  ok('login: wrong password', (await anon('login', { body: { email: 'boss@example.com', password: 'nope' } })).v.error === 'Wrong email or password.');
  ok('login: unknown email says the same', (await anon('login', { body: { email: 'who@example.com', password: 'nope' } })).v.error === 'Wrong email or password.');
  const boss = client();
  ok('login: owner', (await boss('login', { body: { email: ' BOSS@example.com ', password: 'correct horse' } })).v.role === 'owner');
  ok('login: cookie is HttpOnly and SameSite', /HttpOnly/i.test(boss.setCookie) && /SameSite=Lax/i.test(boss.setCookie), boss.setCookie);
  for (const a of ['admin', 'orders', 'staff', 'proof']) ok(`visitor can't open: ${a}`, (await anon(a)).status === 401, (await anon(a)).status);
  for (const a of ['save', 'act', 'upload', 'staff_save', 'staff_delete']) ok(`visitor can't do: ${a}`, (await anon(a, { body: { key: 'store', value: {} } })).status === 401);
  ok('another website can’t post as staff', (await boss('save', { body: { key: 'store', value: store }, headers: { 'X-Shop': '' } })).status === 403);

  /* --- publishing --- */
  ok('order before the menu is published', (await anon('place', { body: { req: req('03001234567') } })).v.errors?.[0].includes('set up'));
  for (const [k, value] of Object.entries({ catalog, content: { announcement: '', banners: [], upsell: [], empty: {} }, store, priv })) ok(`save ${k}`, (await boss('save', { body: { key: k, value } })).v === true);
  const shop = (await anon('shop')).v;
  ok('visitors get menu, posters, settings', shop.catalog.categories.length === 1 && shop.store.status === 'open' && JSON.stringify(shop.content.empty) === '{}');
  ok('visitors never get promo codes or blocked numbers', !JSON.stringify(shop).includes('TWO') && !('priv' in shop));
  ok('a broken price is refused', (await boss('save', { body: { key: 'catalog', value: { categories: [{ items: [{ id: 'g', name: 'G', price: 'free' }] }], groups: [] } } })).status === 400);

  /* --- orders --- */
  const cheat = req('0300 1111111');
  Object.assign(cheat.lines[0], { price: 1, unit: 1, total: 1 });
  cheat.pricing = { total: 1 };
  const o = (await anon('place', { body: { req: cheat, key: key() } })).v.order;
  ok('the server sets the price, not the browser', o?.pricing.total === 2298, JSON.stringify(o?.pricing));
  ok('numbers start at 1001', o.no === 1001, o.no);
  const k1 = key();
  const same = await Promise.all([1, 2, 3].map(() => anon('place', { body: { req: req('0300 2222222'), key: k1 } })));
  ok('the same order sent three times at once is one order', new Set(same.map((r) => r.v.order?.id)).size === 1, JSON.stringify(same.map((r) => r.v.order?.id ?? r.v)));
  ok('sold-out item refused', (await anon('place', { body: { req: req('03003333333', { lines: [{ key: 'k', itemId: 'x', qty: 1, opts: {} }] }) } })).v.errors[0].includes('sold out'));
  ok('blocked number refused', (await anon('place', { body: { req: req('+92 300 0000009') } })).v.errors[0].includes('call us'));
  const burst = await Promise.all(Array.from({ length: 6 }, () => anon('place', { body: { req: req('0300 4444444'), key: key() } })));
  ok('at most 3 orders per number, even all at once', burst.filter((r) => r.v.ok).length === 3, burst.filter((r) => r.v.ok).length);
  const uses = await Promise.all(['5', '6', '7', '8'].map((n) => anon('place', { body: { req: req('0300555555' + n, { coupon: 'two' }), key: key() } })));
  ok('a 2-use promo code works exactly twice, even all at once', uses.filter((r) => r.v.ok).length === 2, JSON.stringify(uses.map((r) => r.v.errors ?? 'ok')));
  const nos = [...burst, ...uses].filter((r) => r.v.ok).map((r) => r.v.order.no);
  ok('every order has its own number', new Set(nos).size === nos.length);
  ok('owner saving promo codes from an old page keeps the count', ((await boss('save', { body: { key: 'priv', value: priv } })).v, (await boss('admin')).v.priv.coupons[0].used === 2));
  ok('used-up code: customers can’t see counts', JSON.stringify((await anon('coupon', { get: { code: 'two' } })).v).includes('"maxUses":1,"used":1'));

  /* --- privacy --- */
  ok('order opens with its token', (await anon('order', { get: { id: o.id, token: o.token } })).v.no === o.no);
  ok('not with a wrong token', (await anon('order', { get: { id: o.id, token: '0'.repeat(32) } })).v === null);
  ok('nor with SQL in it', (await anon('order', { get: { id: `${o.id}' OR '1'='1`, token: o.token } })).v === null);

  /* --- wallet payments --- */
  const w = (await anon('place', { body: { req: req('0300 6666666', { payment: 'wallet', note: "<script>alert(1)</script> O'Brien زیادہ" }), key: key() } })).v.order;
  ok('notes are stored exactly', w.note === "<script>alert(1)</script> O'Brien زیادہ", w.note);
  const claim = (file, name = 'p.png', tid = 'TID123456') => {
    const f = new FormData();
    f.append('id', w.id), f.append('token', w.token), f.append('tid', tid);
    if (file) f.append('proof', new Blob([file], { type: 'image/png' }), name);
    return anon('claim', { form: f });
  };
  ok('claim: bad TID refused', (await claim(null, '', 'x')).v.error?.includes('TID'));
  ok('claim: a PHP file dressed as a picture is refused', (await claim('<?php system($_GET[0]);', 'shell.php')).v.error?.includes('JPG'));
  ok('claim: code hidden inside a real picture is stripped', (await claim(Buffer.concat([png, Buffer.from('<?php echo 1;')]), 'x.php')).v.payment?.status === 'claimed');
  const proof = (await boss('orders', { get: { since: '2020-01-01T00:00:00Z' } })).v.orders.find((x) => x.id === w.id).payment.proof;
  ok('claim: stored under a random picture name', /^proofs\/[a-f0-9]{32}\.(png|jpg|webp)$/.test(proof), proof);
  ok('screenshot can’t be opened directly', [403, 404].includes((await fetch(`${SITE}/api/private/${proof}`)).status));
  ok('visitor can’t open the screenshot', (await anon('proof', { get: { file: proof.slice(7) } })).status === 401);
  const pic = await boss('proof', { get: { file: proof.slice(7) } });
  ok('staff can, and it’s clean', pic.status === 200 && pic.type === 'image/png' && !String(pic.v).includes('<?php'), pic.status + pic.type);
  ok('no reading other files through it', (await boss('proof', { get: { file: '../../config.php' } })).status === 404);

  /* --- staff and roles --- */
  const add = (b) => boss('staff_save', { body: { password: 'kitchen pass', ...b } });
  ok('owner adds kitchen and manager', (await add({ name: 'Cook', email: 'cook@example.com', role: 'kitchen' })).status === 200 && (await add({ name: 'Mo', email: 'mo@example.com', role: 'manager' })).status === 200);
  ok('same email twice refused', (await add({ name: 'Cook2', email: 'COOK@example.com', role: 'kitchen' })).v.error?.includes('already'));
  const cook = client();
  const mo = client();
  await cook('login', { body: { email: 'cook@example.com', password: 'kitchen pass' } });
  await mo('login', { body: { email: 'mo@example.com', password: 'kitchen pass' } });
  const act = (who, id, action) => who('act', { body: { id, action } });
  ok('kitchen can’t verify a payment', (await act(cook, w.id, { kind: 'verify' })).v.error?.includes('role'));
  ok('kitchen can’t cancel', (await act(cook, o.id, { kind: 'cancel', reason: 'x' })).v.error?.includes('role'));
  ok('kitchen can’t change the menu', (await cook('save', { body: { key: 'catalog', value: catalog } })).status === 400);
  ok('kitchen can’t see screenshots or logins', (await cook('proof', { get: { file: proof.slice(7) } })).status === 400 && (await cook('staff')).status === 400);
  ok('manager can’t change private settings or logins', (await mo('save', { body: { key: 'priv', value: priv } })).status === 400 && (await mo('staff_save', { body: { name: 'x', email: 'x@x.com', role: 'owner', password: '12345678' } })).status === 400);
  ok('manager verifies', (await act(mo, w.id, { kind: 'verify' })).v.payment?.by === 'Mo');
  const two = await Promise.all([act(cook, o.id, { kind: 'accept', mins: 20 }), act(mo, o.id, { kind: 'accept', mins: 30 })]);
  ok('two people accept at once: one wins, the other is told', two.filter((r) => r.status === 200).length === 1 && two.some((r) => r.v.error?.includes('already')), JSON.stringify(two.map((r) => r.v.error ?? 'ok')));
  const t0 = (await boss('orders', { get: { changed: String(Date.now()) } })).v.now;
  await act(cook, o.id, { kind: 'ready' });
  ok('live board sees the change', (await boss('orders', { get: { changed: String(t0) } })).v.orders.some((x) => x.id === o.id && x.status === 'ready'));
  ok('customer sees it too', (await anon('order', { get: { id: o.id, token: o.token } })).v.status === 'ready');
  const people = (await boss('staff')).v;
  ok('password hashes never leave the server', !JSON.stringify(people).includes('hash') && people.length === 3);
  ok('owner can’t lock themselves out', (await boss('staff_delete', { body: { id: people[0].id } })).status === 400 && (await boss('staff_save', { body: { ...people[0], role: 'kitchen' } })).status === 400);
  await boss('staff_delete', { body: { id: people.find((p) => p.name === 'Cook').id } });
  ok('removed staff are out at once', (await cook('orders')).status === 401);
  await mo('logout', { body: {} });
  ok('signing out works', (await mo('orders')).status === 401);

  /* --- uploads and guessing --- */
  const up = new FormData();
  up.append('file', new Blob([png], { type: 'image/png' }), 'a.png');
  const file = (await boss('upload', { form: up })).v.file;
  const got = await fetch(`${SITE}/api/uploads/menu/${file}`);
  ok('menu photo is public', got.status === 200 && got.headers.get('content-type') === 'image/png', got.status);
  for (let i = 0; i < 9; i++) await anon('login', { body: { email: 'boss@example.com', password: 'guess' + i } });
  ok('password guessing is stopped', (await anon('login', { body: { email: 'boss@example.com', password: 'correct horse' } })).v.error?.includes('Too many'));
  ok('the signed-in owner is not affected', (await boss('admin')).status === 200);
  ok('nonsense gets a clean answer', (await fetch(`${API}?a=place`, { method: 'POST', headers: { 'X-Shop': '1' }, body: '{oops' })).status === 400 && (await anon('place', { body: { req: 'x' } })).v.ok === false && (await anon('nothing')).status === 404);
  console.log(bad ? `${bad} failed` : 'all passed');
  process.exit(bad ? 1 : 0);
})().catch((e) => (console.error('CRASH', e), process.exit(1)));

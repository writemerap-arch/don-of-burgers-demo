# Online ordering, order management (OMS) and content management (CMS)

This plan is for Don of Burgers, the first client. Everything in it is config-driven, so every
restaurant demo built on this engine gets the same ordering and admin.

---

## 1. What was wrong with the cart

The old tray's maths was right (Σ price × qty), but testing every Add button on a phone and on
a desktop found what made the cart feel wrong:

| # | Problem | Effect |
|---|---|---|
| 1 | On phones the floating order bar sits over the bottom ~70 px of the screen, and nothing reserves room for it | 6 menu rows were covered whenever they scrolled near the bottom. The tap hit the bar, so the item silently wasn't added, and a tap could land on the bar's **Call** button and start a phone call |
| 2 | Extras and sauces could only be added as loose lines ("Cheese Slice PKR 70"), not to a burger | The bill had items that belonged to no burger, and the kitchen had to guess which burger got the extra cheese |
| 3 | "Build it your way" priced its extras from its own list, not from the menu | Two separate price lists that could drift apart |
| 4 | The bill showed only a total: no delivery fee, no minimum order, no tax line | The amount on the phone call never matched the amount on screen |

The new flow (section 4) fixes all four:
- one pricing function prices every screen;
- extras are **options on the burger itself**;
- the builder uses the same options;
- the page reserves room for the order bar;
- the bill shows every line.

---

## 2. Payment, the same model as Naveed Mobiles

The Naveed Mobiles project settled on **"Both COD and wallet QR. Two lifecycles; COD skips the
verification queue."** This plan uses the same model:

| Method | Customer does | Order lifecycle |
|---|---|---|
| **Cash on delivery** (or "Cash at counter" for pickup) | Nothing extra | Goes straight to the kitchen's **New** column |
| **JazzCash / Easypaisa / Raast / bank** (wallet) | Pays the **exact amount** to the number or QR shown, then enters the transaction ID (TID) and optionally uploads a screenshot | Waits in **Payment check**. Staff verify → order goes to **New**. Staff reject (with a reason) → customer sees the reason and can resubmit |

Rules carried over from Naveed Mobiles:
- The **exact amount** is shown with a copy button, so staff can match it on the wallet statement.
- Only owner and manager roles can verify or reject a payment. It's money.
- Every verify and reject records who did it and when.
- An unpaid wallet order is cancelled automatically after 30 minutes, so the kitchen never holds it.

COD is the default because it's how most Pakistani customers order food.

---

## 3. What a burger joint actually needs from an admin

Ordered by how often staff touch it during a dinner rush.

### 3.1 Orders (OMS): the screen that stays open on the counter tablet
- **Live board** with columns:
  - Payment check (wallet only)
  - New
  - Preparing
  - Ready
  - Out for delivery
  - Done today
- **New order alarm:**
  - a chime that repeats until someone opens the order;
  - the tab title flashes "(2) NEW ORDER";
  - a desktop notification if it is allowed.
- **Order card:**
  - order number and type (delivery or pickup);
  - area, item count, total, payment badge;
  - **age timer**: amber after 10 min, red after 20 min in New.
- **Order detail:**
  - every line, with its extras and the customer's note ("no onions");
  - customer name and phone, with one-tap **Call** and **WhatsApp**;
  - address, landmark, and a Google Maps link;
  - timeline of every status change and who made it.
- **Actions:**
  - **Accept** with a prep-time choice (15 / 20 / 30 / 45 min), which the customer then sees as their ETA;
  - Mark ready;
  - Assign rider → Out for delivery;
  - Delivered, with **cash collected** recorded for COD;
  - Picked up;
  - Cancel / reject, with a reason the customer sees;
  - **WhatsApp the customer** with a prefilled status message.
- **Printing:**
  - 80 mm thermal **kitchen ticket**: big item names and modifiers, no prices;
  - **customer receipt**: prices and total.
- **Store switch** in the top bar:
  - **Open**;
  - **Busy**: adds 15 minutes to every ETA;
  - **Closed**: the website stops taking orders and says when it reopens.

### 3.2 Payments (verification queue)
- Wallet orders waiting for verification, oldest first, with how long they have waited.
- For each: amount, TID, screenshot and the account it was paid to.
- Actions: **Verify** or **Reject** (a reason is required).

### 3.3 Menu (CMS)
- **Sold out** toggle on every item, one tap. This is the most-used CMS action in a burger joint.
- Inline price edit.
- **Item editor:**
  - name, nickname, description, price, "was" price for deals;
  - photo upload, resized and compressed in the browser;
  - tags, heat level, featured, hidden;
  - which option groups apply.
- **Option groups**, for example:
  - "Extra patties" (choose up to 3);
  - "Toppings";
  - "Sauces";
  - "Add a drink".

  Each group has a minimum and maximum (so "required" choices work), and each option has a price and a per-option limit.
- **Categories**: rename, reorder, hide.

### 3.4 Content (CMS)
- **Posters / deals**: image, title, line, button linking to an item, active on/off, start and end dates. Shown as a deals strip at the top of the menu.
- **Announcement bar**, for example "Free delivery over PKR 2,000 this weekend".

### 3.5 Settings
- Order types on/off (delivery, pickup), default prep time, delivery time.
- **Delivery zones**: area name, delivery fee, minimum order, ETA. The customer picks an area from a list instead of typing free text (same rule as Naveed Mobiles).
- Free delivery threshold, tax (GST %, included in prices or added on top).
- Payment methods: COD on/off; wallet accounts (provider, account title, number, QR image).
- WhatsApp number for customer chats.
- **Promo codes**: percent or fixed, minimum order, cap, date window, usage limit.
- **Blocked phone numbers**: fake COD orders are a real problem in Pakistan.

### 3.6 Reports
- Today / 7 days / 30 days:
  - orders, revenue (delivered only), average order value, cancel rate;
  - COD vs wallet, delivery vs pickup;
  - top items, busiest hours.
- **Cash to collect per rider**: COD reconciliation at closing time.
- CSV export of orders.

### 3.7 Customers
- Built from phone numbers: orders, total spent, last order, and a block toggle.

### 3.8 Staff and roles (live backend)

| Role | Can |
|---|---|
| Owner | Everything, including staff, settings and reports |
| Manager | Orders, payments, menu, content |
| Kitchen | Order board only: accept, preparing, ready, print |

---

## 4. Customer ordering: "super friendly"

1. **Add.** Sides and drinks add in one tap, with a toast: "Added Regular Fries · Undo · View order". Burgers open an **item sheet**:
   - big photo and description;
   - extras, sauces and drink with clear limits ("Choose up to 3");
   - a note box ("no onions");
   - a quantity stepper;
   - one sticky button showing the live price: **"Add 2 · PKR 1,990"**.

   The "Build it your way" section uses the same option groups, so its price always matches the cart.
2. **Cards remember.** Each card shows "2 in order", so customers don't add twice by mistake.
3. **Order bar.** It says what you'll pay ("3 items · PKR 2,099 · View order") and never covers anything: the page reserves room for it.
4. **Order drawer:**
   - lines with their extras and line totals; edit, remove, quantity;
   - a small "Goes well with" row: drinks and sides, one tap;
   - **bill**: Subtotal, Delivery, Discount, Tax, **Total**;
   - a progress hint: "Add PKR 150 more for delivery to Model Town".
5. **Checkout** (same drawer, step 2):
   - Delivery / Pickup;
   - name, phone (checked against Pakistani mobile format), area from the zone list (fee and ETA shown), address, landmark;
   - payment: COD or wallet;
   - promo code;
   - **Place order · PKR X**.

   Details are remembered for next time.
6. **Order page:**
   - big order number;
   - live status steps (Received → Preparing → Ready / On the way → Delivered) and the ETA;
   - the bill;
   - Call / WhatsApp the restaurant about *this* order;
   - **Order again**.

   For wallet orders: the account, QR, exact amount (copy), and a TID + screenshot form.
7. **Closed hours.** The site says "We're closed, back at 1:00 PM" before anyone builds a cart.
8. **Fallback.** "Prefer to call?" stays on the order page.

The cart is saved in the browser, so a refresh never loses it. Prices are never trusted from
the browser: the order is priced again from the menu when it is placed.

---

## 5. One pricing function

`src/shop/pricing.ts` is used by the item sheet, builder, cart, checkout, admin, receipts and
the server. It runs these steps in order:

```
unit      = item.price + Σ(option.price × option.qty)
line      = unit × qty
subtotal  = Σ line
discount  = coupon: fixed, or floor(subtotal × pct / 100) up to the cap
delivery  = zone.fee, or 0 for pickup or when subtotal ≥ the free-delivery threshold
tax       = 0 if prices include tax, else round((subtotal − discount) × rate / 100)
total     = subtotal − discount + delivery + tax
```

- Whole rupees only.
- Every rule has a unit test (`npm test`).
- The live backend runs the **same rules in SQL** (`place_order`), checked against the same test cases.
- It also rejects sold-out items, broken option limits, orders under the zone minimum, and orders while the store is closed.

---

## 6. Backend: works today, goes live in 10 minutes

GitHub Pages only serves files, so orders need somewhere to live. There are two adapters behind
one interface (`src/shop/backend/`):

| Mode | Where data lives | Good for |
|---|---|---|
| **Demo** (default) | The browser (localStorage); tabs sync live | Pitching. Open the site and `/admin/` side by side, place an order, and hear it arrive. No account, no cost |
| **Live** | **Supabase** free tier: Postgres, auth, realtime, file storage | The restaurant's real orders, across phones and the counter tablet |

Going live:
1. Create a free Supabase project.
2. Paste `supabase/schema.sql` into its SQL editor.
3. Create the owner's login.
4. Put the project URL and public anon key in the client config.

Steps are in `docs/GO-LIVE.md`.

Security on the live backend:
- **Customers can't read anyone's order.** An order is fetched only with its unguessable token.
- Orders are placed through a database function that prices them itself.
- Staff access is controlled by row-level security, per role.
- Payment screenshots are readable by staff only.

---

## 7. Data model (whole rupees)

```
catalog   categories[]  → items[] (price, soldOut, hidden, groups[])
          groups[]      → options[] (price, max) with min/max per group
content   banners[] (image, title, itemId, active, from/to), announcement
store     status (open/busy/closed), hours, orderTypes, zones[], freeDeliveryOver,
          tax, payments (cod, wallet accounts[]), whatsapp, prep/delivery minutes
private   blocked phones, coupons
orders    no, token, type, customer, lines[] (item, options, note, qty, unit, total),
          pricing {subtotal, discount, delivery, tax, total}, payment {method, status,
          tid, proof}, status, eta, rider, cashCollected, events[] (at, status, by, note)
```

---

## 8. Build order

1. Pricing engine with tests, plus the catalog and settings model seeded from the client config.
2. Demo backend, then the Supabase schema and adapter (SQL tested on Postgres 16).
3. Customer side: item sheet, cart drawer, checkout, order page; fix the blocked buttons; move the builder onto option groups.
4. Admin: login, board with alarm, order detail and printing, payments queue, menu, content, settings, reports, customers.
5. Playwright run-through on phone and desktop: place COD and wallet orders, run them through the board, verify a payment, mark an item sold out and confirm the site respects it.

**Status:** built. All five steps are done. 78 automated tests pass (pricing, plus the database tests on Postgres 16).
The Playwright run-through passes on phone and desktop. Still open: run the Supabase adapter against a
live project (docs/GO-LIVE.md, step 7), and replace the placeholder zones, fees and wallet numbers with
the owner's real ones.

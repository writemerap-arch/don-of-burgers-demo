# Going live: real orders on Supabase

The demo keeps orders in the visitor's browser. That's right for a pitch, wrong for a restaurant:
the owner's tablet and the customer's phone are different browsers. When a client signs, move
them to **Supabase** (free tier: Postgres, logins, live updates, photo storage). It takes about
15 minutes and no server.

> **Not yet proven against a live project.** The database side (`supabase/schema.sql`) is tested on
> Postgres 16: pricing parity with the website, row-level security, roles, expiry, spam limits
> (`PGTEST_DB=<db> npm test`). The browser adapter (`src/shop/backend/supabase.ts`) has not been
> run against a real Supabase project yet. Do one full test order before handing it over (step 7).

## 1. Create the project

1. Sign up at supabase.com (free) and create a project. Pick the **Mumbai** or **Singapore** region for Pakistan.
2. Save the database password somewhere safe. You won't need it below.

## 2. Create the tables and rules

1. Open **SQL Editor → New query**.
2. Paste the whole of `supabase/schema.sql` and run it.

The script is safe to run again after an update: it only creates what's missing and replaces functions.

What it sets up:
- **Tables:** `orders`, `shop_data` (menu, posters, settings, private settings) and `staff`
- **Functions:** customers place, track and claim payment through database functions that re-price every order themselves, so a tampered browser can't change prices
- **Row-level security:** customers can't list or read other people's orders; kitchen staff can't verify payments or edit the menu
- **Storage buckets:** `menu` (public photos) and `proofs` (payment screenshots, staff only)
- **Realtime** on `orders`, so the board rings when an order lands

## 3. Create the logins

1. Go to **Authentication → Users → Add user**. Create one per person, with email and password; tick "Auto confirm".
2. Go to **Authentication → Sign In / Providers** and turn **off** "Allow new users to sign up". Only people you add can log in.
3. Give each person a role in **SQL Editor**. Change the email and name in this example:

```sql
insert into staff (user_id, name, role)
select id, 'Owner', 'owner' from auth.users where email = 'owner@example.com'
on conflict (user_id) do update set name = excluded.name, role = excluded.role;
```

Roles:

| Role | Can |
|---|---|
| `owner` | Everything, including promo codes, riders and blocked numbers |
| `manager` | Orders, verify and reject payments, cancel, menu, posters, settings, reports |
| `kitchen` | The order board: accept, ready, send out, delivered. Can't verify payments, cancel or edit anything |

To remove someone, delete them under **Authentication → Users**.

## 4. Point the site at it

1. In Supabase, open **Project Settings → API** and copy the **Project URL** and the **anon public** key. The anon key is meant to be public; the security comes from step 2.
2. In `clients/<slug>/config.ts`, set:

```ts
shop: {
  backend: { kind: 'supabase', url: 'https://xxxx.supabase.co', anonKey: 'eyJ…' },
  // remove demoPin: it only applies to the demo
  ...
}
```

Never put the **service_role** key in the config. It bypasses every rule above.

## 5. Replace the demo values

Before real customers see it, confirm with the owner and fix in the config (or later in **Admin → Settings**):

- **Delivery areas:** the 7 Gujrat zones, fees and minimums are placeholders
- **Wallet accounts:** the JazzCash/Easypaisa numbers are `0000 0000000`. Put the real account title and number, and upload the QR from the wallet app. If the owner only wants cash, turn wallet off
- **WhatsApp number:** empty in the demo
- **Opening hours:** turn on "Only take orders during opening hours" and fill the table
- **Promo codes:** `DON10` is a demo code
- **Riders:** "Rider 1/2" are placeholders

## 6. Publish

1. Run `npm run build:all` and deploy as usual.
2. The first time the owner signs in at `/<slug>/admin/`, the menu, posters and settings from the config are copied into Supabase. From then on, the admin is the source of truth: later edits to the config's menu don't overwrite it.

## 7. Test one real order before handing over

1. Open the site on a phone (not the owner's) and place a cash order.
2. On the counter tablet, open `/<slug>/admin/` and sign in. Tap once anywhere so the browser allows sound.
3. Check the order rings, then accept → ready → send out → delivered.
4. Check the customer's order page updates at each step.
5. Place a wallet order and send a real PKR 1 payment if the owner agrees. Otherwise use a fake TID and reject it.
6. Mark an item sold out and check the site refuses it.

## Keeping it running

- **Unpaid wallet orders** are cancelled after the timeout in Settings. The admin and the customer's order page clean them up whenever they're open; no scheduled job is needed.
- **Spam:** a phone number can place 3 orders per 15 minutes. Block repeat offenders from the order screen or **Customers**.
- **Free tier limits:** about 500 MB of database (hundreds of thousands of orders) and 1 GB of photos. Photos are shrunk before upload. A free project pauses after a week with no visits; a restaurant taking orders won't hit that.
- **Backups:** the free tier has none you can restore yourself. Download **Reports → CSV** monthly, or move to the Pro plan for daily backups.

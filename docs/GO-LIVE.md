# Going live: real orders on Hostinger

The demo keeps orders in the visitor's browser. For real orders the site needs a shared database, so the
customer's phone and the counter computer see the same thing. That's a small PHP + MySQL server in `server/api`,
which runs on Hostinger's normal web hosting plans. It takes about 15 minutes.

> **Tested** on Apache + PHP 8.2 with MariaDB 11.4 and MySQL 8.0, from the same zip you upload: ordering, payments,
> logins, uploads, dropped connections, many orders at once, and break-in attempts. Not yet run on a Hostinger
> account itself, so do step 6 before handing it over.

## 1. Get the upload file

`npm run build:hostinger -- don-of-burgers` makes `dist-hostinger/don-of-burgers.zip` and prints a **setup code**.
(The code is also inside the zip, in `api/setup-code.php`. Anyone who has it could set the site up before you, so don't share the zip publicly.)

## 2. Make a database

1. In hPanel, open **Websites → Dashboard** (or **Manage**) next to the domain, then **Databases → Management**.
2. Create a database. Write down the **database name**, **username** and **password**. Hostinger puts letters in front of the names (like `u123456789_orders`): copy them whole. The password can't be shown again later.

## 3. Upload the site

1. Open **File Manager → public_html**. If there's an old site or a `default.php` in it, download a copy first, then clear it.
2. Upload the zip into `public_html`, right-click it and choose **Extract**. Extract into `public_html` itself: `index.html`, `admin`, `api` and `assets` must sit directly in it, not in a folder of their own. (To run it in a subfolder such as `/order/`, extract there instead. That works too.)
3. Delete the zip from the server.

## 4. Set up

1. Make sure the domain opens with **https** (hPanel → Security → SSL).
2. Open `https://your-domain/api/setup.php`. Type the setup code, the database details and a login for the owner. The page locks itself afterwards.
3. Press **Open the admin** and sign in. **The owner's first sign-in publishes the menu and settings.** Until then the site shows the menu but can't take orders.

If it mentions the `gd` extension or an old PHP version: hPanel → **Advanced → PHP Configuration**, choose PHP 8.1 or newer and tick `gd` and `pdo_mysql`.

## 5. Put in the real details (Admin → Settings)

The live build leaves out the made-up demo values. Check these with the owner:

- **Phone, address, map and reviews:** all made up. Phone and WhatsApp are in Settings → Contact; the address, map, header number and reviews are in `clients/don-of-burgers/config.ts` (`ordering`, `hero.ctas`, `visit`, `reviews`), then build again
- **Delivery areas:** the 7 areas, fees and minimums are made up
- **Payments:** only cash on delivery is on. Add the JazzCash or Easypaisa account and QR, then switch wallet payments on
- **Opening hours:** orders are only taken during them (every day to 12:30 AM). Check them
- **WhatsApp number, riders, promo codes:** empty until you add them
- **Staff logins:** one per person. *Manager* runs orders, payments and the menu; *Kitchen* sees only the order board
- **Menu:** three recipes and all prices need the owner's OK (`clients/don-of-burgers/research.md`)

The "Concept demo" ribbon, the "not the official site" footer note and the hidden-from-Google setting stay on. When the
restaurant takes the site over, remove `demo` from the client config and the `robots` line from `index.html`, then build again.

## 6. Test before handing over

1. On a phone, place a cash order. On the counter computer, open `/admin/`, sign in and click once so the browser allows sound.
2. The order should ring within about 5 seconds. Take it through accept → ready → send out → delivered, and watch the phone follow along.
3. Mark an item sold out and check the phone can't order it.

## Updating the site later

Build again and extract the new zip over the old files. Orders, menu changes, photos, logins and the database settings stay:
they live in the database, `api/config.php`, `api/uploads` and `api/private`, which the zip never contains.

## Good to know

- **Backups:** Hostinger backs up the site and database (hPanel → Files → Backups); how often depends on the plan. For your own copy, export the database from phpMyAdmin and download `api/uploads` and `api/private`.
- **Forgot the owner's password?** Sign in as another owner, or delete that person's row from the `staff` table in phpMyAdmin and open `/api/setup.php` again (it reopens only when no owner is left).
- **Unpaid wallet orders** cancel themselves after the time in Settings, whenever anyone has the site or admin open.
- **Limits:** 3 orders per phone number in 15 minutes; 8 wrong passwords lock that login for 15 minutes.
- **The board needs an open browser tab.** If the connection drops, a red bar says so.

## Testing changes to the server

`npm test` compares the PHP rules with the website's on thousands of random orders. For the full server:

```bash
tests/hostinger-stack.sh dist-hostinger/don-of-burgers.zip mariadb 8081
```

```bash
node tests/api.cjs http://127.0.0.1:8081 db-mariadb SETUP-CODE
```

Start the stack again for a clean site, then run `node tests/browser/live.cjs http://127.0.0.1:8081/ db-mariadb SETUP-CODE`.
